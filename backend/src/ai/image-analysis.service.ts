import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { SupabaseService } from '../common/supabase.service';
import { ActivityRepository } from '../database/repositories/activity.repository';
import { FarmRepository } from '../database/repositories/farm.repository';
import { KnowledgeBaseService } from '../knowledge-base/knowledge-base.service';
import type {
  GroundedRecommendedAction,
  RetrievedKnowledgeHit,
} from '../knowledge-base/knowledge-base.types';
import { AgentOrchestratorService } from './agent-orchestrator.service';
import type {
  AnalyzePlantImageToolInput,
  AnalyzePlantImageToolOutput,
} from './contracts/external-modules.contracts';
import { GeminiService, ImageQualityStatus, ConfidenceLevel, PlantImageAnalysisOutput } from './gemini.service';
import { detectPlantationCommodity } from './knowledge/plantation-commodities.registry';

const ALLOWED_IMAGE_MIME_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
const MAX_IMAGE_SIZE_BYTES = 4 * 1024 * 1024; // 4 MB (selaras batas request body Vercel 4.5 MB)
const MAX_RECOMMENDED_ACTIONS = 6;
const HEALTHY_NO_ISSUE_PATTERNS = [
  /tidak\s+(?:tampak|terlihat|ditemukan|ada|menunjukkan)\s+(?:adanya\s+)?(?:indikasi|gejala|gangguan|tanda|masalah|penyakit|hama|serangan)/i,
  /tanpa\s+(?:indikasi|gejala|gangguan|tanda)\s+(?:penyakit|hama|serangan|yang\s+signifikan)/i,
  /bebas\s+(?:dari\s+)?(?:hama|penyakit|gejala|serangan)/i,
  /kondisi\s+(?:tanaman\s+)?(?:jeruk\s+)?(?:normal\s+dan\s+)?sehat/i,
  /tanaman\s+(?:jeruk\s+)?(?:tampak|terlihat)\s+sehat/i,
];
const NEGATED_SYMPTOM_PATTERN = /\b(tanpa|tidak\s+ada|tidak\s+tampak|tidak\s+terlihat|bebas)\b/i;

function isHealthyNoIssueAssessment(parsed: { suspectedIssue: string }): boolean {
  const text = (parsed.suspectedIssue ?? '').trim();
  if (!text) return false;
  return HEALTHY_NO_ISSUE_PATTERNS.some((pattern) => pattern.test(text));
}

function normalizeCropTypeForRag(rawCropType?: string | null): string | null {
  if (!rawCropType) return null;
  const trimmed = rawCropType.trim();
  if (!trimmed) return null;
  const upper = trimmed.toUpperCase();
  if (['OTHER', 'UNKNOWN', 'UNSPECIFIED'].includes(upper)) {
    return null;
  }
  const detected = detectPlantationCommodity(trimmed, trimmed);
  if (detected) {
    return detected.code;
  }
  return upper;
}

function normalizeParsedAnalysis(parsed: Partial<PlantImageAnalysisOutput>): PlantImageAnalysisOutput {
  const imageQuality: ImageQualityStatus =
    parsed.imageQuality === 'UNCLEAR' ||
    parsed.imageQuality === 'NOT_A_PLANT' ||
    parsed.imageQuality === 'CLEAR'
      ? parsed.imageQuality
      : 'CLEAR';
  const needsRetake = parsed.needsRetake === true || imageQuality !== 'CLEAR';
  const confidenceLevel: ConfidenceLevel = needsRetake
    ? 'UNKNOWN'
    : parsed.confidenceLevel === 'LOW' ||
        parsed.confidenceLevel === 'MEDIUM' ||
        parsed.confidenceLevel === 'UNKNOWN'
      ? parsed.confidenceLevel
      : 'UNKNOWN';

  return {
    imageQuality,
    needsRetake,
    retakeGuidance: typeof parsed.retakeGuidance === 'string' ? parsed.retakeGuidance : null,
    detectedCropType: typeof parsed.detectedCropType === 'string' ? parsed.detectedCropType : null,
    needsCropInfo: parsed.needsCropInfo === true,
    cropInfoPrompt: typeof parsed.cropInfoPrompt === 'string' ? parsed.cropInfoPrompt : null,
    visualCondition:
      typeof parsed.visualCondition === 'string' && parsed.visualCondition.trim()
        ? parsed.visualCondition
        : parsed.suspectedIssue ?? '',
    suspectedIssue: parsed.suspectedIssue ?? 'Kemungkinan gangguan visual belum dapat dipastikan',
    visualSymptoms: needsRetake
      ? []
      : Array.isArray(parsed.visualSymptoms)
        ? parsed.visualSymptoms.filter((s): s is string => typeof s === 'string')
        : [],
    possibleCauses: needsRetake
      ? []
      : Array.isArray(parsed.possibleCauses)
        ? parsed.possibleCauses.filter((s): s is string => typeof s === 'string')
        : [],
    confidenceLevel,
    confidenceRationale:
      typeof parsed.confidenceRationale === 'string' ? parsed.confidenceRationale : '',
    followUpAdvice:
      parsed.followUpAdvice ??
      'Lakukan pemeriksaan langsung pada tanaman dan konfirmasi jenis komoditas bila belum jelas.',
    limitations:
      parsed.limitations ??
      'Indikasi visual awal berbasis foto — bukan diagnosis pasti dan belum dikalibrasi.',
  };
}

function buildQualityMetadataFields(record: Record<string, unknown>) {
  return {
    imageQuality:
      typeof record.imageQuality === 'string' ? record.imageQuality : 'CLEAR',
    needsRetake: record.needsRetake === true,
    retakeGuidance:
      typeof record.retakeGuidance === 'string' ? record.retakeGuidance : null,
    detectedCropType:
      typeof record.detectedCropType === 'string' ? record.detectedCropType : null,
    visualCondition:
      typeof record.visualCondition === 'string' ? record.visualCondition : null,
    confidenceLevel:
      typeof record.confidenceLevel === 'string' ? record.confidenceLevel : null,
    confidenceRationale:
      typeof record.confidenceRationale === 'string' ? record.confidenceRationale : null,
    needsCropInfo: record.needsCropInfo === true,
    cropInfoPrompt:
      typeof record.cropInfoPrompt === 'string' ? record.cropInfoPrompt : null,
    references: Array.isArray(record.references) ? record.references : [],
    recommendedActions: Array.isArray(record.recommendedActions)
      ? record.recommendedActions
      : [],
    ragMeta:
      record.ragMeta && typeof record.ragMeta === 'object' ? record.ragMeta : null,
  };
}

const BLOCK_ACCESS_MESSAGES = {
  notFound: 'Blok kebun tidak ditemukan.',
  forbidden: 'Anda tidak memiliki akses ke blok kebun ini.',
};
const STANDALONE_ENTITY_TYPE = 'StandaloneDetection';
const STANDALONE_ACTION = 'STANDALONE_PLANT_IMAGE_DETECTION';

export interface UploadedImageFile {
  mimetype: string;
  size: number;
  buffer: Buffer;
  originalname: string;
}

export interface DetectionReferenceSummary {
  id: string;
  title: string;
  source: string;
  url: string;
  documentId: string;
  topic: string;
  issueName: string;
  accessedAt: string;
  score: number;
  matchedTerms: string[];
  limitations: string;
}

export interface RagMetaSummary {
  found: boolean;
  queryUsed: string;
  totalMatched: number;
  knowledgeBaseVersion: string | null;
  limitationMessage: string | null;
}

@Injectable()
export class ImageAnalysisService {
  constructor(
    private readonly farm: FarmRepository,
    private readonly activity: ActivityRepository,
    private readonly supabaseService: SupabaseService,
    private readonly geminiService: GeminiService,
    private readonly orchestrator: AgentOrchestratorService,
    @Optional() private readonly knowledgeBase?: KnowledgeBaseService,
  ) {}

  /**
   * Kontrak layanan analisis foto untuk orchestrator Putra & integrasi Yosef/Arya.
   * Membungkus `analyzeAndSaveDetection` tanpa duplikasi endpoint.
   */
  analyze_plant_image(
    ownerId: string,
    params: {
      blockId?: string;
      file?: UploadedImageFile;
      notes?: string;
    },
  ) {
    return this.analyzeAndSaveDetection(ownerId, params);
  }

  async analyzeAndSaveDetection(
    ownerId: string,
    params: {
      blockId?: string;
      file?: UploadedImageFile;
      notes?: string;
    },
  ) {
    if (!params.file) {
      throw new BadRequestException('File foto daun atau buah wajib diunggah.');
    }

    const rawMimeType = params.file.mimetype.toLowerCase();
    if (!ALLOWED_IMAGE_MIME_TYPES.includes(rawMimeType)) {
      throw new BadRequestException(
        'Format gambar tidak didukung. Gunakan JPEG, PNG, atau WEBP.',
      );
    }
    const mimeType = rawMimeType === 'image/jpg' ? 'image/jpeg' : rawMimeType;

    if (params.file.size <= 0 || params.file.size > MAX_IMAGE_SIZE_BYTES) {
      throw new BadRequestException(
        'Ukuran file gambar harus antara 1 byte hingga maksimal 4 MB.',
      );
    }

    const normalizedBlockId = params.blockId?.trim() || undefined;
    const block = normalizedBlockId
      ? await this.farm.requireBlockWithOrchard(ownerId, normalizedBlockId, BLOCK_ACCESS_MESSAGES)
      : null;

    if (!this.geminiService.isConfigured()) {
      throw new ServiceUnavailableException(
        'Layanan analisis foto tanaman sementara belum siap digunakan. Silakan coba kembali beberapa saat lagi.',
      );
    }

    this.orchestrator.enforceRateLimit(ownerId);

    // Store image safely in private Supabase Storage bucket (owner-scoped)
    const uploadResult = await this.supabaseService.uploadPrivateObject({
      ownerId,
      blockId: block?.id,
      buffer: params.file.buffer,
      mimeType,
    });

    // Analyze with Gemini multimodal (cleanup uploaded object if Gemini fails)
    let analysisResult: Awaited<ReturnType<GeminiService['analyzePlantImage']>>;
    try {
      analysisResult = await this.geminiService.analyzePlantImage({
        buffer: params.file.buffer,
        mimeType,
        cropType: block?.cropType,
        blockName: block?.name,
        orchardName: block?.orchard.name,
        notes: params.notes?.trim() || undefined,
      });
    } catch (error) {
      await this.supabaseService.deletePrivateObject(uploadResult.storagePath, ownerId);
      throw error;
    }

    const parsed = normalizeParsedAnalysis(analysisResult.parsed);
    const trimmedNotes = params.notes?.trim() || undefined;
    const ragCropType =
      normalizeCropTypeForRag(block?.cropType) ??
      normalizeCropTypeForRag(parsed.detectedCropType);

    const { references, recommendedActions, ragMeta } = this.enrichWithKnowledgeBase({
      cropType: ragCropType,
      notes: trimmedNotes,
      parsed,
    });

    const compactReferences: DetectionReferenceSummary[] = references.map((hit) => ({
      id: hit.id,
      title: hit.title,
      source: hit.source,
      url: hit.url,
      documentId: hit.documentId,
      topic: hit.topic,
      issueName: hit.issueName,
      accessedAt: hit.accessedAt,
      score: hit.score,
      matchedTerms: hit.matchedTerms,
      limitations: hit.limitations,
    }));

    const confidenceNote = parsed.needsRetake
      ? 'Foto belum cukup jelas atau bukan objek tanaman — silakan ambil foto ulang.'
      : parsed.confidenceRationale
        ? `Tingkat keyakinan kualitatif: ${parsed.confidenceLevel}. ${parsed.confidenceRationale}`
        : `Indikasi visual awal berbasis AI (tingkat keyakinan: ${parsed.confidenceLevel}) — bukan diagnosis pasti dan belum dikalibrasi.`;

    const analysisMetadata = {
      model: analysisResult.model,
      bucket: uploadResult.bucket,
      imageQuality: parsed.imageQuality,
      needsRetake: parsed.needsRetake,
      retakeGuidance: parsed.retakeGuidance,
      detectedCropType: parsed.detectedCropType,
      needsCropInfo: parsed.needsCropInfo,
      cropInfoPrompt: parsed.cropInfoPrompt,
      visualCondition: parsed.visualCondition,
      confidenceLevel: parsed.confidenceLevel,
      confidenceRationale: parsed.confidenceRationale || null,
      possibleCauses: parsed.possibleCauses,
      limitations: parsed.limitations,
      notes: trimmedNotes ?? null,
      references: compactReferences,
      recommendedActions,
      ragMeta,
    };

    const signedImageUrl = await this.supabaseService.createSignedUrl(
      uploadResult.storagePath,
      3600,
      ownerId,
    );

    const analysisPayload = {
      imageQuality: parsed.imageQuality,
      needsRetake: parsed.needsRetake,
      retakeGuidance: parsed.retakeGuidance,
      detectedCropType: parsed.detectedCropType,
      needsCropInfo: parsed.needsCropInfo,
      cropInfoPrompt: parsed.cropInfoPrompt,
      visualCondition: parsed.visualCondition,
      suspectedIssue: parsed.suspectedIssue,
      visualSymptoms: parsed.visualSymptoms,
      possibleCauses: parsed.possibleCauses,
      confidenceLevel: parsed.confidenceLevel,
      confidenceRationale: parsed.confidenceRationale,
      followUpAdvice: parsed.followUpAdvice,
      limitations: parsed.limitations,
    };

    if (block) {
      const created = await this.activity.createDetection(ownerId, {
        blockId: block.id,
        storagePath: uploadResult.storagePath,
        mimeType,
        suspectedIssue: parsed.suspectedIssue,
        visualSymptoms: parsed.visualSymptoms,
        followUpAdvice: parsed.followUpAdvice,
        confidenceScore: null,
        confidenceNote,
        rawModelSummary: analysisMetadata,
        isSimulation: false,
      });

      const detection = {
        ...created,
        block: {
          id: block.id,
          name: block.name,
          cropType: block.cropType,
          orchardId: block.orchardId,
          orchard: { id: block.orchard.id, name: block.orchard.name },
        },
      };

      await this.activity.appendAuditLog(ownerId, {
        actorType: 'AI_AGENT',
        action: 'PLANT_IMAGE_DETECTION',
        entityType: 'Detection',
        entityId: detection.id,
        details: {
          blockId: block.id,
          storagePath: uploadResult.storagePath,
          model: analysisResult.model,
          imageQuality: parsed.imageQuality,
          needsRetake: parsed.needsRetake,
          confidenceLevel: parsed.confidenceLevel,
          referenceCount: compactReferences.length,
          ragFound: ragMeta.found,
        },
      });

      return {
        // Field lama tetap dipertahankan agar kompatibel dengan frontend/klien sebelumnya
        detection,
        possibleCauses: parsed.possibleCauses,
        limitations: parsed.limitations,
        signedImageUrl,
        // Field baru untuk integrasi RAG, kualitas foto, dan kontrak Putra/Arya
        analysis: analysisPayload,
        references,
        recommendedActions,
        ragMeta,
      };
    }

    // Tanpa blok: simpan aman sebagai record standalone milik owner pada audit_logs Firestore
    const standaloneId = randomUUID();
    const savedLog = await this.activity.appendAuditLog(ownerId, {
      actorType: 'AI_AGENT',
      action: STANDALONE_ACTION,
      entityType: STANDALONE_ENTITY_TYPE,
      entityId: standaloneId,
      details: {
        storagePath: uploadResult.storagePath,
        mimeType,
        suspectedIssue: parsed.suspectedIssue,
        visualSymptoms: parsed.visualSymptoms,
        followUpAdvice: parsed.followUpAdvice,
        confidenceNote,
        referenceCount: compactReferences.length,
        ragFound: ragMeta.found,
        ...analysisMetadata,
      },
    });

    const standaloneRecord = {
      id: standaloneId,
      ownerId,
      blockId: null,
      block: null,
      storagePath: uploadResult.storagePath,
      mimeType,
      suspectedIssue: parsed.suspectedIssue,
      visualSymptoms: parsed.visualSymptoms,
      followUpAdvice: parsed.followUpAdvice,
      confidenceScore: null,
      confidenceNote,
      isSimulation: false,
      createdAt: savedLog?.createdAt ?? new Date(),
    };

    return {
      // Field lama tetap dipertahankan agar kompatibel dengan frontend/klien sebelumnya
      detection: standaloneRecord,
      possibleCauses: parsed.possibleCauses,
      limitations: parsed.limitations,
      signedImageUrl,
      // Field baru untuk integrasi RAG, kualitas foto, dan kontrak Putra/Arya
      analysis: analysisPayload,
      references,
      recommendedActions,
      ragMeta,
    };
  }

  async listDetections(ownerId: string, blockId?: string) {
    if (blockId) {
      await this.farm.getBlock(ownerId, blockId, BLOCK_ACCESS_MESSAGES);
    }

    const [found, standaloneLogs] = await Promise.all([
      this.activity.listDetections(ownerId, { blockId, limit: 30 }),
      blockId ? Promise.resolve([]) : this.activity.listStandaloneDetections(ownerId, 30),
    ]);

    const blocks = await this.farm.getBlocksByIds(ownerId, found.map((d) => d.blockId));
    const orchards = await this.farm.getOrchardsByIds(
      ownerId,
      [...blocks.values()].map((b) => b.orchardId),
    );
    const blockDetections = found.map((det) => {
      const block = blocks.get(det.blockId);
      const orchard = block ? orchards.get(block.orchardId) : undefined;
      return {
        ...det,
        block: block
          ? {
              id: block.id,
              name: block.name,
              cropType: block.cropType,
              orchard: orchard ? { id: orchard.id, name: orchard.name } : null,
            }
          : null,
      };
    });

    const mappedBlock = await Promise.all(
      blockDetections.map(async (det) => {
        const rawSummary = (det.rawModelSummary as Record<string, unknown> | null) ?? {};
        const signedImageUrl = await this.supabaseService.createSignedUrl(
          det.storagePath,
          3600,
          ownerId,
        );
        return {
          ...det,
          possibleCauses: Array.isArray(rawSummary.possibleCauses)
            ? rawSummary.possibleCauses
            : [],
          limitations:
            typeof rawSummary.limitations === 'string' ? rawSummary.limitations : null,
          signedImageUrl,
          ...buildQualityMetadataFields(rawSummary),
        };
      }),
    );

    const mappedStandalone = await Promise.all(
      standaloneLogs.map(async (log) => {
        const details = (log.details as Record<string, unknown> | null) ?? {};
        const storagePath = typeof details.storagePath === 'string' ? details.storagePath : '';
        const signedImageUrl = storagePath
          ? await this.supabaseService.createSignedUrl(storagePath, 3600, ownerId)
          : null;
        return {
          id: log.entityId ?? log.id,
          ownerId: log.ownerId,
          blockId: null,
          block: null,
          storagePath,
          mimeType: typeof details.mimeType === 'string' ? details.mimeType : 'image/jpeg',
          suspectedIssue:
            typeof details.suspectedIssue === 'string' ? details.suspectedIssue : null,
          visualSymptoms: Array.isArray(details.visualSymptoms)
            ? details.visualSymptoms.filter((s): s is string => typeof s === 'string')
            : [],
          followUpAdvice:
            typeof details.followUpAdvice === 'string' ? details.followUpAdvice : null,
          confidenceScore: null,
          confidenceNote:
            typeof details.confidenceNote === 'string'
              ? details.confidenceNote
              : 'Indikasi visual awal berbasis foto — bukan diagnosis pasti.',
          possibleCauses: Array.isArray(details.possibleCauses)
            ? details.possibleCauses.filter((s): s is string => typeof s === 'string')
            : [],
          limitations:
            typeof details.limitations === 'string' ? details.limitations : null,
          signedImageUrl,
          ...buildQualityMetadataFields(details),
          isSimulation: false,
          createdAt: log.createdAt,
        };
      }),
    );

    return [...mappedBlock, ...mappedStandalone]
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 30);
  }

  private assertSafeOwnerStoragePath(ownerId: string, rawPath: string): string {
    const normalized = rawPath.trim();
    if (
      !normalized ||
      normalized.startsWith('/') ||
      normalized.includes('..') ||
      normalized.includes('\\') ||
      /^[a-z]+:\/\//i.test(normalized) ||
      !normalized.startsWith(`${ownerId}/`)
    ) {
      throw new ForbiddenException(
        'Path foto tanaman tidak valid atau bukan milik akun Anda.',
      );
    }
    return normalized;
  }

  /**
   * Adapter PLANT_IMAGE_ANALYSIS_PORT untuk tool AI `analyze_plant_image`.
   * Memakai ulang service/repository/GeminiService yang sudah ada tanpa duplikasi upload.
   * ownerId selalu berasal dari autentikasi server dan seluruh path/deteksi divalidasi kepemilikannya.
   */
  async analyzeOwnedPlantImageForTool(
    input: AnalyzePlantImageToolInput,
  ): Promise<AnalyzePlantImageToolOutput> {
    const ownerId = input.ownerId?.trim();
    if (!ownerId) {
      throw new ForbiddenException('Identitas pengguna tidak valid.');
    }

    const rawDetectionId = input.detectionId?.trim() || undefined;
    const rawStoragePath = input.storagePath?.trim() || undefined;
    const rawBlockId = input.blockId?.trim() || undefined;
    const notes = input.notes?.trim() || undefined;

    if (!rawDetectionId && !rawStoragePath) {
      throw new BadRequestException(
        'Belum ada foto tanaman yang dirujuk. Silakan unggah foto daun/buah terlebih dahulu agar dapat dianalisis.',
      );
    }

    const validatedStoragePath = rawStoragePath
      ? this.assertSafeOwnerStoragePath(ownerId, rawStoragePath)
      : undefined;

    // 1. Jika detectionId diberikan, validasi kepemilikan dari riwayat milik ownerId
    if (rawDetectionId) {
      const [blockDetections, standaloneLogs] = await Promise.all([
        this.activity.listDetections(ownerId, { limit: 50 }),
        this.activity.listStandaloneDetections(ownerId, 50),
      ]);

      const matchedBlock = blockDetections.find((d) => d.id === rawDetectionId);
      const matchedStandalone = standaloneLogs.find(
        (log) => (log.entityId ?? log.id) === rawDetectionId,
      );

      if (!matchedBlock && !matchedStandalone) {
        throw new ForbiddenException(
          'Referensi deteksi foto tidak ditemukan atau bukan milik akun Anda.',
        );
      }

      if (matchedBlock) {
        const storedPath = matchedBlock.storagePath;
        if (storedPath) {
          this.assertSafeOwnerStoragePath(ownerId, storedPath);
        }
        const rawSummary = (matchedBlock.rawModelSummary as Record<string, unknown> | null) ?? {};
        const limitations =
          typeof rawSummary.limitations === 'string' && rawSummary.limitations.trim()
            ? rawSummary.limitations
            : 'Indikasi visual awal berbasis foto — bukan diagnosis pasti dan belum dikalibrasi.';
        const imageQualityNote =
          rawSummary.needsRetake === true && typeof rawSummary.retakeGuidance === 'string'
            ? rawSummary.retakeGuidance
            : typeof rawSummary.confidenceRationale === 'string' && rawSummary.confidenceRationale.trim()
              ? rawSummary.confidenceRationale
              : undefined;

        return {
          detectionId: matchedBlock.id,
          suspectedIssue:
            matchedBlock.suspectedIssue || 'Kemungkinan gangguan visual belum dapat dipastikan',
          visualSymptoms: Array.isArray(matchedBlock.visualSymptoms)
            ? matchedBlock.visualSymptoms
            : [],
          possibleCauses: Array.isArray(rawSummary.possibleCauses)
            ? rawSummary.possibleCauses.filter((s): s is string => typeof s === 'string')
            : [],
          followUpAdvice:
            matchedBlock.followUpAdvice ||
            'Lakukan pemeriksaan langsung pada tanaman di blok terkait dan konfirmasi jenis komoditas bila belum jelas.',
          limitations,
          ...(imageQualityNote ? { imageQualityNote } : {}),
          sourceLabel: 'Analisis Foto Tanaman',
          analyzedAt:
            matchedBlock.createdAt instanceof Date
              ? matchedBlock.createdAt.toISOString()
              : String(matchedBlock.createdAt),
        };
      }

      const details = (matchedStandalone!.details as Record<string, unknown> | null) ?? {};
      const storedPath = typeof details.storagePath === 'string' ? details.storagePath : '';
      if (storedPath) {
        this.assertSafeOwnerStoragePath(ownerId, storedPath);
      }
      const standaloneQualityNote =
        details.needsRetake === true && typeof details.retakeGuidance === 'string'
          ? details.retakeGuidance
          : typeof details.confidenceRationale === 'string' && details.confidenceRationale.trim()
            ? details.confidenceRationale
            : undefined;
      return {
        detectionId: matchedStandalone!.entityId ?? matchedStandalone!.id,
        suspectedIssue:
          typeof details.suspectedIssue === 'string'
            ? details.suspectedIssue
            : 'Kemungkinan gangguan visual belum dapat dipastikan',
        visualSymptoms: Array.isArray(details.visualSymptoms)
          ? details.visualSymptoms.filter((s): s is string => typeof s === 'string')
          : [],
        possibleCauses: Array.isArray(details.possibleCauses)
          ? details.possibleCauses.filter((s): s is string => typeof s === 'string')
          : [],
        followUpAdvice:
          typeof details.followUpAdvice === 'string'
            ? details.followUpAdvice
            : 'Lakukan pemeriksaan langsung pada tanaman dan konfirmasi jenis komoditas perkebunan jika belum jelas.',
        limitations:
          typeof details.limitations === 'string'
            ? details.limitations
            : 'Indikasi visual awal berbasis foto — bukan diagnosis pasti dan belum dikalibrasi.',
        ...(standaloneQualityNote ? { imageQualityNote: standaloneQualityNote } : {}),
        sourceLabel: 'Analisis Foto Tanaman',
        analyzedAt:
          matchedStandalone!.createdAt instanceof Date
            ? matchedStandalone!.createdAt.toISOString()
            : String(matchedStandalone!.createdAt),
      };
    }

    // 2. Jika hanya storagePath diberikan, validasi kepemilikan & unduh dari bucket privat lalu analisis via GeminiService
    const targetPath = validatedStoragePath!;
    const block = rawBlockId
      ? await this.farm.requireBlockWithOrchard(ownerId, rawBlockId, BLOCK_ACCESS_MESSAGES)
      : null;

    if (!this.geminiService.isConfigured()) {
      throw new ServiceUnavailableException(
        'Layanan analisis foto tanaman sementara belum siap digunakan. Silakan coba kembali beberapa saat lagi.',
      );
    }

    const fileData = await this.supabaseService.downloadPrivateObject(targetPath, ownerId);
    if (!fileData) {
      throw new NotFoundException(
        'File foto tanaman tidak ditemukan pada penyimpanan akun Anda.',
      );
    }

    const analysis = await this.geminiService.analyzePlantImage({
      buffer: fileData.buffer,
      mimeType: fileData.mimeType,
      cropType: block?.cropType,
      blockName: block?.name,
      orchardName: block?.orchard.name,
      notes,
    });

    const parsed = normalizeParsedAnalysis(analysis.parsed);
    const toolQualityNote = parsed.needsRetake
      ? parsed.retakeGuidance ?? 'Foto belum cukup jelas atau bukan objek tanaman.'
      : parsed.confidenceRationale || undefined;

    return {
      suspectedIssue: parsed.suspectedIssue,
      visualSymptoms: parsed.visualSymptoms,
      possibleCauses: parsed.possibleCauses,
      followUpAdvice: parsed.followUpAdvice,
      limitations: parsed.limitations,
      ...(toolQualityNote ? { imageQualityNote: toolQualityNote } : {}),
      sourceLabel: 'Analisis Foto Tanaman',
      analyzedAt: new Date().toISOString(),
    };
  }

  private enrichWithKnowledgeBase(params: {
    cropType: string | null;
    notes?: string;
    parsed: PlantImageAnalysisOutput;
  }): {
    references: RetrievedKnowledgeHit[];
    recommendedActions: GroundedRecommendedAction[];
    ragMeta: RagMetaSummary;
  } {
    if (!this.knowledgeBase) {
      return {
        references: [],
        recommendedActions: [],
        ragMeta: {
          found: false,
          queryUsed: '',
          totalMatched: 0,
          knowledgeBaseVersion: null,
          limitationMessage: 'Modul knowledge base lokal belum dihubungkan.',
        },
      };
    }

    if (params.parsed.needsRetake) {
      return {
        references: [],
        recommendedActions: [],
        ragMeta: {
          found: false,
          queryUsed: '',
          totalMatched: 0,
          knowledgeBaseVersion: this.knowledgeBase.getDatasetInfo().version,
          limitationMessage:
            params.parsed.imageQuality === 'NOT_A_PLANT'
              ? 'Foto tidak tampak sebagai tanaman sehingga pencarian referensi penyakit tidak dijalankan.'
              : 'Foto belum cukup jelas sehingga pencarian referensi penyakit ditunda hingga foto ulang diterima.',
        },
      };
    }

    if (isHealthyNoIssueAssessment(params.parsed)) {
      return {
        references: [],
        recommendedActions: [],
        ragMeta: {
          found: false,
          queryUsed: '',
          totalMatched: 0,
          knowledgeBaseVersion: this.knowledgeBase.getDatasetInfo().version,
          limitationMessage:
            'Tidak tampak gejala penyakit atau hama yang signifikan pada foto ini sehingga referensi penanganan penyakit tidak ditampilkan. Tetap lakukan pemantauan lapangan secara berkala.',
        },
      };
    }

    if (!params.cropType) {
      return {
        references: [],
        recommendedActions: [],
        ragMeta: {
          found: false,
          queryUsed: '',
          totalMatched: 0,
          knowledgeBaseVersion: this.knowledgeBase.getDatasetInfo().version,
          limitationMessage:
            'Jenis komoditas tanaman belum terkonfirmasi sehingga pencarian referensi spesifik komoditas tidak dijalankan agar tidak memaksakan referensi jeruk. Mohon konfirmasi jenis tanaman terlebih dahulu.',
        },
      };
    }

    const filteredSymptoms = params.parsed.visualSymptoms.filter(
      (symptom) => !NEGATED_SYMPTOM_PATTERN.test(symptom),
    );
    const queryResult = this.knowledgeBase.retrieve_agricultural_knowledge({
      cropType: params.cropType,
      issue: params.parsed.suspectedIssue,
      symptoms: filteredSymptoms,
      query: [params.notes ?? '', ...params.parsed.possibleCauses].filter(Boolean).join(' '),
      limit: 3,
    });

    const recommendedActions: GroundedRecommendedAction[] = [];
    for (const hit of queryResult.results) {
      for (const action of hit.managementRecommendations) {
        if (recommendedActions.length >= MAX_RECOMMENDED_ACTIONS) break;
        recommendedActions.push({
          action,
          sourceId: hit.id,
          sourceTitle: hit.title,
          sourceName: hit.source,
          sourceUrl: hit.url,
        });
      }
      if (recommendedActions.length >= MAX_RECOMMENDED_ACTIONS) break;
    }

    return {
      references: queryResult.results,
      recommendedActions,
      ragMeta: {
        found: queryResult.found,
        queryUsed: queryResult.queryUsed,
        totalMatched: queryResult.totalMatched,
        knowledgeBaseVersion: queryResult.knowledgeBaseVersion,
        limitationMessage: queryResult.limitationMessage,
      },
    };
  }
}

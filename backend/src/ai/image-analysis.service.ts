import { BadRequestException, Injectable, Optional, ServiceUnavailableException } from '@nestjs/common';
import { SupabaseService } from '../common/supabase.service';
import { ActivityRepository } from '../database/repositories/activity.repository';
import { FarmRepository } from '../database/repositories/farm.repository';
import { KnowledgeBaseService } from '../knowledge-base/knowledge-base.service';
import type {
  GroundedRecommendedAction,
  RetrievedKnowledgeHit,
} from '../knowledge-base/knowledge-base.types';
import { AgentOrchestratorService } from './agent-orchestrator.service';
import { GeminiService } from './gemini.service';

const ALLOWED_IMAGE_MIME_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_RECOMMENDED_ACTIONS = 6;
const HEALTHY_NO_ISSUE_PATTERNS = [
  /tidak\s+(?:tampak|terlihat|ditemukan|ada)\s+(?:adanya\s+)?(?:indikasi|gejala|gangguan|tanda|masalah|penyakit|hama|serangan)/i,
  /tanpa\s+(?:indikasi|gejala|gangguan|tanda)\s+(?:penyakit|hama|serangan|yang\s+signifikan)/i,
  /bebas\s+(?:dari\s+)?(?:hama|penyakit|gejala|serangan)/i,
  /kondisi\s+(?:tanaman\s+)?(?:normal\s+dan\s+)?sehat/i,
  /tanaman\s+(?:tampak|terlihat)\s+sehat/i,
];
const NEGATED_SYMPTOM_PATTERN = /\b(tanpa|tidak\s+ada|tidak\s+tampak|tidak\s+terlihat|bebas)\b/i;

function isHealthyNoIssueAssessment(parsed: { suspectedIssue: string }): boolean {
  const text = parsed.suspectedIssue.trim();
  if (!text) return false;
  return HEALTHY_NO_ISSUE_PATTERNS.some((pattern) => pattern.test(text));
}

const BLOCK_ACCESS_MESSAGES = {
  notFound: 'Blok kebun tidak ditemukan.',
  forbidden: 'Anda tidak memiliki akses ke blok kebun ini.',
};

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
   * Kontrak layanan analisis foto untuk orchestrator Putra & integrasi Yosef.
   * Membungkus `analyzeAndSaveDetection` tanpa duplikasi endpoint.
   */
  analyze_plant_image(
    ownerId: string,
    params: {
      blockId: string;
      file?: UploadedImageFile;
      notes?: string;
    },
  ) {
    return this.analyzeAndSaveDetection(ownerId, params);
  }

  async analyzeAndSaveDetection(
    ownerId: string,
    params: {
      blockId: string;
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
        'Ukuran file gambar harus antara 1 byte hingga maksimal 5 MB.',
      );
    }

    const block = await this.farm.requireBlockWithOrchard(
      ownerId,
      params.blockId,
      BLOCK_ACCESS_MESSAGES,
    );

    if (!this.geminiService.isConfigured()) {
      throw new ServiceUnavailableException(
        'GEMINI_API_KEY belum dikonfigurasi di backend/.env. Tambahkan API key Gemini Free Tier untuk mengaktifkan analisis foto tanaman.',
      );
    }

    this.orchestrator.enforceRateLimit(ownerId);

    // Store image safely in private Supabase Storage bucket
    const uploadResult = await this.supabaseService.uploadPrivateObject({
      ownerId,
      blockId: block.id,
      buffer: params.file.buffer,
      mimeType,
    });

    // Analyze with Gemini multimodal (cleanup uploaded object if Gemini fails)
    let analysisResult: Awaited<ReturnType<GeminiService['analyzePlantImage']>>;
    try {
      analysisResult = await this.geminiService.analyzePlantImage({
        buffer: params.file.buffer,
        mimeType,
        cropType: block.cropType,
        blockName: block.name,
        orchardName: block.orchard.name,
        notes: params.notes?.trim() || undefined,
      });
    } catch (error) {
      await this.supabaseService.deletePrivateObject(uploadResult.storagePath, ownerId);
      throw error;
    }

    const parsed = analysisResult.parsed;
    const { references, recommendedActions, ragMeta } = this.enrichWithKnowledgeBase({
      cropType: block.cropType,
      notes: params.notes?.trim(),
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
      : `Tingkat keyakinan kualitatif: ${parsed.confidenceLevel}. ${parsed.confidenceRationale}`;

    const created = await this.activity.createDetection(ownerId, {
      blockId: block.id,
      storagePath: uploadResult.storagePath,
      mimeType,
      suspectedIssue: parsed.suspectedIssue,
      visualSymptoms: parsed.visualSymptoms,
      followUpAdvice: parsed.followUpAdvice,
      confidenceScore: null,
      confidenceNote,
      rawModelSummary: {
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
        confidenceRationale: parsed.confidenceRationale,
        possibleCauses: parsed.possibleCauses,
        limitations: parsed.limitations,
        notes: params.notes?.trim() || null,
        references: compactReferences,
        recommendedActions,
        ragMeta,
      },
      isSimulation: false,
    });

    const detection = {
      ...created,
      block: {
        id: block.id,
        name: block.name,
        cropType: block.cropType,
        orchardId: block.orchardId,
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
        referenceCount: compactReferences.length,
      },
    });

    const signedImageUrl = await this.supabaseService.createSignedUrl(
      detection.storagePath,
      3600,
      ownerId,
    );

    return {
      // Field lama tetap dipertahankan agar kompatibel dengan frontend/klien sebelumnya
      detection,
      possibleCauses: parsed.possibleCauses,
      limitations: parsed.limitations,
      signedImageUrl,
      // Field baru untuk integrasi RAG, kualitas foto, dan kontrak Putra/Yosef
      analysis: {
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
      },
      references,
      recommendedActions,
      ragMeta,
    };
  }

  async listDetections(ownerId: string, blockId?: string) {
    if (blockId) {
      await this.farm.getBlock(ownerId, blockId, BLOCK_ACCESS_MESSAGES);
    }

    const found = await this.activity.listDetections(ownerId, { blockId, limit: 30 });
    const blocks = await this.farm.getBlocksByIds(ownerId, found.map((d) => d.blockId));
    const orchards = await this.farm.getOrchardsByIds(
      ownerId,
      [...blocks.values()].map((b) => b.orchardId),
    );
    const detections = found.map((det) => {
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

    return Promise.all(
      detections.map(async (det) => {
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
          imageQuality:
            typeof rawSummary.imageQuality === 'string' ? rawSummary.imageQuality : 'CLEAR',
          needsRetake: rawSummary.needsRetake === true,
          retakeGuidance:
            typeof rawSummary.retakeGuidance === 'string' ? rawSummary.retakeGuidance : null,
          visualCondition:
            typeof rawSummary.visualCondition === 'string' ? rawSummary.visualCondition : null,
          confidenceLevel:
            typeof rawSummary.confidenceLevel === 'string' ? rawSummary.confidenceLevel : null,
          confidenceRationale:
            typeof rawSummary.confidenceRationale === 'string'
              ? rawSummary.confidenceRationale
              : null,
          needsCropInfo: rawSummary.needsCropInfo === true,
          cropInfoPrompt:
            typeof rawSummary.cropInfoPrompt === 'string' ? rawSummary.cropInfoPrompt : null,
          references: Array.isArray(rawSummary.references) ? rawSummary.references : [],
          recommendedActions: Array.isArray(rawSummary.recommendedActions)
            ? rawSummary.recommendedActions
            : [],
          ragMeta:
            rawSummary.ragMeta && typeof rawSummary.ragMeta === 'object'
              ? rawSummary.ragMeta
              : null,
        };
      }),
    );
  }

  private enrichWithKnowledgeBase(params: {
    cropType: string;
    notes?: string;
    parsed: Awaited<ReturnType<GeminiService['analyzePlantImage']>>['parsed'];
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

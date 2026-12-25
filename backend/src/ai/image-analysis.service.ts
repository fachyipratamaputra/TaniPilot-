import { BadRequestException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { SupabaseService } from '../common/supabase.service';
import { ActivityRepository } from '../database/repositories/activity.repository';
import { FarmRepository } from '../database/repositories/farm.repository';
import { AgentOrchestratorService } from './agent-orchestrator.service';
import { GeminiService } from './gemini.service';

const ALLOWED_IMAGE_MIME_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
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

@Injectable()
export class ImageAnalysisService {
  constructor(
    private readonly farm: FarmRepository,
    private readonly activity: ActivityRepository,
    private readonly supabaseService: SupabaseService,
    private readonly geminiService: GeminiService,
    private readonly orchestrator: AgentOrchestratorService,
  ) {}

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
    let analysis: Awaited<ReturnType<GeminiService['analyzePlantImage']>>;
    try {
      analysis = await this.geminiService.analyzePlantImage({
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

    const created = await this.activity.createDetection(ownerId, {
        blockId: block.id,
        storagePath: uploadResult.storagePath,
        mimeType,
        suspectedIssue: analysis.parsed.suspectedIssue,
        visualSymptoms: analysis.parsed.visualSymptoms,
        followUpAdvice: analysis.parsed.followUpAdvice,
        confidenceScore: null,
        confidenceNote:
          'Indikasi visual awal berbasis AI — bukan diagnosis pasti dan belum dikalibrasi.',
        rawModelSummary: {
          model: analysis.model,
          bucket: uploadResult.bucket,
          possibleCauses: analysis.parsed.possibleCauses,
          limitations: analysis.parsed.limitations,
          notes: params.notes?.trim() || null,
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
        model: analysis.model,
      },
    });

    const signedImageUrl = await this.supabaseService.createSignedUrl(
      detection.storagePath,
      3600,
      ownerId,
    );

    return {
      detection,
      possibleCauses: analysis.parsed.possibleCauses,
      limitations: analysis.parsed.limitations,
      signedImageUrl,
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
        };
      }),
    );
  }
}

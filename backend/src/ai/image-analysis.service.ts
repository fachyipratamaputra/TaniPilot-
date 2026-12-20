import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { SupabaseService } from '../common/supabase.service';
import { PrismaService } from '../database/prisma.service';
import { AgentOrchestratorService } from './agent-orchestrator.service';
import { GeminiService } from './gemini.service';

const ALLOWED_IMAGE_MIME_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

export interface UploadedImageFile {
  mimetype: string;
  size: number;
  buffer: Buffer;
  originalname: string;
}

@Injectable()
export class ImageAnalysisService {
  constructor(
    private readonly prisma: PrismaService,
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

    const block = await this.prisma.block.findUnique({
      where: { id: params.blockId },
      include: { orchard: true },
    });
    if (!block) {
      throw new NotFoundException('Blok kebun tidak ditemukan.');
    }
    if (block.ownerId !== ownerId) {
      throw new ForbiddenException('Anda tidak memiliki akses ke blok kebun ini.');
    }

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

    const detection = await this.prisma.detection.create({
      data: {
        ownerId,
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
        } as Prisma.InputJsonValue,
        isSimulation: false,
      },
      include: {
        block: {
          select: { id: true, name: true, cropType: true, orchardId: true },
        },
      },
    });

    await this.prisma.auditLog.create({
      data: {
        ownerId,
        actorType: 'AI_AGENT',
        action: 'PLANT_IMAGE_DETECTION',
        entityType: 'Detection',
        entityId: detection.id,
        details: {
          blockId: block.id,
          storagePath: uploadResult.storagePath,
          model: analysis.model,
        } as Prisma.InputJsonValue,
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
      const block = await this.prisma.block.findUnique({
        where: { id: blockId },
        select: { id: true, ownerId: true },
      });
      if (!block) throw new NotFoundException('Blok kebun tidak ditemukan.');
      if (block.ownerId !== ownerId) {
        throw new ForbiddenException('Anda tidak memiliki akses ke blok kebun ini.');
      }
    }

    const detections = await this.prisma.detection.findMany({
      where: {
        ownerId,
        isSimulation: false,
        ...(blockId ? { blockId } : {}),
      },
      include: {
        block: {
          select: {
            id: true,
            name: true,
            cropType: true,
            orchard: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 30,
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

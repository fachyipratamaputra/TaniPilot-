import { FunctionDeclaration, Type } from '@google/genai';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  CropType,
  InventoryCategory,
  Prisma,
  VerificationStatus,
  WorkScheduleStatus,
  WorkType,
} from '../generated/prisma/client';
import { PrismaService } from '../database/prisma.service';
import { WeatherService } from '../weather/weather.service';

export const ALLOWED_AI_TOOLS = [
  'get_orchard_data',
  'get_block_details',
  'get_recent_detections',
  'get_weather_forecast',
  'get_inventory_status',
  'get_verified_dose_rules',
  'create_draft_work_plan',
  'get_work_schedule',
  'generate_work_report',
] as const;

export type AllowedAiToolName = (typeof ALLOWED_AI_TOOLS)[number];

export interface ToolExecutionResult {
  toolName: string;
  args: Record<string, unknown>;
  ok: boolean;
  data?: unknown;
  error?: string;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function assertOptionalUuid(value: unknown, fieldName: string): string | undefined {
  if (value === undefined || value === null || value === '') {
    return undefined;
  }
  if (typeof value !== 'string' || !UUID_REGEX.test(value.trim())) {
    throw new BadRequestException(`Parameter ${fieldName} harus berupa UUID yang valid.`);
  }
  return value.trim();
}

function assertRequiredUuid(value: unknown, fieldName: string): string {
  if (typeof value !== 'string' || !UUID_REGEX.test(value.trim())) {
    throw new BadRequestException(`Parameter ${fieldName} wajib berupa UUID yang valid.`);
  }
  return value.trim();
}

function assertOptionalLimit(value: unknown, defaultLimit: number, maxLimit = 50): number {
  if (value === undefined || value === null) {
    return defaultLimit;
  }
  const num = Number(value);
  if (!Number.isInteger(num) || num < 1 || num > maxLimit) {
    throw new BadRequestException(`Parameter limit harus bilangan bulat antara 1 dan ${maxLimit}.`);
  }
  return num;
}

function assertOptionalEnum<T extends string>(
  value: unknown,
  allowed: readonly T[],
  fieldName: string,
): T | undefined {
  if (value === undefined || value === null || value === '') {
    return undefined;
  }
  if (typeof value !== 'string' || !allowed.includes(value as T)) {
    throw new BadRequestException(
      `Parameter ${fieldName} tidak valid. Nilai yang diizinkan: ${allowed.join(', ')}.`,
    );
  }
  return value as T;
}

@Injectable()
export class FunctionCallingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly weatherService: WeatherService,
  ) {}

  getToolDeclarations(): FunctionDeclaration[] {
    return [
      {
        name: 'get_orchard_data',
        description:
          'Mengambil daftar kebun milik pengelola beserta ringkasan blok dan koordinat lokasi.',
        parameters: {
          type: Type.OBJECT,
          properties: {
            orchardId: {
              type: Type.STRING,
              description: 'Opsional UUID kebun tertentu untuk mengambil detail satu kebun.',
            },
          },
        },
      },
      {
        name: 'get_block_details',
        description:
          'Mengambil detail blok tanaman (luas, jenis tanaman, populasi pohon, usia tanaman, catatan kondisi).',
        parameters: {
          type: Type.OBJECT,
          properties: {
            blockId: {
              type: Type.STRING,
              description: 'Opsional UUID blok spesifik.',
            },
            orchardId: {
              type: Type.STRING,
              description: 'Opsional UUID kebun untuk memfilter blok di kebun tersebut.',
            },
          },
        },
      },
      {
        name: 'get_recent_detections',
        description:
          'Mengambil histori deteksi foto hama/penyakit terbaru milik pengelola (bukan diagnosis pasti).',
        parameters: {
          type: Type.OBJECT,
          properties: {
            blockId: {
              type: Type.STRING,
              description: 'Opsional UUID blok untuk memfilter histori deteksi.',
            },
            limit: {
              type: Type.INTEGER,
              description: 'Jumlah maksimal deteksi terbaru (1-20, default 5).',
            },
          },
        },
      },
      {
        name: 'get_weather_forecast',
        description:
          'Mengambil prakiraan cuaca aktual Open-Meteo berdasarkan koordinat kebun atau blok yang tersimpan di database.',
        parameters: {
          type: Type.OBJECT,
          properties: {
            orchardId: {
              type: Type.STRING,
              description: 'Opsional UUID kebun.',
            },
            blockId: {
              type: Type.STRING,
              description: 'Opsional UUID blok.',
            },
          },
        },
      },
      {
        name: 'get_inventory_status',
        description:
          'Mengambil status stok pupuk, pestisida, dan bahan perawatan tanaman milik pengelola (termasuk indikator stok rendah).',
        parameters: {
          type: Type.OBJECT,
          properties: {
            category: {
              type: Type.STRING,
              description: 'Opsional filter kategori: FERTILIZER, PESTICIDE, atau PLANT_CARE.',
            },
            lowStockOnly: {
              type: Type.BOOLEAN,
              description: 'Jika true, hanya tampilkan produk dengan stok <= minimum.',
            },
          },
        },
      },
      {
        name: 'get_verified_dose_rules',
        description:
          'Mengambil aturan dosis resmi yang SUDAH TERVERIFIKASI (status VERIFIED dan bukan simulasi) milik pengelola.',
        parameters: {
          type: Type.OBJECT,
          properties: {
            targetCrop: {
              type: Type.STRING,
              description: 'Opsional jenis tanaman: CITRUS, MANGO, CRYSTAL_GUAVA, atau OTHER.',
            },
            search: {
              type: Type.STRING,
              description: 'Opsional kata kunci nama produk atau hama/penyakit sasaran.',
            },
          },
        },
      },
      {
        name: 'create_draft_work_plan',
        description:
          'Menyimpan usulan rencana kerja AI dengan status DRAFT saja (TIDAK mengaktifkan jadwal dan TIDAK mengurangi stok). Memerlukan persetujuan manusia pada Tahap 4.',
        parameters: {
          type: Type.OBJECT,
          properties: {
            blockId: {
              type: Type.STRING,
              description: 'UUID blok kebun sasaran milik pengelola.',
            },
            title: {
              type: Type.STRING,
              description: 'Judul singkat rencana pekerjaan.',
            },
            workType: {
              type: Type.STRING,
              description: 'Salah satu dari: FERTILIZATION, SPRAYING, INSPECTION, PRUNING, OTHER_CARE.',
            },
            scheduledAt: {
              type: Type.STRING,
              description: 'Tanggal/waktu rencana pelaksanaan format ISO 8601 (contoh: 2026-12-25T08:00:00Z).',
            },
            inventoryItemId: {
              type: Type.STRING,
              description: 'Opsional UUID produk stok yang diusulkan.',
            },
            doseRuleId: {
              type: Type.STRING,
              description: 'Opsional UUID aturan dosis TERVERIFIKASI yang dirujuk.',
            },
            plannedQuantity: {
              type: Type.NUMBER,
              description: 'Opsional perkiraan jumlah bahan.',
            },
            plannedUnit: {
              type: Type.STRING,
              description: 'Opsional satuan jumlah bahan (kg, liter, ml, dll).',
            },
            recommendationReason: {
              type: Type.STRING,
              description: 'Alasan penyusunan draft dan sumber data yang dipakai.',
            },
            limitations: {
              type: Type.STRING,
              description: 'Informasi yang belum tersedia atau keterbatasan rencana.',
            },
          },
          required: ['blockId', 'title', 'workType', 'scheduledAt', 'recommendationReason'],
        },
      },
      {
        name: 'get_work_schedule',
        description: 'Mengambil daftar jadwal atau draft rencana pekerjaan milik pengelola.',
        parameters: {
          type: Type.OBJECT,
          properties: {
            blockId: {
              type: Type.STRING,
              description: 'Opsional UUID blok.',
            },
            status: {
              type: Type.STRING,
              description:
                'Opsional status: DRAFT, PENDING_APPROVAL, APPROVED, REJECTED, COMPLETED, CANCELLED.',
            },
            limit: {
              type: Type.INTEGER,
              description: 'Jumlah maksimal jadwal (1-30, default 10).',
            },
          },
        },
      },
      {
        name: 'generate_work_report',
        description:
          'Menyusun dan menyimpan ringkasan laporan operasional perkebunan (kebun, blok, deteksi, stok, jadwal) dari database.',
        parameters: {
          type: Type.OBJECT,
          properties: {
            title: {
              type: Type.STRING,
              description: 'Judul laporan.',
            },
            periodDays: {
              type: Type.INTEGER,
              description: 'Opsional rentang hari ke belakang (1-365, default 30).',
            },
          },
        },
      },
    ];
  }

  async executeTool(
    ownerId: string,
    rawName: string,
    rawArgs: unknown,
  ): Promise<ToolExecutionResult> {
    const args =
      rawArgs && typeof rawArgs === 'object' && !Array.isArray(rawArgs)
        ? (rawArgs as Record<string, unknown>)
        : {};

    if (!ALLOWED_AI_TOOLS.includes(rawName as AllowedAiToolName)) {
      return {
        toolName: rawName,
        args,
        ok: false,
        error: `Tool "${rawName}" tidak diizinkan oleh kebijakan keamanan TaniPilot.`,
      };
    }

    try {
      const data = await this.dispatchTool(ownerId, rawName as AllowedAiToolName, args);
      return {
        toolName: rawName,
        args,
        ok: true,
        data,
      };
    } catch (error) {
      return {
        toolName: rawName,
        args,
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  private async dispatchTool(
    ownerId: string,
    name: AllowedAiToolName,
    args: Record<string, unknown>,
  ): Promise<unknown> {
    switch (name) {
      case 'get_orchard_data':
        return this.handleGetOrchardData(ownerId, args);
      case 'get_block_details':
        return this.handleGetBlockDetails(ownerId, args);
      case 'get_recent_detections':
        return this.handleGetRecentDetections(ownerId, args);
      case 'get_weather_forecast':
        return this.handleGetWeatherForecast(ownerId, args);
      case 'get_inventory_status':
        return this.handleGetInventoryStatus(ownerId, args);
      case 'get_verified_dose_rules':
        return this.handleGetVerifiedDoseRules(ownerId, args);
      case 'create_draft_work_plan':
        return this.handleCreateDraftWorkPlan(ownerId, args);
      case 'get_work_schedule':
        return this.handleGetWorkSchedule(ownerId, args);
      case 'generate_work_report':
        return this.handleGenerateWorkReport(ownerId, args);
    }
  }

  private async handleGetOrchardData(ownerId: string, args: Record<string, unknown>) {
    const orchardId = assertOptionalUuid(args.orchardId, 'orchardId');
    if (orchardId) {
      const orchard = await this.prisma.orchard.findUnique({
        where: { id: orchardId },
        include: {
          blocks: {
            where: { isSimulation: false },
            orderBy: { name: 'asc' },
          },
        },
      });
      if (!orchard) throw new NotFoundException('Kebun tidak ditemukan.');
      if (orchard.ownerId !== ownerId) {
        throw new ForbiddenException('Anda tidak memiliki akses ke kebun ini.');
      }
      return { orchard };
    }

    const orchards = await this.prisma.orchard.findMany({
      where: { ownerId, isSimulation: false },
      include: {
        blocks: {
          where: { isSimulation: false },
          select: {
            id: true,
            name: true,
            areaHa: true,
            cropType: true,
            plantCount: true,
            plantAgeMonths: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
    return { count: orchards.length, orchards };
  }

  private async handleGetBlockDetails(ownerId: string, args: Record<string, unknown>) {
    const blockId = assertOptionalUuid(args.blockId, 'blockId');
    const orchardId = assertOptionalUuid(args.orchardId, 'orchardId');

    if (blockId) {
      const block = await this.prisma.block.findUnique({
        where: { id: blockId },
        include: {
          orchard: {
            select: {
              id: true,
              name: true,
              location: true,
              latitude: true,
              longitude: true,
              primaryCrop: true,
            },
          },
        },
      });
      if (!block) throw new NotFoundException('Blok tidak ditemukan.');
      if (block.ownerId !== ownerId) {
        throw new ForbiddenException('Anda tidak memiliki akses ke blok ini.');
      }
      return { block };
    }

    if (orchardId) {
      const orchard = await this.prisma.orchard.findUnique({
        where: { id: orchardId },
        select: { id: true, ownerId: true },
      });
      if (!orchard) throw new NotFoundException('Kebun induk tidak ditemukan.');
      if (orchard.ownerId !== ownerId) {
        throw new ForbiddenException('Anda tidak memiliki akses ke kebun ini.');
      }
    }

    const blocks = await this.prisma.block.findMany({
      where: {
        ownerId,
        isSimulation: false,
        ...(orchardId ? { orchardId } : {}),
      },
      include: {
        orchard: {
          select: { id: true, name: true, location: true, latitude: true, longitude: true },
        },
      },
      orderBy: { name: 'asc' },
    });
    return { count: blocks.length, blocks };
  }

  private async handleGetRecentDetections(ownerId: string, args: Record<string, unknown>) {
    const blockId = assertOptionalUuid(args.blockId, 'blockId');
    const limit = assertOptionalLimit(args.limit, 5, 20);

    if (blockId) {
      const block = await this.prisma.block.findUnique({
        where: { id: blockId },
        select: { id: true, ownerId: true },
      });
      if (!block) throw new NotFoundException('Blok tidak ditemukan.');
      if (block.ownerId !== ownerId) {
        throw new ForbiddenException('Anda tidak memiliki akses ke blok ini.');
      }
    }

    const detections = await this.prisma.detection.findMany({
      where: {
        ownerId,
        isSimulation: false,
        ...(blockId ? { blockId } : {}),
      },
      include: {
        block: { select: { id: true, name: true, cropType: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });

    return {
      count: detections.length,
      note: 'Seluruh deteksi merupakan indikasi visual awal berbasis AI, bukan diagnosis pasti.',
      detections,
    };
  }

  private async handleGetWeatherForecast(ownerId: string, args: Record<string, unknown>) {
    const orchardId = assertOptionalUuid(args.orchardId, 'orchardId');
    const blockId = assertOptionalUuid(args.blockId, 'blockId');
    return this.weatherService.getForecastForOwner(ownerId, { orchardId, blockId });
  }

  private async handleGetInventoryStatus(ownerId: string, args: Record<string, unknown>) {
    const category = assertOptionalEnum(
      args.category,
      Object.values(InventoryCategory),
      'category',
    );
    const lowStockOnly = args.lowStockOnly === true;

    const items = await this.prisma.inventoryItem.findMany({
      where: {
        ownerId,
        isSimulation: false,
        ...(category ? { category } : {}),
      },
      orderBy: { productName: 'asc' },
    });

    const mapped = items.map((item) => ({
      id: item.id,
      productName: item.productName,
      category: item.category,
      activeIngredient: item.activeIngredient,
      currentStock: item.currentStock,
      minimumStock: item.minimumStock,
      unit: item.unit,
      isLowStock: item.currentStock <= item.minimumStock,
      notes: item.notes,
    }));

    const filtered = lowStockOnly ? mapped.filter((i) => i.isLowStock) : mapped;
    return {
      count: filtered.length,
      lowStockCount: mapped.filter((i) => i.isLowStock).length,
      items: filtered,
    };
  }

  private async handleGetVerifiedDoseRules(ownerId: string, args: Record<string, unknown>) {
    const targetCrop = assertOptionalEnum(args.targetCrop, Object.values(CropType), 'targetCrop');
    const search = typeof args.search === 'string' ? args.search.trim().toLowerCase() : '';

    const rules = await this.prisma.doseRule.findMany({
      where: {
        ownerId,
        verificationStatus: VerificationStatus.VERIFIED,
        isSimulation: false,
        ...(targetCrop ? { targetCrop } : {}),
      },
      orderBy: { updatedAt: 'desc' },
    });

    const filtered = search
      ? rules.filter(
          (r) =>
            r.productName.toLowerCase().includes(search) ||
            r.targetPestOrDisease.toLowerCase().includes(search) ||
            (r.activeIngredient?.toLowerCase().includes(search) ?? false),
        )
      : rules;

    return {
      count: filtered.length,
      policy:
        'Hanya aturan dosis berstatus VERIFIED dan non-simulasi yang boleh dirujuk. Jika kosong, dilarang mengarang dosis.',
      rules: filtered,
    };
  }

  private async handleCreateDraftWorkPlan(ownerId: string, args: Record<string, unknown>) {
    const blockId = assertRequiredUuid(args.blockId, 'blockId');
    const title = typeof args.title === 'string' ? args.title.trim() : '';
    if (title.length < 3 || title.length > 200) {
      throw new BadRequestException('Parameter title wajib diisi (3-200 karakter).');
    }

    const workType = assertOptionalEnum(args.workType, Object.values(WorkType), 'workType');
    if (!workType) {
      throw new BadRequestException('Parameter workType wajib diisi.');
    }

    if (typeof args.scheduledAt !== 'string' || Number.isNaN(Date.parse(args.scheduledAt))) {
      throw new BadRequestException('Parameter scheduledAt wajib berupa tanggal ISO 8601 yang valid.');
    }
    const scheduledAt = new Date(args.scheduledAt);

    const recommendationReason =
      typeof args.recommendationReason === 'string' ? args.recommendationReason.trim() : '';
    if (recommendationReason.length < 5) {
      throw new BadRequestException(
        'Parameter recommendationReason wajib menjelaskan alasan dan sumber data.',
      );
    }

    const inventoryItemId = assertOptionalUuid(args.inventoryItemId, 'inventoryItemId');
    const doseRuleId = assertOptionalUuid(args.doseRuleId, 'doseRuleId');

    let plannedQuantity: number | null = null;
    if (args.plannedQuantity !== undefined && args.plannedQuantity !== null) {
      const q = Number(args.plannedQuantity);
      if (!Number.isFinite(q) || q <= 0) {
        throw new BadRequestException('Parameter plannedQuantity harus lebih besar dari 0.');
      }
      plannedQuantity = q;
    }
    const plannedUnit =
      typeof args.plannedUnit === 'string' && args.plannedUnit.trim()
        ? args.plannedUnit.trim().slice(0, 40)
        : null;
    const limitations =
      typeof args.limitations === 'string' && args.limitations.trim()
        ? args.limitations.trim().slice(0, 2000)
        : null;

    // Ownership checks
    const block = await this.prisma.block.findUnique({
      where: { id: blockId },
      include: { orchard: true },
    });
    if (!block) {
      throw new NotFoundException('Blok kebun sasaran tidak ditemukan.');
    }
    if (block.ownerId !== ownerId) {
      throw new ForbiddenException('Anda tidak memiliki akses ke blok kebun ini.');
    }

    if (inventoryItemId) {
      const item = await this.prisma.inventoryItem.findUnique({
        where: { id: inventoryItemId },
        select: { id: true, ownerId: true },
      });
      if (!item) throw new NotFoundException('Produk stok yang dirujuk tidak ditemukan.');
      if (item.ownerId !== ownerId) {
        throw new ForbiddenException('Anda tidak memiliki akses ke produk stok ini.');
      }
    }

    if (doseRuleId) {
      const rule = await this.prisma.doseRule.findUnique({
        where: { id: doseRuleId },
        select: { id: true, ownerId: true, verificationStatus: true, isSimulation: true },
      });
      if (!rule) throw new NotFoundException('Aturan dosis yang dirujuk tidak ditemukan.');
      if (rule.ownerId !== ownerId) {
        throw new ForbiddenException('Anda tidak memiliki akses ke aturan dosis ini.');
      }
      if (rule.isSimulation || rule.verificationStatus !== VerificationStatus.VERIFIED) {
        throw new BadRequestException(
          'Draft rencana kerja tidak boleh memakai aturan dosis simulasi atau yang belum terverifikasi.',
        );
      }
    }

    // Fetch current weather context if coordinates exist (without inventing location)
    let weatherContext: Prisma.InputJsonValue | undefined;
    try {
      const forecast = await this.weatherService.getForecastForOwner(ownerId, { blockId });
      if (forecast.available && forecast.current) {
        weatherContext = {
          source: forecast.source,
          fetchedAt: forecast.fetchedAt,
          current: forecast.current,
          nextDays: forecast.daily.slice(0, 3),
        } as Prisma.InputJsonValue;
      }
    } catch {
      weatherContext = undefined;
    }

    const created = await this.prisma.workSchedule.create({
      data: {
        ownerId,
        blockId,
        inventoryItemId: inventoryItemId ?? null,
        doseRuleId: doseRuleId ?? null,
        title,
        workType,
        scheduledAt,
        plannedQuantity,
        plannedUnit,
        recommendationReason,
        weatherContext,
        limitations,
        generatedByAi: true,
        status: WorkScheduleStatus.DRAFT,
        isSimulation: false,
      },
      include: {
        block: { select: { id: true, name: true, cropType: true } },
        inventoryItem: {
          select: { id: true, productName: true, currentStock: true, unit: true },
        },
        doseRule: {
          select: {
            id: true,
            productName: true,
            doseAmount: true,
            doseUnit: true,
            verificationStatus: true,
          },
        },
      },
    });

    await this.prisma.auditLog.create({
      data: {
        ownerId,
        actorType: 'AI_AGENT',
        action: 'CREATE_DRAFT_WORK_PLAN',
        entityType: 'WorkSchedule',
        entityId: created.id,
        details: {
          status: created.status,
          blockId: created.blockId,
          workType: created.workType,
          note: 'Dibuat sebagai DRAFT oleh AI Agent; stok belum dikurangi dan jadwal belum aktif.',
        } as Prisma.InputJsonValue,
      },
    });

    return {
      createdDraft: created,
      notice:
        'Draft rencana pekerjaan tersimpan dengan status DRAFT. Belum aktif dan belum mengurangi stok hingga disetujui pengelola pada Tahap 4.',
    };
  }

  private async handleGetWorkSchedule(ownerId: string, args: Record<string, unknown>) {
    const blockId = assertOptionalUuid(args.blockId, 'blockId');
    const status = assertOptionalEnum(args.status, Object.values(WorkScheduleStatus), 'status');
    const limit = assertOptionalLimit(args.limit, 10, 30);

    if (blockId) {
      const block = await this.prisma.block.findUnique({
        where: { id: blockId },
        select: { id: true, ownerId: true },
      });
      if (!block) throw new NotFoundException('Blok tidak ditemukan.');
      if (block.ownerId !== ownerId) {
        throw new ForbiddenException('Anda tidak memiliki akses ke blok ini.');
      }
    }

    const schedules = await this.prisma.workSchedule.findMany({
      where: {
        ownerId,
        isSimulation: false,
        ...(blockId ? { blockId } : {}),
        ...(status ? { status } : {}),
      },
      include: {
        block: { select: { id: true, name: true, cropType: true } },
        inventoryItem: { select: { id: true, productName: true, unit: true } },
        doseRule: {
          select: { id: true, productName: true, doseAmount: true, doseUnit: true },
        },
      },
      orderBy: { scheduledAt: 'asc' },
      take: limit,
    });

    return { count: schedules.length, schedules };
  }

  private async handleGenerateWorkReport(ownerId: string, args: Record<string, unknown>) {
    const periodDays = assertOptionalLimit(args.periodDays, 30, 365);
    const periodEnd = new Date();
    const periodStart = new Date(periodEnd.getTime() - periodDays * 24 * 60 * 60 * 1000);

    const title =
      typeof args.title === 'string' && args.title.trim().length >= 3
        ? args.title.trim().slice(0, 180)
        : `Ringkasan Operasional Kebun (${periodDays} Hari Terakhir)`;

    const [orchards, blocks, detections, inventoryItems, recentMovements, schedules] =
      await Promise.all([
        this.prisma.orchard.count({ where: { ownerId, isSimulation: false } }),
        this.prisma.block.count({ where: { ownerId, isSimulation: false } }),
        this.prisma.detection.findMany({
          where: { ownerId, isSimulation: false, createdAt: { gte: periodStart } },
          select: { id: true, suspectedIssue: true, createdAt: true, blockId: true },
          orderBy: { createdAt: 'desc' },
          take: 20,
        }),
        this.prisma.inventoryItem.findMany({
          where: { ownerId, isSimulation: false },
          select: { id: true, productName: true, currentStock: true, minimumStock: true, unit: true },
        }),
        this.prisma.stockMovement.findMany({
          where: { ownerId, createdAt: { gte: periodStart } },
          select: { id: true, movementType: true, quantityChange: true, createdAt: true },
          orderBy: { createdAt: 'desc' },
          take: 20,
        }),
        this.prisma.workSchedule.findMany({
          where: { ownerId, isSimulation: false, createdAt: { gte: periodStart } },
          select: { id: true, title: true, workType: true, status: true, scheduledAt: true },
          orderBy: { scheduledAt: 'desc' },
          take: 20,
        }),
      ]);

    const lowStockItems = inventoryItems.filter((item) => item.currentStock <= item.minimumStock);
    const summaryData = {
      periodDays,
      orchardCount: orchards,
      blockCount: blocks,
      detectionCount: detections.length,
      inventoryCount: inventoryItems.length,
      lowStockCount: lowStockItems.length,
      lowStockItems,
      movementCount: recentMovements.length,
      scheduleCount: schedules.length,
      draftCount: schedules.filter((s) => s.status === WorkScheduleStatus.DRAFT).length,
      recentDetections: detections.slice(0, 5),
      recentSchedules: schedules.slice(0, 10),
    };

    const report = await this.prisma.report.create({
      data: {
        ownerId,
        title,
        periodStart,
        periodEnd,
        summaryData: summaryData as unknown as Prisma.InputJsonValue,
        generatedByAi: true,
      },
    });

    await this.prisma.auditLog.create({
      data: {
        ownerId,
        actorType: 'AI_AGENT',
        action: 'GENERATE_WORK_REPORT',
        entityType: 'Report',
        entityId: report.id,
        details: { title, periodDays } as Prisma.InputJsonValue,
      },
    });

    return { report };
  }
}

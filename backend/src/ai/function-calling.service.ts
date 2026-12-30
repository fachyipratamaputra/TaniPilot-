import { FunctionDeclaration, Type } from '@google/genai';
import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import {
  CropType,
  InventoryCategory,
  WorkScheduleStatus,
  WorkType,
} from '../common/domain.enums';
import { ActivityRepository } from '../database/repositories/activity.repository';
import { DoseRulesRepository } from '../database/repositories/dose-rules.repository';
import { compareText, FarmRepository } from '../database/repositories/farm.repository';
import { InventoryRepository } from '../database/repositories/inventory.repository';
import { WorkRepository } from '../database/repositories/work.repository';
import type { WorkSchedule } from '../database/firestore/entities';
import { parseWeatherProviderMode } from '../weather/weather.types';
import { WeatherService } from '../weather/weather.service';
import { ApprovalWorkflowRepository } from '../approvals/approval-workflow.repository';
import { getCommodityDefinition } from './knowledge/plantation-commodities.registry';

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
  'submit_for_approval',
  'get_approval_status',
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
   @Inject(ApprovalWorkflowRepository)
  private readonly approvals!: ApprovalWorkflowRepository;
  constructor(
    private readonly farm: FarmRepository,
    private readonly inventory: InventoryRepository,
    private readonly doseRules: DoseRulesRepository,
    private readonly work: WorkRepository,
    private readonly activity: ActivityRepository,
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
          'Mengambil detail blok tanaman lintas komoditas (kode/nama komoditas, varietas, fase, status, kondisi tanah, luas, umur, populasi, lokasi, dan catatan).',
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
          'Mengambil prakiraan cuaca multi-provider (BMKG via kode ADM4 / Open-Meteo via koordinat; BUKAN pengukuran kelembapan tanah aktual) berdasarkan lokasi kebun atau blok yang tersimpan di Firestore. Jangan mengarang koordinat maupun kode ADM4 bila belum tersedia.',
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
            provider: {
              type: Type.STRING,
              description: 'Opsional provider: "bmkg", "open-meteo", atau "auto".',
            },
            adm4Code: {
              type: Type.STRING,
              description: 'Opsional kode wilayah desa/kelurahan ADM4 Kemendagri untuk BMKG.',
            },
            compareProviders: {
              type: Type.BOOLEAN,
              description: 'Opsional true untuk membandingkan BMKG dan Open-Meteo secara terpisah.',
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
              description: 'Opsional jenis tanaman: CITRUS, MANGO, BANANA, GUAVA, CRYSTAL_GUAVA (legacy), atau OTHER.',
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
      {name: 'submit_for_approval',
        description: 'Mengajukan DRAFT untuk ditinjau pengelola. Tidak menyetujui.',
        parameters: {
          type: Type.OBJECT,
          properties: { scheduleId: { type: Type.STRING } },
          required: ['scheduleId'],
        },
      },
      {
        name: 'get_approval_status',
        description: 'Membaca status rencana dan riwayat keputusan pengelola.',
        parameters: {
          type: Type.OBJECT,
          properties: { scheduleId: { type: Type.STRING } },
          required: ['scheduleId'],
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
              case 'submit_for_approval': {
        const id = assertRequiredUuid(args.scheduleId, 'scheduleId');
        const schedule = await this.approvals.submitForApproval(ownerId, id, 'AI_AGENT');
        return { scheduleId: schedule.id, status: schedule.status };
      }
      case 'get_approval_status': {
        const id = assertRequiredUuid(args.scheduleId, 'scheduleId');
        const schedule = await this.work.getSchedule(ownerId, id);
        const history = await this.work.listApprovals(ownerId, id);
        return { scheduleId: schedule.id, status: schedule.status, history };
      }
    }
  }

  private async handleGetOrchardData(ownerId: string, args: Record<string, unknown>) {
    const orchardId = assertOptionalUuid(args.orchardId, 'orchardId');
    if (orchardId) {
      const orchard = await this.farm.getOrchard(ownerId, orchardId, {
        notFound: 'Kebun tidak ditemukan.',
        forbidden: 'Anda tidak memiliki akses ke kebun ini.',
      });
      const blocks = await this.farm.listBlocks(ownerId, orchard.id);
      return {
        orchard: {
          ...orchard,
          blocks: blocks.sort((a, b) => compareText(a.name, b.name)).map((block) => ({
            ...block,
            commodity: this.commoditySummary(block.cropType),
            growthStage: block.growthStage ?? null,
            activeStatus: block.activeStatus ?? 'ACTIVE',
          })),
        },
      };
    }

    const [ownedOrchards, allBlocks] = await Promise.all([
      this.farm.listOrchards(ownerId),
      this.farm.listBlocks(ownerId),
    ]);
    const orchards = ownedOrchards.map((orchard) => ({
      ...orchard,
      blocks: allBlocks
        .filter((b) => b.orchardId === orchard.id)
        .map((b) => ({
          id: b.id,
          name: b.name,
          areaHa: b.areaHa,
          cropType: b.cropType,
          commodity: this.commoditySummary(b.cropType),
          variety: b.variety ?? null,
          growthStage: b.growthStage ?? null,
          activeStatus: b.activeStatus ?? 'ACTIVE',
          soilCondition: b.soilCondition ?? null,
          plantCount: b.plantCount,
          plantAgeMonths: b.plantAgeMonths,
        })),
    }));
    return { count: orchards.length, orchards };
  }

  private async handleGetBlockDetails(ownerId: string, args: Record<string, unknown>) {
    const blockId = assertOptionalUuid(args.blockId, 'blockId');
    const orchardId = assertOptionalUuid(args.orchardId, 'orchardId');

    if (blockId) {
      const { orchard, ...block } = await this.farm.requireBlockWithOrchard(ownerId, blockId, {
        notFound: 'Blok tidak ditemukan.',
        forbidden: 'Anda tidak memiliki akses ke blok ini.',
      });
      const { id, name, location, latitude, longitude, adm4Code, primaryCrop } = orchard;
      return {
        block: {
          ...block,
          commodity: this.commoditySummary(block.cropType),
          growthStage: block.growthStage ?? null,
          activeStatus: block.activeStatus ?? 'ACTIVE',
          orchard: {
            id,
            name,
            location,
            latitude,
            longitude,
            adm4Code: adm4Code ?? null,
            primaryCrop,
          },
        },
      };
    }

    if (orchardId) {
      await this.farm.getOrchard(ownerId, orchardId, {
        notFound: 'Kebun induk tidak ditemukan.',
        forbidden: 'Anda tidak memiliki akses ke kebun ini.',
      });
    }

    const found = await this.farm.listBlocks(ownerId, orchardId);
    const orchards = await this.farm.getOrchardsByIds(ownerId, found.map((b) => b.orchardId));
    const blocks = found
      .sort((a, b) => compareText(a.name, b.name))
      .map((block) => {
        const o = orchards.get(block.orchardId);
        return {
          ...block,
          commodity: this.commoditySummary(block.cropType),
          growthStage: block.growthStage ?? null,
          activeStatus: block.activeStatus ?? 'ACTIVE',
          orchard: o
            ? {
                id: o.id,
                name: o.name,
                location: o.location,
                latitude: o.latitude,
                longitude: o.longitude,
                adm4Code: o.adm4Code ?? null,
              }
            : null,
        };
      });
    return { count: blocks.length, blocks };
  }

  private commoditySummary(cropType: string) {
    const commodity = getCommodityDefinition(cropType);
    return {
      code: commodity?.code ?? cropType,
      name: commodity?.labelId ?? cropType,
      scientificName: commodity?.scientificGroup ?? null,
      knowledgeStatus: commodity?.knowledgeStatus ?? 'PLANNED_EXPANSION',
      visionStatus: commodity?.visionStatus ?? 'NOT_SUPPORTED',
    };
  }

  private async handleGetRecentDetections(ownerId: string, args: Record<string, unknown>) {
    const blockId = assertOptionalUuid(args.blockId, 'blockId');
    const limit = assertOptionalLimit(args.limit, 5, 20);

    if (blockId) {
      await this.farm.getBlock(ownerId, blockId, {
        notFound: 'Blok tidak ditemukan.',
        forbidden: 'Anda tidak memiliki akses ke blok ini.',
      });
    }

    const [found, standaloneLogs] = await Promise.all([
      this.activity.listDetections(ownerId, { blockId, limit }),
      blockId
        ? Promise.resolve([])
        : this.activity.listStandaloneDetections(ownerId, limit),
    ]);

    const blocks = await this.farm.getBlocksByIds(ownerId, found.map((d) => d.blockId));
    const detections = found.map((detection) => {
      const block = blocks.get(detection.blockId);
      return {
        ...detection,
        block: block ? { id: block.id, name: block.name, cropType: block.cropType } : null,
      };
    });

    const standaloneMapped = standaloneLogs.map((log) => {
      const details = (log.details as Record<string, unknown> | null) ?? {};
      return {
        id: log.entityId ?? log.id,
        ownerId: log.ownerId,
        blockId: null,
        block: null,
        storagePath: typeof details.storagePath === 'string' ? details.storagePath : '',
        suspectedIssue:
          typeof details.suspectedIssue === 'string' ? details.suspectedIssue : null,
        visualSymptoms: Array.isArray(details.visualSymptoms) ? details.visualSymptoms : [],
        followUpAdvice:
          typeof details.followUpAdvice === 'string' ? details.followUpAdvice : null,
        createdAt: log.createdAt,
      };
    });

    const combined = [...detections, ...standaloneMapped]
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, limit);

    return {
      count: combined.length,
      note: 'Seluruh deteksi merupakan indikasi visual awal berbasis foto, bukan diagnosis pasti.',
      detections: combined,
    };
  }

  private async handleGetWeatherForecast(ownerId: string, args: Record<string, unknown>) {
    const orchardId = assertOptionalUuid(args.orchardId, 'orchardId');
    const blockId = assertOptionalUuid(args.blockId, 'blockId');
    const latRaw = args.latitude;
    const lonRaw = args.longitude;
    const latitude =
      latRaw !== undefined && latRaw !== null && latRaw !== '' ? Number(latRaw) : undefined;
    const longitude =
      lonRaw !== undefined && lonRaw !== null && lonRaw !== '' ? Number(lonRaw) : undefined;
    const locationLabel =
      typeof args.locationLabel === 'string' && args.locationLabel.trim()
        ? args.locationLabel.trim().slice(0, 150)
        : undefined;
    const locationSource =
      args.locationSource === 'device_gps' ||
      args.locationSource === 'profile_location' ||
      args.locationSource === 'manual'
        ? args.locationSource
        : undefined;
    const adm4Code =
      typeof args.adm4Code === 'string' && args.adm4Code.trim()
        ? args.adm4Code.trim()
        : undefined;
    const provider =
      typeof args.provider === 'string' && args.provider.trim()
        ? parseWeatherProviderMode(args.provider) ?? undefined
        : undefined;
    const compareProviders = args.compareProviders === true ? true : undefined;

    return this.weatherService.getForecastForOwner(ownerId, {
      orchardId,
      blockId,
      latitude: latitude !== undefined && Number.isFinite(latitude) ? latitude : undefined,
      longitude: longitude !== undefined && Number.isFinite(longitude) ? longitude : undefined,
      adm4Code,
      provider,
      compareProviders,
      locationLabel,
      locationSource,
    });
  }

  private async handleGetInventoryStatus(ownerId: string, args: Record<string, unknown>) {
    const category = assertOptionalEnum(
      args.category,
      Object.values(InventoryCategory),
      'category',
    );
    const lowStockOnly = args.lowStockOnly === true;

    const items = await this.inventory.listItems(ownerId, category);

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

    const rules = (
      await this.doseRules.listRules(ownerId, { targetCrop, verifiedOnly: true })
    ).sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());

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

    // Fetch current weather context if coordinates exist (without inventing location).
    // Kepemilikan blok/stok/aturan dosis divalidasi ulang secara atomik di saveDraft.
    let weatherContext: unknown = null;
    try {
      const forecast = await this.weatherService.getForecastForOwner(ownerId, { blockId });
      if (forecast.available && forecast.current) {
        weatherContext = {
          provider: forecast.provider,
          source: forecast.source,
          fallbackUsed: forecast.fallbackUsed,
          adm4Code: forecast.adm4Code,
          forecastTime: forecast.forecastTime,
          analysisDate: forecast.analysisDate,
          fetchedAt: forecast.fetchedAt,
          current: forecast.current,
          nextDays: forecast.daily.slice(0, 3),
        };
      }
    } catch {
      weatherContext = null;
    }

    const schedule = await this.work.saveDraft(
      ownerId,
      {
        blockId,
        inventoryItemId,
        doseRuleId,
        title,
        workType,
        scheduledAt,
        plannedQuantity,
        plannedUnit,
        recommendationReason,
        weatherContext,
        limitations,
        generatedByAi: true,
      },
      'AI_AGENT',
    );
    const [createdDraft] = await this.attachScheduleRelations(ownerId, [schedule]);

    return {
      createdDraft,
      notice:
        'Draft rencana pekerjaan tersimpan dengan status DRAFT. Belum aktif dan belum mengurangi stok hingga disetujui pengelola pada Tahap 4.',
    };
  }

  private async attachScheduleRelations(ownerId: string, schedules: WorkSchedule[]) {
    const [blocks, items, rules] = await Promise.all([
      this.farm.getBlocksByIds(ownerId, schedules.map((s) => s.blockId)),
      this.inventory.getItemsByIds(ownerId, schedules.map((s) => s.inventoryItemId)),
      this.doseRules.getRulesByIds(ownerId, schedules.map((s) => s.doseRuleId)),
    ]);
    return schedules.map((schedule) => {
      const block = blocks.get(schedule.blockId);
      const item = items.get(schedule.inventoryItemId ?? '');
      const rule = rules.get(schedule.doseRuleId ?? '');
      return {
        ...schedule,
        block: block ? { id: block.id, name: block.name, cropType: block.cropType } : null,
        inventoryItem: item
          ? {
              id: item.id,
              productName: item.productName,
              currentStock: item.currentStock,
              unit: item.unit,
            }
          : null,
        doseRule: rule
          ? {
              id: rule.id,
              productName: rule.productName,
              doseAmount: rule.doseAmount,
              doseUnit: rule.doseUnit,
              verificationStatus: rule.verificationStatus,
            }
          : null,
      };
    });
  }

  private async handleGetWorkSchedule(ownerId: string, args: Record<string, unknown>) {
    const blockId = assertOptionalUuid(args.blockId, 'blockId');
    const status = assertOptionalEnum(args.status, Object.values(WorkScheduleStatus), 'status');
    const limit = assertOptionalLimit(args.limit, 10, 30);

    if (blockId) {
      await this.farm.getBlock(ownerId, blockId, {
        notFound: 'Blok tidak ditemukan.',
        forbidden: 'Anda tidak memiliki akses ke blok ini.',
      });
    }

    const found = await this.work.listSchedules(ownerId, {
      blockId,
      status,
      orderBy: 'scheduledAt_asc',
      limit,
    });
    const schedules = (await this.attachScheduleRelations(ownerId, found)).map(
      ({ inventoryItem, doseRule, ...schedule }) => ({
        ...schedule,
        inventoryItem: inventoryItem
          ? {
              id: inventoryItem.id,
              productName: inventoryItem.productName,
              unit: inventoryItem.unit,
            }
          : null,
        doseRule: doseRule
          ? {
              id: doseRule.id,
              productName: doseRule.productName,
              doseAmount: doseRule.doseAmount,
              doseUnit: doseRule.doseUnit,
            }
          : null,
      }),
    );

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

    const [orchards, blocks, foundDetections, items, movements, foundSchedules] =
      await Promise.all([
        this.farm.countOrchards(ownerId),
        this.farm.countBlocks(ownerId),
        this.activity.listDetections(ownerId, { since: periodStart, limit: 20 }),
        this.inventory.listItems(ownerId),
        this.inventory.listMovementsSince(ownerId, periodStart, 20),
        this.work.listSchedules(ownerId, {
          createdSince: periodStart,
          orderBy: 'scheduledAt_desc',
          limit: 20,
        }),
      ]);

    const detections = foundDetections.map(({ id, suspectedIssue, createdAt, blockId }) => ({
      id,
      suspectedIssue,
      createdAt,
      blockId,
    }));
    const inventoryItems = items.map(({ id, productName, currentStock, minimumStock, unit }) => ({
      id,
      productName,
      currentStock,
      minimumStock,
      unit,
    }));
    const recentMovements = movements.map(({ id, movementType, quantityChange, createdAt }) => ({
      id,
      movementType,
      quantityChange,
      createdAt,
    }));
    const schedules = foundSchedules.map(({ id, title, workType, status, scheduledAt }) => ({
      id,
      title,
      workType,
      status,
      scheduledAt,
    }));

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

    const report = await this.activity.createReport(ownerId, {
      title,
      periodStart,
      periodEnd,
      summaryData,
      generatedByAi: true,
    });

    await this.activity.appendAuditLog(ownerId, {
      actorType: 'AI_AGENT',
      action: 'GENERATE_WORK_REPORT',
      entityType: 'Report',
      entityId: report.id,
      details: { title, periodDays },
    });

    return { report };
  }
}

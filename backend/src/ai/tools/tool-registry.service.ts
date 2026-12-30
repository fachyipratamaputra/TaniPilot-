import { FunctionDeclaration, Type } from '@google/genai';
import { AsyncLocalStorage } from 'node:async_hooks';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import {
  AGRICULTURAL_IMAGE_SEARCH_PORT,
  AGRICULTURAL_KNOWLEDGE_PORT,
  AgriculturalImageSearchPort,
  AgriculturalKnowledgePort,
  AnalyzePlantImageToolInput,
  CreateDraftWorkPlanInput,
  GetApprovalStatusInput,
  GetBlockDataInput,
  GetDoseRulesInput,
  GetInventoryDataInput,
  GetOrchardDataInput,
  GetWeatherDataInput,
  GetWorkScheduleInput,
  PLANT_IMAGE_ANALYSIS_PORT,
  PlantImageAnalysisPort,
  RetrieveAgriculturalKnowledgeInput,
  SearchAgriculturalImagesInput,
  SubmitForApprovalInput,
  UpdateDraftWorkPlanInput,
  YOSEF_TOOLS_PORT,
  YosefToolsPort,
} from '../contracts/external-modules.contracts';
import { FunctionCallingService } from '../function-calling.service';
import {
  PLANTATION_COMMODITY_CODES,
} from '../knowledge/plantation-commodities.registry';
import { normalizeAdm4Code, parseWeatherProviderMode } from '../../weather/weather.types';
import { AiDataToolsService, ConfirmationRequiredError } from './ai-data-tools.service';
import { redactSensitiveText } from './tool-evidence.sanitizer';
import {
  RegisteredToolDefinition,
  ToolExecutionResult,
  ToolRegistryCatalogItem,
  ToolValidationOutcome,
} from './tool-registry.types';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Pola nama tool berbahaya yang selalu diblokir oleh kebijakan Human-in-the-Loop.
 */
const FORBIDDEN_TOOL_PATTERNS = [
  /approve/i,
  /reject/i,
  /deduct/i,
  /consume_stock/i,
  /update_inventory_stock/i,
  /delete_/i,
  /drop_/i,
  /execute_work/i,
  /realize/i,
  /complete_work/i,
  /activate_schedule/i,
  /sql/i,
];

function validateUuidField(
  args: Record<string, unknown>,
  field: string,
  required = false,
): string | undefined {
  const raw = args[field];
  if (raw === undefined || raw === null || raw === '') {
    if (required) {
      throw new Error(`Parameter "${field}" wajib diisi berupa UUID yang valid.`);
    }
    return undefined;
  }
  if (typeof raw !== 'string' || !UUID_REGEX.test(raw.trim())) {
    throw new Error(`Parameter "${field}" harus berupa UUID yang valid.`);
  }
  return raw.trim();
}

function validateStringField(
  args: Record<string, unknown>,
  field: string,
  options: { required?: boolean; minLength?: number; maxLength?: number } = {},
): string | undefined {
  const raw = args[field];
  if (raw === undefined || raw === null || raw === '') {
    if (options.required) {
      throw new Error(`Parameter "${field}" wajib diisi.`);
    }
    return undefined;
  }
  if (typeof raw !== 'string') {
    throw new Error(`Parameter "${field}" harus berupa teks.`);
  }
  const trimmed = raw.trim();
  if (options.required && !trimmed) {
    throw new Error(`Parameter "${field}" tidak boleh kosong.`);
  }
  if (options.minLength !== undefined && trimmed.length < options.minLength) {
    throw new Error(`Parameter "${field}" minimal ${options.minLength} karakter.`);
  }
  if (options.maxLength !== undefined && trimmed.length > options.maxLength) {
    throw new Error(`Parameter "${field}" maksimal ${options.maxLength} karakter.`);
  }
  return trimmed;
}

function validateIntegerRange(
  args: Record<string, unknown>,
  field: string,
  min: number,
  max: number,
): number | undefined {
  const raw = args[field];
  if (raw === undefined || raw === null || raw === '') {
    return undefined;
  }
  if (typeof raw === 'boolean' || (typeof raw !== 'number' && typeof raw !== 'string')) {
    throw new Error(`Parameter "${field}" harus bilangan bulat antara ${min} dan ${max}.`);
  }
  if (typeof raw === 'string' && !/^-?\d+$/.test(raw.trim())) {
    throw new Error(`Parameter "${field}" harus bilangan bulat antara ${min} dan ${max}.`);
  }
  const num = typeof raw === 'number' ? raw : Number(raw.trim());
  if (!Number.isInteger(num) || num < min || num > max) {
    throw new Error(`Parameter "${field}" harus bilangan bulat antara ${min} dan ${max}.`);
  }
  return num;
}

function validateNumberField(
  args: Record<string, unknown>,
  field: string,
  options: { required?: boolean; min?: number; max?: number; positive?: boolean } = {},
): number | undefined {
  const raw = args[field];
  if (raw === undefined || raw === null || raw === '') {
    if (options.required) {
      throw new Error(`Parameter "${field}" wajib diisi berupa angka.`);
    }
    return undefined;
  }
  if (typeof raw === 'boolean' || (typeof raw !== 'number' && typeof raw !== 'string')) {
    throw new Error(`Parameter "${field}" harus berupa angka yang valid.`);
  }
  const num = typeof raw === 'number' ? raw : Number(raw.trim().replace(',', '.'));
  if (!Number.isFinite(num)) {
    throw new Error(`Parameter "${field}" harus berupa angka yang valid.`);
  }
  if (options.positive && num <= 0) {
    throw new Error(`Parameter "${field}" harus lebih besar dari 0.`);
  }
  if (options.min !== undefined && num < options.min) {
    throw new Error(`Parameter "${field}" minimal ${options.min}.`);
  }
  if (options.max !== undefined && num > options.max) {
    throw new Error(`Parameter "${field}" maksimal ${options.max}.`);
  }
  return num;
}

function validateEnumField(
  args: Record<string, unknown>,
  field: string,
  allowed: readonly string[],
  required = false,
): string | undefined {
  const raw = args[field];
  if (raw === undefined || raw === null || raw === '') {
    if (required) {
      throw new Error(`Parameter "${field}" wajib diisi (${allowed.join(', ')}).`);
    }
    return undefined;
  }
  if (typeof raw !== 'string' || !allowed.includes(raw)) {
    throw new Error(`Parameter "${field}" tidak valid. Pilihan: ${allowed.join(', ')}.`);
  }
  return raw;
}

function wrapValidation(fn: (args: Record<string, unknown>) => Record<string, unknown>) {
  return (args: Record<string, unknown>): ToolValidationOutcome => {
    try {
      return { ok: true, normalizedArgs: fn(args) };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  };
}

const DEFAULT_TOOL_TIMEOUT_MS = 12_000;

function redactSecrets(message: string): string {
  return redactSensitiveText(message, 500);
}

async function runWithTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  const safeTimeout =
    Number.isFinite(timeoutMs) && timeoutMs >= 1000 ? Math.floor(timeoutMs) : DEFAULT_TOOL_TIMEOUT_MS;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error(`Eksekusi layanan "${label}" melewati batas waktu (${safeTimeout}ms).`));
        }, safeTimeout);
      }),
    ]);
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
}

export interface ToolExecutionOptions {
  timeoutMs?: number;
}

export interface ToolTurnLocationContext {
  latitude: number;
  longitude: number;
  label?: string;
  source: 'device_gps' | 'profile_location' | 'manual';
}

export interface ToolTurnContext {
  ownerId: string;
  requestId: string;
  confirmPendingAction: boolean;
  userLocation?: ToolTurnLocationContext;
}

@Injectable()
export class ToolRegistryService {
  private readonly logger = new Logger(ToolRegistryService.name);
  private readonly tools = new Map<string, RegisteredToolDefinition>();
  private readonly aliasMap = new Map<string, string>();
  /**
   * Isolasi konteks eksekusi per request/turn via AsyncLocalStorage agar tidak ada
   * race condition atau kebocoran konfirmasi/lokasi antar request maupun antar user.
   */
  private readonly turnContextStorage = new AsyncLocalStorage<ToolTurnContext>();

  constructor(
    private readonly legacyBridge: FunctionCallingService,
    @Optional() @Inject(YOSEF_TOOLS_PORT) private readonly yosefTools?: YosefToolsPort,
    @Optional()
    @Inject(PLANT_IMAGE_ANALYSIS_PORT)
    private readonly plantImagePort?: PlantImageAnalysisPort,
    @Optional()
    @Inject(AGRICULTURAL_KNOWLEDGE_PORT)
    private readonly knowledgePort?: AgriculturalKnowledgePort,
    @Optional() private readonly dataTools?: AiDataToolsService,
    @Optional()
    @Inject(AGRICULTURAL_IMAGE_SEARCH_PORT)
    private readonly imageSearchPort?: AgriculturalImageSearchPort,
  ) {
    this.registerDefaultTools();
  }

  /**
   * Menjalankan callback dengan konteks per-request/per-turn yang terisolasi penuh.
   */
  runWithTurnContext<T>(context: ToolTurnContext, fn: () => Promise<T>): Promise<T> {
    return this.turnContextStorage.run(
      {
        ownerId: context.ownerId,
        requestId: context.requestId,
        confirmPendingAction: Boolean(context.confirmPendingAction),
        userLocation: context.userLocation ? { ...context.userLocation } : undefined,
      },
      fn,
    );
  }

  /**
   * Mengambil konteks giliran aktif HANYA jika ownerId cocok dengan pemilik request saat ini.
   */
  private getActiveTurnContext(ownerId: string): ToolTurnContext | undefined {
    const store = this.turnContextStorage.getStore();
    if (!store || store.ownerId !== ownerId) {
      return undefined;
    }
    return store;
  }

  /**
   * Mendaftarkan atau mengganti implementasi tool secara modular (digunakan saat integrasi Arya/Yosef).
   */
  registerTool(definition: RegisteredToolDefinition): void {
    this.tools.set(definition.name, definition);
    if (definition.legacyAliases) {
      for (const alias of definition.legacyAliases) {
        this.aliasMap.set(alias, definition.name);
      }
    }
  }

  /**
   * Mendapatkan deklarasi FunctionDeclaration yang dikirim ke Gemini API.
   * Mencakup kontrak tool target agar agent dapat memilih tool sesuai kebutuhan
   * dan menerima respons jujur NOT_INTEGRATED jika modul eksternal belum tersedia.
   */
  getFunctionDeclarations(): FunctionDeclaration[] {
    return Array.from(this.tools.values()).map((tool) => tool.declaration);
  }

  /**
   * Mendapatkan katalog status integrasi seluruh tool (untuk dokumentasi / inspeksi internal).
   */
  getCatalog(): ToolRegistryCatalogItem[] {
    return Array.from(this.tools.values()).map((tool) => ({
      name: tool.name,
      ownerModule: tool.ownerModule,
      integrationStatus: tool.integrationStatus,
      safetyLevel: tool.safetyLevel,
      sourceLabel: tool.sourceLabel,
      description: tool.declaration.description ?? '',
      legacyAliases: tool.legacyAliases ?? [],
    }));
  }

  /**
   * Mengelompokkan seluruh kemampuan AI Agent ke 4 domain perkebunan yang terpisah tegas.
   */
  getCapabilityGroups() {
    return {
      search_plantation_images: {
        description:
          'Mencari gambar referensi tanaman perkebunan, hama, penyakit, dan perbandingan visual dari sumber ilmiah/terbuka tepercaya.',
        tools: ['search_plantation_images'],
        aliases: ['search_agricultural_images'],
      },
      analyze_plant_image: {
        description:
          'Menganalisis foto daun, buah, atau gejala yang diunggah pengguna dari berbagai komoditas perkebunan (indikasi awal, bukan diagnosis pasti).',
        tools: ['analyze_plant_image'],
        aliases: [],
      },
      plantation_knowledge_search: {
        description:
          'Mengambil pengetahuan agronomi perkebunan spesifik per komoditas (jujur menyatakan belum tersedia untuk komoditas yang belum terkurasi).',
        tools: ['retrieve_agricultural_knowledge'],
        aliases: ['plantation_knowledge_search'],
      },
      plantation_management_tools: {
        description:
          'Mengelola data kebun, blok, inventaris, aturan dosis, cuaca, jadwal/draft kerja, dan status persetujuan dengan Human-in-the-Loop.',
        tools: [
          'get_orchard_data',
          'create_orchard',
          'update_orchard_data',
          'get_block_data',
          'create_block',
          'update_block_data',
          'get_inventory_data',
          'create_inventory_item',
          'update_inventory_item',
          'adjust_inventory_stock',
          'get_dose_rules',
          'create_dose_rule',
          'get_weather_data',
          'get_work_schedule',
          'create_draft_work_plan',
          'update_draft_work_plan',
          'submit_for_approval',
          'get_approval_status',
          'get_care_rules',
          'prediksi_penyakit',
          'save_recommendation',
          'finalize_recommendation',
        ],
        aliases: [],
      },
    };
  }

  /**
   * Mengecek apakah nama tool dilarang secara eksplisit oleh kebijakan Human-in-the-Loop.
   */
  private isForbiddenOperation(rawName: string): boolean {
    if (rawName === 'get_approval_status' || rawName === 'submit_for_approval') {
      return false;
    }
    return FORBIDDEN_TOOL_PATTERNS.some((pattern) => pattern.test(rawName));
  }

  /**
   * Menjalankan tool melalui validasi kebijakan keamanan, validasi parameter,
   * pemeriksaan status integrasi, batas timeout, dan pencatatan log terstruktur.
   */
  async executeTool(
    ownerId: string,
    rawName: string,
    rawArgs: unknown,
    options?: ToolExecutionOptions,
  ): Promise<ToolExecutionResult> {
    const startedAt = Date.now();
    const args =
      rawArgs && typeof rawArgs === 'object' && !Array.isArray(rawArgs)
        ? (rawArgs as Record<string, unknown>)
        : {};

    if (this.isForbiddenOperation(rawName)) {
      this.logger.warn(`[HITL-BLOCK] Percobaan eksekusi tool terlarang "${rawName}" ditolak.`);
      return {
        toolName: rawName,
        args,
        ok: false,
        status: 'BLOCKED',
        ownerModule: 'LEGACY_BRIDGE',
        integrationStatus: 'WAITING_INTEGRATION',
        sourceLabel: 'Kebijakan Keamanan',
        durationMs: Date.now() - startedAt,
        error: `Operasi "${rawName}" diblokir oleh kebijakan Human-in-the-Loop TaniPilot. AI tidak diizinkan menyetujui, menolak, menjalankan pekerjaan, atau mengubah stok secara otomatis.`,
      };
    }

    const canonicalName = this.aliasMap.get(rawName) ?? rawName;
    const definition = this.tools.get(canonicalName);

    if (!definition) {
      return {
        toolName: rawName,
        args,
        ok: false,
        status: 'BLOCKED',
        ownerModule: 'LEGACY_BRIDGE',
        integrationStatus: 'WAITING_INTEGRATION',
        sourceLabel: 'Tool Registry',
        durationMs: Date.now() - startedAt,
        error: `Tool "${rawName}" tidak terdaftar atau tidak diizinkan oleh kebijakan keamanan TaniPilot.`,
      };
    }

    // Validasi parameter sebelum eksekusi
    let validatedArgs = args;
    if (definition.validate) {
      const validation = definition.validate(args);
      if (!validation.ok) {
        this.logger.warn(
          `[TOOL-INVALID] Tool "${definition.name}" ditolak validasi: ${validation.error}`,
        );
        return {
          toolName: rawName,
          args,
          ok: false,
          status: 'ERROR',
          ownerModule: definition.ownerModule,
          integrationStatus: definition.integrationStatus,
          sourceLabel: definition.sourceLabel,
          durationMs: Date.now() - startedAt,
          error: validation.error,
        };
      }
      validatedArgs = validation.normalizedArgs ?? args;
    }

    // Tool belum terintegrasi -> laporkan jujur, jangan buat data palsu
    if (definition.integrationStatus === 'WAITING_INTEGRATION' || !definition.execute) {
      this.logger.log(
        `[TOOL-WAITING] Tool "${definition.name}" (${definition.ownerModule}) belum terintegrasi.`,
      );
      return {
        toolName: rawName,
        args: validatedArgs,
        ok: false,
        status: 'NOT_INTEGRATED',
        ownerModule: definition.ownerModule,
        integrationStatus: 'WAITING_INTEGRATION',
        sourceLabel: definition.sourceLabel,
        durationMs: Date.now() - startedAt,
        error: `Layanan "${definition.sourceLabel}" (${definition.name}) belum terintegrasi dengan modul ${definition.ownerModule}. Jangan mengarang hasil untuk data ini; sampaikan kepada pengelola bahwa informasi ini belum tersedia.`,
      };
    }

    try {
      const timeoutMs = options?.timeoutMs ?? DEFAULT_TOOL_TIMEOUT_MS;
      const data = await runWithTimeout(
        definition.execute(ownerId, validatedArgs),
        timeoutMs,
        definition.sourceLabel,
      );
      const durationMs = Date.now() - startedAt;
      this.logger.log(
        `[TOOL-OK] ${definition.name} (${definition.ownerModule}/${definition.integrationStatus}) selesai dalam ${durationMs}ms`,
      );
      return {
        toolName: rawName,
        args: validatedArgs,
        ok: true,
        status: 'SUCCESS',
        ownerModule: definition.ownerModule,
        integrationStatus: definition.integrationStatus,
        sourceLabel: definition.sourceLabel,
        durationMs,
        data,
      };
    } catch (error) {
      const durationMs = Date.now() - startedAt;
      if (error instanceof ConfirmationRequiredError) {
        this.logger.log(
          `[TOOL-CONFIRM] ${definition.name} menunggu konfirmasi pengguna: ${error.confirmation.summary}`,
        );
        return {
          toolName: rawName,
          args: validatedArgs,
          ok: false,
          status: 'CONFIRMATION_REQUIRED',
          ownerModule: definition.ownerModule,
          integrationStatus: definition.integrationStatus,
          sourceLabel: definition.sourceLabel,
          durationMs,
          error: error.message,
          pendingConfirmation: error.confirmation,
        };
      }
      const message = redactSecrets(error instanceof Error ? error.message : String(error));
      this.logger.warn(`[TOOL-ERR] ${definition.name} gagal (${durationMs}ms): ${message}`);
      return {
        toolName: rawName,
        args: validatedArgs,
        ok: false,
        status: 'ERROR',
        ownerModule: definition.ownerModule,
        integrationStatus: definition.integrationStatus,
        sourceLabel: definition.sourceLabel,
        durationMs,
        error: message,
      };
    }
  }

  private async runLegacyBridge(
    ownerId: string,
    legacyToolName: string,
    args: Record<string, unknown>,
  ): Promise<unknown> {
    const result = await this.legacyBridge.executeTool(ownerId, legacyToolName, args);
    if (!result.ok) {
      throw new Error(result.error ?? `Eksekusi ${legacyToolName} gagal.`);
    }
    return result.data;
  }

  private extractDraftStatus(result: unknown): string | undefined {
    if (!result || typeof result !== 'object') {
      return undefined;
    }
    const obj = result as Record<string, unknown>;
    if (obj.createdDraft && typeof obj.createdDraft === 'object') {
      const status = (obj.createdDraft as Record<string, unknown>).status;
      return typeof status === 'string' ? status : undefined;
    }
    if (obj.updatedDraft && typeof obj.updatedDraft === 'object') {
      const status = (obj.updatedDraft as Record<string, unknown>).status;
      return typeof status === 'string' ? status : undefined;
    }
    return typeof obj.status === 'string' ? obj.status : undefined;
  }

  private registerDefaultTools(): void {
    // 1. get_orchard_data (Yosef target, bridged to FunctionCallingService)
    this.registerTool({
      name: 'get_orchard_data',
      ownerModule: 'YOSEF',
      integrationStatus: this.yosefTools?.getOrchardData ? 'INTEGRATED' : 'INTEGRATED_BRIDGE',
      safetyLevel: 'READ_ONLY',
      sourceLabel: 'Data Kebun',
      declaration: {
        name: 'get_orchard_data',
        description: 'Mengambil daftar kebun milik pengelola beserta ringkasan blok dan lokasi.',
        parameters: {
          type: Type.OBJECT,
          properties: {
            orchardId: {
              type: Type.STRING,
              description: 'Opsional UUID kebun tertentu.',
            },
          },
        },
      },
      validate: wrapValidation((args) => ({
        orchardId: validateUuidField(args, 'orchardId'),
      })),
      execute: async (ownerId, args) => {
        if (this.yosefTools?.getOrchardData) {
          return this.yosefTools.getOrchardData({
            ownerId,
            orchardId: args.orchardId as string | undefined,
          } satisfies GetOrchardDataInput);
        }
        return this.runLegacyBridge(ownerId, 'get_orchard_data', args);
      },
    });

    // 2. get_block_data (Yosef target, alias legacy get_block_details)
    this.registerTool({
      name: 'get_block_data',
      ownerModule: 'YOSEF',
      integrationStatus: this.yosefTools?.getBlockData ? 'INTEGRATED' : 'INTEGRATED_BRIDGE',
      safetyLevel: 'READ_ONLY',
      sourceLabel: 'Data Blok Tanaman',
      legacyAliases: ['get_block_details'],
      declaration: {
        name: 'get_block_data',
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
              description: 'Opsional UUID kebun untuk memfilter blok.',
            },
          },
        },
      },
      validate: wrapValidation((args) => ({
        blockId: validateUuidField(args, 'blockId'),
        orchardId: validateUuidField(args, 'orchardId'),
      })),
      execute: async (ownerId, args) => {
        if (this.yosefTools?.getBlockData) {
          return this.yosefTools.getBlockData({
            ownerId,
            blockId: args.blockId as string | undefined,
            orchardId: args.orchardId as string | undefined,
          } satisfies GetBlockDataInput);
        }
        return this.runLegacyBridge(ownerId, 'get_block_details', args);
      },
    });

    // 3. get_inventory_data (Yosef target, alias legacy get_inventory_status)
    this.registerTool({
      name: 'get_inventory_data',
      ownerModule: 'YOSEF',
      integrationStatus: this.yosefTools?.getInventoryData ? 'INTEGRATED' : 'INTEGRATED_BRIDGE',
      safetyLevel: 'READ_ONLY',
      sourceLabel: 'Stok Bahan',
      legacyAliases: ['get_inventory_status'],
      declaration: {
        name: 'get_inventory_data',
        description:
          'Mengambil status stok pupuk, pestisida, dan bahan perawatan tanaman milik pengelola.',
        parameters: {
          type: Type.OBJECT,
          properties: {
            category: {
              type: Type.STRING,
              description: 'Opsional kategori: FERTILIZER, PESTICIDE, atau PLANT_CARE.',
            },
            lowStockOnly: {
              type: Type.BOOLEAN,
              description: 'Jika true, hanya tampilkan produk dengan stok <= minimum.',
            },
          },
        },
      },
      validate: wrapValidation((args) => ({
        category: validateEnumField(args, 'category', ['FERTILIZER', 'PESTICIDE', 'PLANT_CARE']),
        lowStockOnly: args.lowStockOnly === true,
      })),
      execute: async (ownerId, args) => {
        if (this.yosefTools?.getInventoryData) {
          return this.yosefTools.getInventoryData({
            ownerId,
            category: args.category as GetInventoryDataInput['category'],
            lowStockOnly: Boolean(args.lowStockOnly),
          });
        }
        return this.runLegacyBridge(ownerId, 'get_inventory_status', args);
      },
    });

    // 4. get_weather_data (Yosef target, alias legacy get_weather_forecast)
    this.registerTool({
      name: 'get_weather_data',
      ownerModule: 'YOSEF',
      integrationStatus: this.yosefTools?.getWeatherData ? 'INTEGRATED' : 'INTEGRATED_BRIDGE',
      safetyLevel: 'READ_ONLY',
      sourceLabel: 'Data Cuaca Terkini',
      legacyAliases: ['get_weather_forecast'],
      declaration: {
        name: 'get_weather_data',
        description:
          'Mengambil kondisi cuaca terkini dan prakiraan melalui backend multi-provider (BMKG menggunakan kode wilayah ADM4 desa/kelurahan dan Open-Meteo menggunakan koordinat latitude/longitude; BUKAN pengukuran kelembapan tanah aktual). Jika pengguna menanyakan cuaca atau kebutuhan penyiraman untuk kebun/blok tertentu, kirim orchardId/blockId agar memakai lokasi & ADM4 kebun dari Firestore; jika tidak menyebut kebun tertentu, tool memakai lokasi GPS/profil pengelola. Gunakan provider="bmkg" | "open-meteo" | "auto", atau compareProviders=true bila pengguna meminta perbandingan BMKG dan Open-Meteo. Jangan mengarang koordinat maupun kode ADM4.',
        parameters: {
          type: Type.OBJECT,
          properties: {
            latitude: {
              type: Type.NUMBER,
              description: 'Opsional latitude lokasi pengguna (-90 s.d. 90).',
            },
            longitude: {
              type: Type.NUMBER,
              description: 'Opsional longitude lokasi pengguna (-180 s.d. 180).',
            },
            adm4Code: {
              type: Type.STRING,
              description:
                'Opsional kode wilayah desa/kelurahan ADM4 Kemendagri (format XX.XX.XX.XXXX) untuk BMKG. Jangan menebak kode ADM4.',
            },
            provider: {
              type: Type.STRING,
              description:
                'Opsional provider cuaca: "bmkg", "open-meteo", atau "auto". Kosongkan untuk mengikuti mode default backend.',
            },
            compareProviders: {
              type: Type.BOOLEAN,
              description:
                'Opsional true bila pengguna meminta membandingkan data BMKG dan Open-Meteo sekaligus secara terpisah.',
            },
            locationLabel: {
              type: Type.STRING,
              description: 'Opsional label lokasi.',
            },
            orchardId: {
              type: Type.STRING,
              description:
                'Opsional UUID kebun dari Firestore untuk mengambil cuaca berdasarkan koordinat/ADM4 kebun tersebut.',
            },
            blockId: {
              type: Type.STRING,
              description:
                'Opsional UUID blok dari Firestore untuk mengambil cuaca berdasarkan koordinat/ADM4 blok atau kebun induk.',
            },
          },
        },
      },
      validate: wrapValidation((args) => {
        const hasLat = args.latitude !== undefined && args.latitude !== null && args.latitude !== '';
        const hasLon = args.longitude !== undefined && args.longitude !== null && args.longitude !== '';
        let latitude: number | undefined;
        let longitude: number | undefined;
        if (hasLat || hasLon) {
          const lat = Number(args.latitude);
          const lon = Number(args.longitude);
          if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lon) || lon < -180 || lon > 180) {
            throw new Error('Koordinat cuaca harus berupa latitude (-90..90) dan longitude (-180..180) yang valid.');
          }
          latitude = lat;
          longitude = lon;
        }
        let adm4Code: string | undefined;
        if (args.adm4Code !== undefined && args.adm4Code !== null && args.adm4Code !== '') {
          const normalized = normalizeAdm4Code(args.adm4Code);
          if (!normalized) {
            throw new Error('Parameter "adm4Code" harus berformat XX.XX.XX.XXXX atau 10 digit angka Kemendagri.');
          }
          adm4Code = normalized;
        }
        let provider: 'open-meteo' | 'bmkg' | 'auto' | undefined;
        if (args.provider !== undefined && args.provider !== null && args.provider !== '') {
          const parsedProvider = parseWeatherProviderMode(args.provider);
          if (!parsedProvider) {
            throw new Error('Parameter "provider" harus bernilai "bmkg", "open-meteo", atau "auto".');
          }
          provider = parsedProvider;
        }
        return {
          latitude,
          longitude,
          adm4Code,
          provider,
          compareProviders: args.compareProviders === true ? true : undefined,
          locationLabel: validateStringField(args, 'locationLabel', { maxLength: 150 }),
          orchardId: validateUuidField(args, 'orchardId'),
          blockId: validateUuidField(args, 'blockId'),
        };
      }),
      execute: async (ownerId, args) => {
        const runtimeLoc = this.getActiveTurnContext(ownerId)?.userLocation;
        const explicitBlockOrOrchard = Boolean(args.blockId || args.orchardId);
        const resolvedLat =
          (args.latitude as number | undefined) ??
          (!explicitBlockOrOrchard ? runtimeLoc?.latitude : undefined);
        const resolvedLon =
          (args.longitude as number | undefined) ??
          (!explicitBlockOrOrchard ? runtimeLoc?.longitude : undefined);
        const resolvedLabel =
          (args.locationLabel as string | undefined) ??
          (!explicitBlockOrOrchard ? runtimeLoc?.label : undefined);
        const resolvedSource =
          resolvedLat !== undefined && resolvedLon !== undefined
            ? (runtimeLoc?.source ?? 'device_gps')
            : undefined;

        if (this.yosefTools?.getWeatherData) {
          return this.yosefTools.getWeatherData({
            ownerId,
            orchardId: args.orchardId as string | undefined,
            blockId: args.blockId as string | undefined,
            latitude: resolvedLat,
            longitude: resolvedLon,
            adm4Code: args.adm4Code as string | undefined,
            provider: args.provider as 'open-meteo' | 'bmkg' | 'auto' | undefined,
            compareProviders: args.compareProviders === true ? true : undefined,
            locationLabel: resolvedLabel,
            locationSource: resolvedSource,
          } satisfies GetWeatherDataInput);
        }
        return this.runLegacyBridge(ownerId, 'get_weather_forecast', {
          ...args,
          ...(resolvedLat !== undefined && resolvedLon !== undefined
            ? {
                latitude: resolvedLat,
                longitude: resolvedLon,
                locationLabel: resolvedLabel,
                locationSource: resolvedSource,
              }
            : {}),
        });
      },
    });

    // 5. get_dose_rules (Yosef target, alias legacy get_verified_dose_rules)
    this.registerTool({
      name: 'get_dose_rules',
      ownerModule: 'YOSEF',
      integrationStatus: this.yosefTools?.getDoseRules ? 'INTEGRATED' : 'INTEGRATED_BRIDGE',
      safetyLevel: 'READ_ONLY',
      sourceLabel: 'Aturan Dosis Terverifikasi',
      legacyAliases: ['get_verified_dose_rules'],
      declaration: {
        name: 'get_dose_rules',
        description:
          'Mengambil aturan dosis resmi yang SUDAH TERVERIFIKASI (non-simulasi) milik pengelola.',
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
      validate: wrapValidation((args) => ({
        targetCrop: validateEnumField(args, 'targetCrop', [
          'CITRUS',
          'MANGO',
          'BANANA',
          'GUAVA',
          'CRYSTAL_GUAVA',
          'OTHER',
        ]),
        search: validateStringField(args, 'search', { maxLength: 100 }),
      })),
      execute: async (ownerId, args) => {
        if (this.yosefTools?.getDoseRules) {
          return this.yosefTools.getDoseRules({
            ownerId,
            targetCrop: args.targetCrop as GetDoseRulesInput['targetCrop'],
            search: args.search as string | undefined,
          });
        }
        return this.runLegacyBridge(ownerId, 'get_verified_dose_rules', args);
      },
    });

    // 6. get_work_schedule (Yosef target, bridged)
    this.registerTool({
      name: 'get_work_schedule',
      ownerModule: 'YOSEF',
      integrationStatus: this.yosefTools?.getWorkSchedule ? 'INTEGRATED' : 'INTEGRATED_BRIDGE',
      safetyLevel: 'READ_ONLY',
      sourceLabel: 'Jadwal Pekerjaan',
      declaration: {
        name: 'get_work_schedule',
        description: 'Mengambil daftar jadwal atau draft rencana pekerjaan milik pengelola.',
        parameters: {
          type: Type.OBJECT,
          properties: {
            blockId: { type: Type.STRING, description: 'Opsional UUID blok.' },
            status: {
              type: Type.STRING,
              description:
                'Opsional status: DRAFT, PENDING_APPROVAL, APPROVED, REJECTED, COMPLETED, CANCELLED.',
            },
            limit: { type: Type.INTEGER, description: 'Jumlah maksimal jadwal (1-30).' },
          },
        },
      },
      validate: wrapValidation((args) => ({
        blockId: validateUuidField(args, 'blockId'),
        status: validateEnumField(args, 'status', [
          'DRAFT',
          'PENDING_APPROVAL',
          'APPROVED',
          'REJECTED',
          'COMPLETED',
          'CANCELLED',
        ]),
        limit: validateIntegerRange(args, 'limit', 1, 30),
      })),
      execute: async (ownerId, args) => {
        if (this.yosefTools?.getWorkSchedule) {
          return this.yosefTools.getWorkSchedule({
            ownerId,
            blockId: args.blockId as string | undefined,
            status: args.status as GetWorkScheduleInput['status'],
            limit: args.limit as number | undefined,
          });
        }
        return this.runLegacyBridge(ownerId, 'get_work_schedule', args);
      },
    });

    // 7. create_draft_work_plan (Yosef target, DRAFT_ONLY strictly enforced)
    this.registerTool({
      name: 'create_draft_work_plan',
      ownerModule: 'YOSEF',
      integrationStatus: this.yosefTools?.createDraftWorkPlan ? 'INTEGRATED' : 'INTEGRATED_BRIDGE',
      safetyLevel: 'DRAFT_ONLY',
      sourceLabel: 'Draft Rencana Kerja',
      declaration: {
        name: 'create_draft_work_plan',
        description:
          'Menyimpan usulan rencana kerja dengan status DRAFT saja (TIDAK menyetujui, mengaktifkan jadwal, atau mengurangi stok). Pengelola kebun tetap memutuskan persetujuan akhir.',
        parameters: {
          type: Type.OBJECT,
          properties: {
            blockId: { type: Type.STRING, description: 'UUID blok kebun sasaran.' },
            title: { type: Type.STRING, description: 'Judul singkat rencana kerja (3-200 karakter).' },
            workType: {
              type: Type.STRING,
              description: 'FERTILIZATION, SPRAYING, INSPECTION, PRUNING, atau OTHER_CARE.',
            },
            scheduledAt: {
              type: Type.STRING,
              description: 'Tanggal/waktu rencana format ISO 8601.',
            },
            inventoryItemId: { type: Type.STRING, description: 'Opsional UUID bahan stok.' },
            doseRuleId: { type: Type.STRING, description: 'Opsional UUID aturan dosis TERVERIFIKASI.' },
            plannedQuantity: { type: Type.NUMBER, description: 'Opsional perkiraan jumlah bahan (> 0).' },
            plannedUnit: { type: Type.STRING, description: 'Opsional satuan jumlah bahan.' },
            recommendationReason: {
              type: Type.STRING,
              description: 'Alasan penyusunan draft dan sumber data yang dipakai.',
            },
            limitations: {
              type: Type.STRING,
              description: 'Informasi yang belum tersedia atau keterbatasan rekomendasi.',
            },
          },
          required: ['blockId', 'title', 'workType', 'scheduledAt', 'recommendationReason'],
        },
      },
      validate: wrapValidation((args) => {
        const scheduledAt = validateStringField(args, 'scheduledAt', { required: true });
        if (!scheduledAt || Number.isNaN(Date.parse(scheduledAt))) {
          throw new Error('Parameter "scheduledAt" wajib berupa tanggal ISO 8601 yang valid.');
        }

        let plannedQuantity: number | undefined;
        if (args.plannedQuantity !== undefined && args.plannedQuantity !== null) {
          const num = Number(args.plannedQuantity);
          if (!Number.isFinite(num) || num <= 0) {
            throw new Error('Parameter "plannedQuantity" harus berupa angka lebih besar dari 0.');
          }
          plannedQuantity = num;
        }

        return {
          blockId: validateUuidField(args, 'blockId', true),
          title: validateStringField(args, 'title', {
            required: true,
            minLength: 3,
            maxLength: 200,
          }),
          workType: validateEnumField(
            args,
            'workType',
            ['FERTILIZATION', 'SPRAYING', 'INSPECTION', 'PRUNING', 'OTHER_CARE'],
            true,
          ),
          scheduledAt,
          inventoryItemId: validateUuidField(args, 'inventoryItemId'),
          doseRuleId: validateUuidField(args, 'doseRuleId'),
          plannedQuantity,
          plannedUnit: validateStringField(args, 'plannedUnit', { maxLength: 40 }),
          recommendationReason: validateStringField(args, 'recommendationReason', {
            required: true,
            minLength: 5,
            maxLength: 2000,
          }),
          limitations: validateStringField(args, 'limitations', { maxLength: 2000 }),
        };
      }),
      execute: async (ownerId, args) => {
        const result = this.yosefTools?.createDraftWorkPlan
          ? await this.yosefTools.createDraftWorkPlan({
              ...(args as Omit<CreateDraftWorkPlanInput, 'ownerId'>),
              ownerId,
            })
          : await this.runLegacyBridge(ownerId, 'create_draft_work_plan', args);

        const resolvedStatus = this.extractDraftStatus(result);
        if (resolvedStatus !== 'DRAFT') {
          this.logger.warn(
            `[HITL-BLOCK] create_draft_work_plan mengembalikan status tidak valid: "${String(resolvedStatus)}"`,
          );
          throw new Error(
            'Pelanggaran kebijakan Human-in-the-Loop: create_draft_work_plan hanya diizinkan menghasilkan rencana berstatus DRAFT.',
          );
        }

        return result;
      },
    });

    // 7b. update_draft_work_plan (Yosef ApprovalWorkflowRepository.editPlan — DRAFT/PENDING_APPROVAL -> DRAFT)
    this.registerTool({
      name: 'update_draft_work_plan',
      ownerModule: 'YOSEF',
      integrationStatus: this.yosefTools?.updateDraftWorkPlan ? 'INTEGRATED' : 'WAITING_INTEGRATION',
      safetyLevel: 'DRAFT_ONLY',
      sourceLabel: 'Revisi Draft Rencana Kerja',
      declaration: {
        name: 'update_draft_work_plan',
        description:
          'Memperbarui draft rencana kerja yang sudah ada milik pengelola (HANYA status DRAFT atau PENDING_APPROVAL) tanpa membuat draft duplikat. Setelah direvisi, status otomatis kembali ke DRAFT dan tercatat di audit log.',
        parameters: {
          type: Type.OBJECT,
          properties: {
            scheduleId: {
              type: Type.STRING,
              description: 'UUID jadwal/draft rencana kerja yang ingin diperbarui.',
            },
            title: {
              type: Type.STRING,
              description: 'Opsional judul rencana kerja terbaru (3-200 karakter).',
            },
            scheduledAt: {
              type: Type.STRING,
              description: 'Opsional tanggal/waktu pelaksanaan baru (format ISO 8601).',
            },
            plannedQuantity: {
              type: Type.NUMBER,
              description: 'Opsional perkiraan jumlah bahan baru (> 0).',
            },
            revisionReason: {
              type: Type.STRING,
              description: 'Alasan revisi berdasarkan koreksi atau masukan pengelola kebun.',
            },
          },
          required: ['scheduleId'],
        },
      },
      validate: wrapValidation((args) => {
        const scheduleId = validateUuidField(args, 'scheduleId', true);
        const title = validateStringField(args, 'title', { minLength: 3, maxLength: 200 });
        const scheduledAt = validateStringField(args, 'scheduledAt', { maxLength: 64 });
        if (scheduledAt && Number.isNaN(Date.parse(scheduledAt))) {
          throw new Error('Parameter "scheduledAt" wajib berupa tanggal ISO 8601 yang valid.');
        }
        const plannedQuantity = validateNumberField(args, 'plannedQuantity', { positive: true });
        const revisionReason = validateStringField(args, 'revisionReason', { maxLength: 500 });

        if (title === undefined && scheduledAt === undefined && plannedQuantity === undefined) {
          throw new Error(
            'Minimal satu field perubahan (title, scheduledAt, atau plannedQuantity) wajib diisi.',
          );
        }

        return {
          scheduleId,
          title,
          scheduledAt,
          plannedQuantity,
          revisionReason,
        };
      }),
      execute: this.yosefTools?.updateDraftWorkPlan
        ? async (ownerId, args) => {
            const result = await this.yosefTools!.updateDraftWorkPlan!({
              ...(args as Omit<UpdateDraftWorkPlanInput, 'ownerId'>),
              ownerId,
            });
            const resolvedStatus = this.extractDraftStatus(result);
            if (resolvedStatus !== 'DRAFT') {
              this.logger.warn(
                `[HITL-BLOCK] update_draft_work_plan mengembalikan status tidak valid: "${String(resolvedStatus)}"`,
              );
              throw new Error(
                'Pelanggaran kebijakan Human-in-the-Loop: update_draft_work_plan hanya diizinkan menghasilkan status DRAFT.',
              );
            }
            return result;
          }
        : undefined,
    });

    // 7c. submit_for_approval (Yosef ApprovalWorkflowRepository.submitForApproval — DRAFT -> PENDING_APPROVAL)
    this.registerTool({
      name: 'submit_for_approval',
      ownerModule: 'YOSEF',
      integrationStatus: this.yosefTools?.submitForApproval ? 'INTEGRATED' : 'INTEGRATED_BRIDGE',
      safetyLevel: 'DRAFT_ONLY',
      sourceLabel: 'Pengajuan Persetujuan Draft',
      declaration: {
        name: 'submit_for_approval',
        description:
          'Mengajukan draft rencana kerja dari status DRAFT menjadi PENDING_APPROVAL agar ditinjau pengelola kebun. Aman/idempoten dan TIDAK PERNAH menyetujui rencana.',
        parameters: {
          type: Type.OBJECT,
          properties: {
            scheduleId: {
              type: Type.STRING,
              description: 'UUID draft rencana kerja yang akan diajukan untuk persetujuan.',
            },
          },
          required: ['scheduleId'],
        },
      },
      validate: wrapValidation((args) => ({
        scheduleId: validateUuidField(args, 'scheduleId', true),
      })),
      execute: async (ownerId, args) => {
        const result = this.yosefTools?.submitForApproval
          ? await this.yosefTools.submitForApproval({
              ownerId,
              scheduleId: args.scheduleId as string,
            } satisfies SubmitForApprovalInput)
          : await this.runLegacyBridge(ownerId, 'submit_for_approval', args);

        const resolvedStatus = this.extractDraftStatus(result);
        if (resolvedStatus !== 'PENDING_APPROVAL') {
          this.logger.warn(
            `[HITL-BLOCK] submit_for_approval mengembalikan status tidak valid: "${String(resolvedStatus)}"`,
          );
          throw new Error(
            'Pelanggaran kebijakan Human-in-the-Loop: submit_for_approval hanya diizinkan menghasilkan status PENDING_APPROVAL.',
          );
        }
        return result;
      },
    });

    // 8. get_approval_status (Yosef target — WAITING_INTEGRATION until Yosef's ApprovalsModule ready)
    this.registerTool({
      name: 'get_approval_status',
      ownerModule: 'YOSEF',
      integrationStatus: this.yosefTools?.getApprovalStatus ? 'INTEGRATED' : 'WAITING_INTEGRATION',
      safetyLevel: 'READ_ONLY',
      sourceLabel: 'Status Persetujuan',
      declaration: {
        name: 'get_approval_status',
        description:
          'Memeriksa status persetujuan pengelola kebun terhadap draft rencana pekerjaan. (Catatan: modul persetujuan mungkin belum terintegrasi.)',
        parameters: {
          type: Type.OBJECT,
          properties: {
            workScheduleId: { type: Type.STRING, description: 'Opsional UUID jadwal/draft kerja.' },
            blockId: { type: Type.STRING, description: 'Opsional UUID blok.' },
            limit: { type: Type.INTEGER, description: 'Jumlah maksimal hasil (1-20).' },
          },
        },
      },
      validate: wrapValidation((args) => ({
        workScheduleId: validateUuidField(args, 'workScheduleId'),
        blockId: validateUuidField(args, 'blockId'),
        limit: validateIntegerRange(args, 'limit', 1, 20),
      })),
      execute: this.yosefTools?.getApprovalStatus
        ? async (ownerId, args) =>
            this.yosefTools!.getApprovalStatus!({
              ownerId,
              workScheduleId: args.workScheduleId as string | undefined,
              blockId: args.blockId as string | undefined,
              limit: args.limit as number | undefined,
            } satisfies GetApprovalStatusInput)
        : undefined,
    });

    // 9. analyze_plant_image (Terintegrasi via PLANT_IMAGE_ANALYSIS_PORT -> ImageAnalysisService)
    this.registerTool({
      name: 'analyze_plant_image',
      ownerModule: 'ARYA',
      integrationStatus: this.plantImagePort ? 'INTEGRATED' : 'WAITING_INTEGRATION',
      safetyLevel: 'ADVISORY',
      sourceLabel: 'Analisis Foto Tanaman',
      declaration: {
        name: 'analyze_plant_image',
        description:
          'Menjalankan analisis visual awal terhadap foto daun/buah milik pengguna dari berbagai komoditas perkebunan. Wajib menggunakan detectionId atau storagePath milik akun pengguna (bukan URL eksternal). Jika komoditas/gejala tidak pasti, sampaikan keterbatasan dan minta klarifikasi.',
        parameters: {
          type: Type.OBJECT,
          properties: {
            detectionId: { type: Type.STRING, description: 'Opsional UUID deteksi foto milik pengguna.' },
            storagePath: {
              type: Type.STRING,
              description: 'Opsional path foto privat milik pengguna di Supabase Storage (bukan URL eksternal).',
            },
            blockId: { type: Type.STRING, description: 'Opsional UUID blok terkait.' },
            notes: { type: Type.STRING, description: 'Opsional catatan gejala dari pengelola.' },
          },
        },
      },
      validate: wrapValidation((args) => {
        const storagePath = validateStringField(args, 'storagePath', { maxLength: 500 });
        if (
          storagePath &&
          (storagePath.startsWith('/') ||
            storagePath.includes('..') ||
            storagePath.includes('\\') ||
            /^[a-z]+:\/\//i.test(storagePath))
        ) {
          throw new Error(
            'Parameter "storagePath" tidak valid. Gunakan path penyimpanan privat milik pengguna, bukan URL atau path relatif.',
          );
        }
        return {
          detectionId: validateUuidField(args, 'detectionId'),
          storagePath,
          blockId: validateUuidField(args, 'blockId'),
          notes: validateStringField(args, 'notes', { maxLength: 1000 }),
        };
      }),
      execute: this.plantImagePort
        ? async (ownerId, args) =>
            this.plantImagePort!.analyzePlantImage({
              ownerId,
              detectionId: args.detectionId as string | undefined,
              storagePath: args.storagePath as string | undefined,
              blockId: args.blockId as string | undefined,
              notes: args.notes as string | undefined,
            } satisfies AnalyzePlantImageToolInput)
        : undefined,
    });

    // 10. retrieve_agricultural_knowledge (Arya target — alias canonical plantation_knowledge_search)
    this.registerTool({
      name: 'retrieve_agricultural_knowledge',
      ownerModule: 'ARYA',
      integrationStatus: this.knowledgePort ? 'INTEGRATED' : 'WAITING_INTEGRATION',
      safetyLevel: 'READ_ONLY',
      sourceLabel: 'Basis Pengetahuan Perkebunan',
      legacyAliases: ['plantation_knowledge_search'],
      declaration: {
        name: 'retrieve_agricultural_knowledge',
        description:
          this.knowledgePort
            ? 'plantation_knowledge_search: WAJIB dipanggil sebelum memberi rekomendasi agronomi final (penyiraman/irigasi, drainase, pemupukan, pengendalian hama, dan penyakit tanaman). Mengambil referensi spesifik komoditas beserta judul, sumber, dan URL dokumen. Jangan menerapkan hasil satu komoditas ke komoditas lain; jika count: 0, akui keterbatasan dan jangan mengarang dosis/referensi.'
            : 'Mengambil referensi agronomi perkebunan terpercaya (RAG) berdasarkan komoditas. (Catatan: modul Knowledge Base Arya mungkin belum terintegrasi.)',
        parameters: {
          type: Type.OBJECT,
          properties: {
            query: {
              type: Type.STRING,
              description: 'Pertanyaan atau kata kunci gejala/hama/penyakit/perawatan.',
            },
            cropType: {
              type: Type.STRING,
              description:
                'Kode komoditas perkebunan (mis. CITRUS, OIL_PALM, RUBBER, COFFEE, COCOA, TEA, COCONUT, SUGARCANE, MANGO, CRYSTAL_GUAVA, OTHER).',
            },
            topK: { type: Type.INTEGER, description: 'Jumlah referensi maksimal (1-10).' },
          },
          required: ['query'],
        },
      },
      validate: wrapValidation((args) => ({
        query: validateStringField(args, 'query', {
          required: true,
          minLength: 2,
          maxLength: 500,
        }),
        cropType: validateStringField(args, 'cropType', { maxLength: 60 }),
        topK: validateIntegerRange(args, 'topK', 1, 10),
      })),
      execute: this.knowledgePort
        ? async (ownerId, args) =>
            this.knowledgePort!.retrieveKnowledge({
              ownerId,
              query: args.query as string,
              cropType: args.cropType as string | undefined,
              topK: args.topK as number | undefined,
            } satisfies RetrieveAgriculturalKnowledgeInput)
        : undefined,
    });

    // 10b. search_plantation_images (Reference image search — distinct from analyze_plant_image)
    this.registerTool({
      name: 'search_plantation_images',
      ownerModule: 'ARYA',
      integrationStatus: this.imageSearchPort ? 'INTEGRATED' : 'WAITING_INTEGRATION',
      safetyLevel: 'READ_ONLY',
      sourceLabel: 'Gambar Referensi Perkebunan',
      legacyAliases: ['search_agricultural_images'],
      declaration: {
        name: 'search_plantation_images',
        description:
          'Mencari GAMBAR REFERENSI tanaman perkebunan (kelapa sawit, karet, kopi, kakao, teh, kelapa, tebu, jeruk, dll.), hama, penyakit, gejala kerusakan, atau perbandingan sehat vs sakit dari sumber ilmiah/terbuka tepercaya. JANGAN gunakan untuk menganalisis foto unggahan pengguna (itu tugas analyze_plant_image).',
        parameters: {
          type: Type.OBJECT,
          properties: {
            query: {
              type: Type.STRING,
              description:
                'Kata kunci pencarian gambar beserta nama komoditas (mis. "karat daun kopi", "ganoderma kelapa sawit", "CVPD daun jeruk").',
            },
            cropType: {
              type: Type.STRING,
              description: `Opsional kode komoditas perkebunan: ${PLANTATION_COMMODITY_CODES.join(', ')}.`,
            },
            pestOrDisease: {
              type: Type.STRING,
              description: 'Opsional nama hama/penyakit spesifik.',
            },
            symptoms: {
              type: Type.STRING,
              description: 'Opsional gejala visual yang dicari.',
            },
            comparisonMode: {
              type: Type.BOOLEAN,
              description: 'Set true bila pengguna meminta perbandingan tanaman sehat vs sakit.',
            },
            limit: {
              type: Type.INTEGER,
              description: 'Jumlah maksimal gambar referensi (1-8, default 4).',
            },
          },
          required: ['query'],
        },
      },
      validate: wrapValidation((args) => ({
        query: validateStringField(args, 'query', {
          required: true,
          minLength: 2,
          maxLength: 300,
        }),
        cropType: validateEnumField(args, 'cropType', PLANTATION_COMMODITY_CODES),
        pestOrDisease: validateStringField(args, 'pestOrDisease', { maxLength: 150 }),
        symptoms: validateStringField(args, 'symptoms', { maxLength: 200 }),
        comparisonMode: args.comparisonMode === true,
        limit: validateIntegerRange(args, 'limit', 1, 8),
      })),
      execute: this.imageSearchPort
        ? async (ownerId, args) =>
            this.imageSearchPort!.searchImages({
              ownerId,
              query: args.query as string,
              cropType: args.cropType as string | undefined,
              pestOrDisease: args.pestOrDisease as string | undefined,
              symptoms: args.symptoms as string | undefined,
              comparisonMode: args.comparisonMode === true,
              limit: args.limit as number | undefined,
            } satisfies SearchAgriculturalImagesInput)
        : undefined,
    });

    // 11. Legacy bridge: get_recent_detections (kept so existing Tahap 3 detection history works)
    this.registerTool({
      name: 'get_recent_detections',
      ownerModule: 'LEGACY_BRIDGE',
      integrationStatus: 'INTEGRATED_BRIDGE',
      safetyLevel: 'READ_ONLY',
      sourceLabel: 'Riwayat Deteksi Foto',
      declaration: {
        name: 'get_recent_detections',
        description:
          'Mengambil histori hasil deteksi foto tanaman sebelumnya milik pengelola (indikasi visual awal, bukan diagnosis pasti).',
        parameters: {
          type: Type.OBJECT,
          properties: {
            blockId: { type: Type.STRING, description: 'Opsional UUID blok.' },
            limit: { type: Type.INTEGER, description: 'Jumlah maksimal deteksi (1-20).' },
          },
        },
      },
      validate: wrapValidation((args) => ({
        blockId: validateUuidField(args, 'blockId'),
        limit: validateIntegerRange(args, 'limit', 1, 20),
      })),
      execute: async (ownerId, args) => this.runLegacyBridge(ownerId, 'get_recent_detections', args),
    });

    // 12. Legacy bridge: generate_work_report (kept for backwards compatibility)
    this.registerTool({
      name: 'generate_work_report',
      ownerModule: 'LEGACY_BRIDGE',
      integrationStatus: 'INTEGRATED_BRIDGE',
      safetyLevel: 'DRAFT_ONLY',
      sourceLabel: 'Ringkasan Laporan Kebun',
      declaration: {
        name: 'generate_work_report',
        description: 'Menyusun dan menyimpan ringkasan laporan operasional perkebunan dari data nyata.',
        parameters: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING, description: 'Judul laporan.' },
            periodDays: { type: Type.INTEGER, description: 'Rentang hari ke belakang (1-365).' },
          },
        },
      },
      validate: wrapValidation((args) => ({
        title: validateStringField(args, 'title', { maxLength: 180 }),
        periodDays: validateIntegerRange(args, 'periodDays', 1, 365),
      })),
      execute: async (ownerId, args) => this.runLegacyBridge(ownerId, 'generate_work_report', args),
    });

    // 13-20. Master Data CREATE/UPDATE & Confirmed Stock Adjustment (official services/repositories)
    const cropTypes = ['CITRUS', 'MANGO', 'BANANA', 'GUAVA', 'CRYSTAL_GUAVA', 'OTHER'] as const;
    const blockGrowthStages = [
      'VEGETATIVE',
      'FLOWERING',
      'FRUIT_DEVELOPMENT',
      'HARVEST',
      'POST_HARVEST',
      'DORMANT',
      'UNKNOWN',
    ] as const;
    const blockActiveStatuses = ['ACTIVE', 'INACTIVE'] as const;
    const invCategories = ['FERTILIZER', 'PESTICIDE', 'PLANT_CARE'] as const;

    this.registerTool({
      name: 'create_orchard',
      ownerModule: 'YOSEF',
      integrationStatus: this.dataTools ? 'INTEGRATED' : 'WAITING_INTEGRATION',
      safetyLevel: 'WRITE_DATA',
      sourceLabel: 'Simpan Data Kebun',
      declaration: {
        name: 'create_orchard',
        description:
          'Membuat dan menyimpan kebun baru ke Firestore milik pengelola yang sedang login. Pastikan nama dan lokasi kebun tersedia (tanyakan lokasi jika belum diberikan pengguna). Memeriksa duplikasi nama kebun sebelum menyimpan.',
        parameters: {
          type: Type.OBJECT,
          properties: {
            name: { type: Type.STRING, description: 'Nama kebun (2-150 karakter).' },
            location: {
              type: Type.STRING,
              description: 'Lokasi/alamat kebun (wajib, 2-250 karakter).',
            },
            primaryCrop: {
              type: Type.STRING,
              description: 'Komoditas utama: CITRUS, MANGO, BANANA, GUAVA, CRYSTAL_GUAVA (legacy), atau OTHER (default CITRUS).',
            },
            totalAreaHa: { type: Type.NUMBER, description: 'Opsional luas total kebun (hektare, > 0).' },
            latitude: { type: Type.NUMBER, description: 'Opsional latitude (-90..90).' },
            longitude: { type: Type.NUMBER, description: 'Opsional longitude (-180..180).' },
            conditionNotes: { type: Type.STRING, description: 'Opsional catatan kondisi kebun.' },
          },
          required: ['name', 'location'],
        },
      },
      validate: wrapValidation((args) => ({
        name: validateStringField(args, 'name', { required: true, minLength: 2, maxLength: 150 }),
        location: validateStringField(args, 'location', {
          required: true,
          minLength: 2,
          maxLength: 250,
        }),
        primaryCrop: validateEnumField(args, 'primaryCrop', cropTypes),
        totalAreaHa: validateNumberField(args, 'totalAreaHa', { positive: true }),
        latitude: validateNumberField(args, 'latitude', { min: -90, max: 90 }),
        longitude: validateNumberField(args, 'longitude', { min: -180, max: 180 }),
        conditionNotes: validateStringField(args, 'conditionNotes', { maxLength: 1000 }),
      })),
      execute: this.dataTools
        ? async (ownerId, args) =>
            this.dataTools!.createOrchard(ownerId, args as Parameters<AiDataToolsService['createOrchard']>[1])
        : undefined,
    });

    this.registerTool({
      name: 'update_orchard_data',
      ownerModule: 'YOSEF',
      integrationStatus: this.dataTools ? 'INTEGRATED' : 'WAITING_INTEGRATION',
      safetyLevel: 'WRITE_DATA',
      sourceLabel: 'Perbarui Data Kebun',
      declaration: {
        name: 'update_orchard_data',
        description: 'Memperbarui metadata kebun milik pengelola yang sedang login.',
        parameters: {
          type: Type.OBJECT,
          properties: {
            orchardId: { type: Type.STRING, description: 'UUID kebun milik pengelola.' },
            name: { type: Type.STRING, description: 'Opsional nama baru kebun.' },
            location: { type: Type.STRING, description: 'Opsional lokasi baru kebun.' },
            primaryCrop: {
              type: Type.STRING,
              description: 'Opsional komoditas utama: CITRUS, MANGO, BANANA, GUAVA, CRYSTAL_GUAVA (legacy), OTHER.',
            },
            totalAreaHa: { type: Type.NUMBER, description: 'Opsional luas total kebun (ha, > 0).' },
            latitude: { type: Type.NUMBER, description: 'Opsional latitude (-90..90).' },
            longitude: { type: Type.NUMBER, description: 'Opsional longitude (-180..180).' },
            conditionNotes: { type: Type.STRING, description: 'Opsional catatan kondisi kebun.' },
          },
          required: ['orchardId'],
        },
      },
      validate: wrapValidation((args) => ({
        orchardId: validateUuidField(args, 'orchardId', true),
        name: validateStringField(args, 'name', { minLength: 2, maxLength: 150 }),
        location: validateStringField(args, 'location', { minLength: 2, maxLength: 250 }),
        primaryCrop: validateEnumField(args, 'primaryCrop', cropTypes),
        totalAreaHa: validateNumberField(args, 'totalAreaHa', { positive: true }),
        latitude: validateNumberField(args, 'latitude', { min: -90, max: 90 }),
        longitude: validateNumberField(args, 'longitude', { min: -180, max: 180 }),
        conditionNotes: validateStringField(args, 'conditionNotes', { maxLength: 1000 }),
      })),
      execute: this.dataTools
        ? async (ownerId, args) =>
            this.dataTools!.updateOrchard(ownerId, args as Parameters<AiDataToolsService['updateOrchard']>[1])
        : undefined,
    });

    this.registerTool({
      name: 'create_block',
      ownerModule: 'YOSEF',
      integrationStatus: this.dataTools ? 'INTEGRATED' : 'WAITING_INTEGRATION',
      safetyLevel: 'WRITE_DATA',
      sourceLabel: 'Simpan Data Blok',
      declaration: {
        name: 'create_block',
        description:
          'Membuat dan menyimpan blok tanaman baru di dalam kebun milik pengelola (wajib menggunakan orchardId UUID nyata).',
        parameters: {
          type: Type.OBJECT,
          properties: {
            orchardId: { type: Type.STRING, description: 'UUID kebun induk milik pengelola.' },
            name: { type: Type.STRING, description: 'Nama blok (1-150 karakter).' },
            areaHa: { type: Type.NUMBER, description: 'Luas blok dalam hektare (> 0).' },
            cropType: {
              type: Type.STRING,
              description: 'Jenis tanaman: CITRUS, MANGO, BANANA, GUAVA, CRYSTAL_GUAVA (legacy), atau OTHER.',
            },
            variety: { type: Type.STRING, description: 'Opsional varietas tanaman.' },
            growthStage: { type: Type.STRING, description: 'VEGETATIVE, FLOWERING, FRUIT_DEVELOPMENT, HARVEST, POST_HARVEST, DORMANT, atau UNKNOWN.' },
            activeStatus: { type: Type.STRING, description: 'Status blok ACTIVE atau INACTIVE.' },
            soilCondition: { type: Type.STRING, description: 'Opsional kondisi tanah dan drainase.' },
            plantCount: { type: Type.INTEGER, description: 'Opsional jumlah pohon (>= 0).' },
            plantAgeMonths: { type: Type.INTEGER, description: 'Opsional usia tanaman dalam bulan (>= 0).' },
            plantedAt: { type: Type.STRING, description: 'Opsional tanggal tanam (YYYY-MM-DD / ISO).' },
            latitude: { type: Type.NUMBER, description: 'Opsional latitude (-90..90).' },
            longitude: { type: Type.NUMBER, description: 'Opsional longitude (-180..180).' },
            conditionNotes: { type: Type.STRING, description: 'Opsional catatan kondisi blok.' },
          },
          required: ['orchardId', 'name', 'areaHa'],
        },
      },
      validate: wrapValidation((args) => {
        const plantedAt = validateStringField(args, 'plantedAt', { maxLength: 40 });
        if (plantedAt && Number.isNaN(Date.parse(plantedAt))) {
          throw new Error('Parameter "plantedAt" harus berupa tanggal valid (mis. 2024-06-15).');
        }
        return {
          orchardId: validateUuidField(args, 'orchardId', true),
          name: validateStringField(args, 'name', { required: true, minLength: 1, maxLength: 150 }),
          areaHa: validateNumberField(args, 'areaHa', { required: true, positive: true }),
          cropType: validateEnumField(args, 'cropType', cropTypes),
          variety: validateStringField(args, 'variety', { maxLength: 100 }),
          growthStage: validateEnumField(args, 'growthStage', blockGrowthStages),
          activeStatus: validateEnumField(args, 'activeStatus', blockActiveStatuses),
          soilCondition: validateStringField(args, 'soilCondition', { maxLength: 300 }),
          plantCount: validateIntegerRange(args, 'plantCount', 0, 1_000_000),
          plantAgeMonths: validateIntegerRange(args, 'plantAgeMonths', 0, 1200),
          plantedAt,
          latitude: validateNumberField(args, 'latitude', { min: -90, max: 90 }),
          longitude: validateNumberField(args, 'longitude', { min: -180, max: 180 }),
          conditionNotes: validateStringField(args, 'conditionNotes', { maxLength: 1000 }),
        };
      }),
      execute: this.dataTools
        ? async (ownerId, args) =>
            this.dataTools!.createBlock(ownerId, args as Parameters<AiDataToolsService['createBlock']>[1])
        : undefined,
    });

    this.registerTool({
      name: 'update_block_data',
      ownerModule: 'YOSEF',
      integrationStatus: this.dataTools ? 'INTEGRATED' : 'WAITING_INTEGRATION',
      safetyLevel: 'WRITE_DATA',
      sourceLabel: 'Perbarui Data Blok',
      declaration: {
        name: 'update_block_data',
        description:
          'Memperbarui informasi blok tanaman milik pengelola (mis. luas ha, nama, jumlah pohon, usia, catatan kondisi).',
        parameters: {
          type: Type.OBJECT,
          properties: {
            blockId: { type: Type.STRING, description: 'UUID blok milik pengelola.' },
            orchardId: { type: Type.STRING, description: 'Opsional UUID kebun induk tujuan.' },
            name: { type: Type.STRING, description: 'Opsional nama baru blok.' },
            areaHa: { type: Type.NUMBER, description: 'Opsional luas baru blok dalam hektare (> 0).' },
            cropType: { type: Type.STRING, description: 'Opsional jenis tanaman.' },
            variety: { type: Type.STRING, description: 'Opsional varietas tanaman.' },
            growthStage: { type: Type.STRING, description: 'VEGETATIVE, FLOWERING, FRUIT_DEVELOPMENT, HARVEST, POST_HARVEST, DORMANT, atau UNKNOWN.' },
            activeStatus: { type: Type.STRING, description: 'Status blok ACTIVE atau INACTIVE.' },
            soilCondition: { type: Type.STRING, description: 'Opsional kondisi tanah dan drainase.' },
            plantCount: { type: Type.INTEGER, description: 'Opsional jumlah pohon (>= 0).' },
            plantAgeMonths: { type: Type.INTEGER, description: 'Opsional usia tanaman dalam bulan (>= 0).' },
            plantedAt: { type: Type.STRING, description: 'Opsional tanggal tanam valid.' },
            latitude: { type: Type.NUMBER, description: 'Opsional latitude (-90..90).' },
            longitude: { type: Type.NUMBER, description: 'Opsional longitude (-180..180).' },
            conditionNotes: { type: Type.STRING, description: 'Opsional catatan kondisi blok.' },
          },
          required: ['blockId'],
        },
      },
      validate: wrapValidation((args) => {
        const plantedAt = validateStringField(args, 'plantedAt', { maxLength: 40 });
        if (plantedAt && Number.isNaN(Date.parse(plantedAt))) {
          throw new Error('Parameter "plantedAt" harus berupa tanggal valid.');
        }
        return {
          blockId: validateUuidField(args, 'blockId', true),
          orchardId: validateUuidField(args, 'orchardId'),
          name: validateStringField(args, 'name', { minLength: 1, maxLength: 150 }),
          areaHa: validateNumberField(args, 'areaHa', { positive: true }),
          cropType: validateEnumField(args, 'cropType', cropTypes),
          variety: validateStringField(args, 'variety', { maxLength: 100 }),
          growthStage: validateEnumField(args, 'growthStage', blockGrowthStages),
          activeStatus: validateEnumField(args, 'activeStatus', blockActiveStatuses),
          soilCondition: validateStringField(args, 'soilCondition', { maxLength: 300 }),
          plantCount: validateIntegerRange(args, 'plantCount', 0, 1_000_000),
          plantAgeMonths: validateIntegerRange(args, 'plantAgeMonths', 0, 1200),
          plantedAt,
          latitude: validateNumberField(args, 'latitude', { min: -90, max: 90 }),
          longitude: validateNumberField(args, 'longitude', { min: -180, max: 180 }),
          conditionNotes: validateStringField(args, 'conditionNotes', { maxLength: 1000 }),
        };
      }),
      execute: this.dataTools
        ? async (ownerId, args) =>
            this.dataTools!.updateBlock(ownerId, args as Parameters<AiDataToolsService['updateBlock']>[1])
        : undefined,
    });

    this.registerTool({
      name: 'create_inventory_item',
      ownerModule: 'YOSEF',
      integrationStatus: this.dataTools ? 'INTEGRATED' : 'WAITING_INTEGRATION',
      safetyLevel: 'WRITE_DATA',
      sourceLabel: 'Simpan Item Inventaris',
      declaration: {
        name: 'create_inventory_item',
        description:
          'Mendaftarkan item pupuk, pestisida, atau bahan perawatan baru ke inventaris Firestore (beserta mutasi stok awal IN secara atomik jika initialStock > 0). Menolak duplikasi nama produk.',
        parameters: {
          type: Type.OBJECT,
          properties: {
            productName: { type: Type.STRING, description: 'Nama produk (2-150 karakter).' },
            category: {
              type: Type.STRING,
              description: 'Kategori: FERTILIZER, PESTICIDE, atau PLANT_CARE.',
            },
            unit: { type: Type.STRING, description: 'Satuan stok (mis. kg, liter, gram, ml, botol).' },
            initialStock: { type: Type.NUMBER, description: 'Opsional stok awal (>= 0, default 0).' },
            minimumStock: { type: Type.NUMBER, description: 'Opsional batas stok minimum (>= 0, default 0).' },
            activeIngredient: { type: Type.STRING, description: 'Opsional bahan aktif.' },
            notes: { type: Type.STRING, description: 'Opsional catatan penyimpanan.' },
          },
          required: ['productName', 'category', 'unit'],
        },
      },
      validate: wrapValidation((args) => ({
        productName: validateStringField(args, 'productName', {
          required: true,
          minLength: 2,
          maxLength: 150,
        }),
        category: validateEnumField(args, 'category', invCategories, true),
        unit: validateStringField(args, 'unit', { required: true, minLength: 1, maxLength: 40 }),
        initialStock: validateNumberField(args, 'initialStock', { min: 0 }),
        minimumStock: validateNumberField(args, 'minimumStock', { min: 0 }),
        activeIngredient: validateStringField(args, 'activeIngredient', { maxLength: 200 }),
        notes: validateStringField(args, 'notes', { maxLength: 1000 }),
      })),
      execute: this.dataTools
        ? async (ownerId, args) =>
            this.dataTools!.createInventoryItem(
              ownerId,
              args as Parameters<AiDataToolsService['createInventoryItem']>[1],
            )
        : undefined,
    });

    this.registerTool({
      name: 'update_inventory_item',
      ownerModule: 'YOSEF',
      integrationStatus: this.dataTools ? 'INTEGRATED' : 'WAITING_INTEGRATION',
      safetyLevel: 'WRITE_DATA',
      sourceLabel: 'Perbarui Metadata Inventaris',
      declaration: {
        name: 'update_inventory_item',
        description:
          'Memperbarui METADATA item inventaris (nama, kategori, bahan aktif, satuan, stok minimum, catatan). TIDAK mengubah jumlah stok saat ini.',
        parameters: {
          type: Type.OBJECT,
          properties: {
            itemId: { type: Type.STRING, description: 'UUID item inventaris.' },
            productName: { type: Type.STRING, description: 'Opsional nama baru produk.' },
            category: { type: Type.STRING, description: 'Opsional kategori baru.' },
            activeIngredient: { type: Type.STRING, description: 'Opsional bahan aktif.' },
            unit: { type: Type.STRING, description: 'Opsional satuan baru.' },
            minimumStock: { type: Type.NUMBER, description: 'Opsional batas stok minimum (>= 0).' },
            notes: { type: Type.STRING, description: 'Opsional catatan.' },
          },
          required: ['itemId'],
        },
      },
      validate: wrapValidation((args) => ({
        itemId: validateUuidField(args, 'itemId', true),
        productName: validateStringField(args, 'productName', { minLength: 2, maxLength: 150 }),
        category: validateEnumField(args, 'category', invCategories),
        activeIngredient: validateStringField(args, 'activeIngredient', { maxLength: 200 }),
        unit: validateStringField(args, 'unit', { minLength: 1, maxLength: 40 }),
        minimumStock: validateNumberField(args, 'minimumStock', { min: 0 }),
        notes: validateStringField(args, 'notes', { maxLength: 1000 }),
      })),
      execute: this.dataTools
        ? async (ownerId, args) =>
            this.dataTools!.updateInventoryItem(
              ownerId,
              args as Parameters<AiDataToolsService['updateInventoryItem']>[1],
            )
        : undefined,
    });

    this.registerTool({
      name: 'adjust_inventory_stock',
      ownerModule: 'YOSEF',
      integrationStatus: this.dataTools ? 'INTEGRATED' : 'WAITING_INTEGRATION',
      safetyLevel: 'CONFIRM_REQUIRED',
      sourceLabel: 'Penyesuaian Stok Bahan',
      declaration: {
        name: 'adjust_inventory_stock',
        description:
          'Menambah stok masuk (IN) atau melakukan penyesuaian stok (ADJUSTMENT) melalui transaksi Firestore resmi & audit log. WAJIB meminta konfirmasi pengguna; server otomatis menahan eksekusi jika pengguna belum mengonfirmasi secara eksplisit.',
        parameters: {
          type: Type.OBJECT,
          properties: {
            itemId: { type: Type.STRING, description: 'UUID item inventaris yang sudah ada.' },
            movementType: {
              type: Type.STRING,
              description: 'IN (penambahan barang masuk, quantityChange > 0) atau ADJUSTMENT (+/-).',
            },
            quantityChange: {
              type: Type.NUMBER,
              description: 'Jumlah perubahan stok (bukan 0; positif untuk IN).',
            },
            referenceNote: {
              type: Type.STRING,
              description: 'Catatan alasan penambahan/koreksi stok (mis. pembelian baru / opname).',
            },
          },
          required: ['itemId', 'movementType', 'quantityChange'],
        },
      },
      validate: wrapValidation((args) => {
        const movementType = validateEnumField(
          args,
          'movementType',
          ['IN', 'ADJUSTMENT'],
          true,
        ) as 'IN' | 'ADJUSTMENT';
        const quantityChange = validateNumberField(args, 'quantityChange', { required: true })!;
        if (quantityChange === 0) {
          throw new Error('Parameter "quantityChange" tidak boleh nol.');
        }
        if (movementType === 'IN' && quantityChange <= 0) {
          throw new Error('Untuk movementType IN, "quantityChange" harus lebih besar dari 0.');
        }
        return {
          itemId: validateUuidField(args, 'itemId', true),
          movementType,
          quantityChange,
          referenceNote: validateStringField(args, 'referenceNote', { maxLength: 500 }),
        };
      }),
      execute: this.dataTools
        ? async (ownerId, args) =>
            this.dataTools!.adjustInventoryStock(
              ownerId,
              args as Parameters<AiDataToolsService['adjustInventoryStock']>[1],
              Boolean(this.getActiveTurnContext(ownerId)?.confirmPendingAction),
            )
        : undefined,
    });

    this.registerTool({
      name: 'create_dose_rule',
      ownerModule: 'YOSEF',
      integrationStatus: this.dataTools ? 'INTEGRATED' : 'WAITING_INTEGRATION',
      safetyLevel: 'WRITE_DATA',
      sourceLabel: 'Simpan Aturan Dosis',
      declaration: {
        name: 'create_dose_rule',
        description:
          'Menyimpan aturan dosis baru milik pengelola dengan status PENDING_REVIEW (AI dilarang menetapkan VERIFIED secara otomatis).',
        parameters: {
          type: Type.OBJECT,
          properties: {
            targetCrop: { type: Type.STRING, description: 'CITRUS, MANGO, BANANA, GUAVA, CRYSTAL_GUAVA (legacy), atau OTHER.' },
            targetPestOrDisease: { type: Type.STRING, description: 'Sasaran hama/penyakit/kebutuhan hara.' },
            productName: { type: Type.STRING, description: 'Nama produk.' },
            activeIngredient: { type: Type.STRING, description: 'Opsional bahan aktif.' },
            doseAmount: { type: Type.NUMBER, description: 'Jumlah dosis (> 0).' },
            doseUnit: { type: Type.STRING, description: 'Satuan dosis (mis. ml/liter air, g/pohon).' },
            applicationMethod: { type: Type.STRING, description: 'Cara aplikasi.' },
            sourceReference: { type: Type.STRING, description: 'Sumber resmi (mis. label kemasan produk).' },
            safetyNotes: { type: Type.STRING, description: 'Opsional catatan keselamatan.' },
          },
          required: [
            'targetCrop',
            'targetPestOrDisease',
            'productName',
            'doseAmount',
            'doseUnit',
            'applicationMethod',
            'sourceReference',
          ],
        },
      },
      validate: wrapValidation((args) => ({
        targetCrop: validateEnumField(args, 'targetCrop', cropTypes, true),
        targetPestOrDisease: validateStringField(args, 'targetPestOrDisease', {
          required: true,
          minLength: 2,
          maxLength: 200,
        }),
        productName: validateStringField(args, 'productName', {
          required: true,
          minLength: 2,
          maxLength: 150,
        }),
        activeIngredient: validateStringField(args, 'activeIngredient', { maxLength: 150 }),
        doseAmount: validateNumberField(args, 'doseAmount', { required: true, positive: true }),
        doseUnit: validateStringField(args, 'doseUnit', {
          required: true,
          minLength: 1,
          maxLength: 60,
        }),
        applicationMethod: validateStringField(args, 'applicationMethod', {
          required: true,
          minLength: 3,
          maxLength: 500,
        }),
        sourceReference: validateStringField(args, 'sourceReference', {
          required: true,
          minLength: 3,
          maxLength: 300,
        }),
        safetyNotes: validateStringField(args, 'safetyNotes', { maxLength: 1000 }),
      })),
      execute: this.dataTools
        ? async (ownerId, args) =>
            this.dataTools!.createDoseRule(
              ownerId,
              args as Parameters<AiDataToolsService['createDoseRule']>[1],
            )
        : undefined,
    });
  }
}

/**
 * Kontrak Integrasi Modul Eksternal untuk TaniPilot AI Agent Core.
 *
 * File ini HANYA mendefinisikan interface, tipe data input/output, dan DI token
 * agar modul milik Arya dan Yosef dapat diintegrasikan tanpa mengubah inti
 * AgentOrchestratorService.
 *
 * PENTING:
 * - Tidak ada implementasi duplikat atau data palsu di sini.
 * - Tool yang belum memiliki implementasi nyata ditandai WAITING_INTEGRATION.
 */

export const PLANT_IMAGE_ANALYSIS_PORT = Symbol('PLANT_IMAGE_ANALYSIS_PORT');
export const AGRICULTURAL_KNOWLEDGE_PORT = Symbol('AGRICULTURAL_KNOWLEDGE_PORT');
export const AGRICULTURAL_IMAGE_SEARCH_PORT = Symbol('AGRICULTURAL_IMAGE_SEARCH_PORT');
export const YOSEF_TOOLS_PORT = Symbol('YOSEF_TOOLS_PORT');

export type ToolOwnerModule = 'YOSEF' | 'ARYA' | 'LEGACY_BRIDGE';

export type ToolIntegrationStatus =
  | 'INTEGRATED'
  | 'INTEGRATED_BRIDGE'
  | 'WAITING_INTEGRATION';

export type ToolSafetyLevel =
  | 'READ_ONLY'
  | 'DRAFT_ONLY'
  | 'ADVISORY'
  | 'WRITE_DATA'
  | 'CONFIRM_REQUIRED';

/* -------------------------------------------------------------------------- */
/*                               KONTRAK ARYA                                 */
/* -------------------------------------------------------------------------- */

export interface AnalyzePlantImageToolInput {
  ownerId: string;
  /** ID deteksi atau referensi foto yang sudah diunggah ke Supabase Storage */
  detectionId?: string;
  /** Path object privat di Supabase Storage */
  storagePath?: string;
  /** ID blok kebun terkait (opsional) */
  blockId?: string;
  /** Catatan tambahan dari pengelola kebun */
  notes?: string;
}

export interface AnalyzePlantImageToolOutput {
  detectionId?: string;
  suspectedIssue: string;
  visualSymptoms: string[];
  possibleCauses: string[];
  followUpAdvice: string;
  limitations: string;
  imageQualityNote?: string;
  sourceLabel: string;
  analyzedAt: string;
}

/**
 * Kontrak integrasi modul analisis foto tanaman milik Arya.
 */
export interface PlantImageAnalysisPort {
  analyzePlantImage(input: AnalyzePlantImageToolInput): Promise<AnalyzePlantImageToolOutput>;
}

export interface RetrieveAgriculturalKnowledgeInput {
  ownerId: string;
  /** Pertanyaan atau kata kunci gejala/hama/penyakit/perawatan */
  query: string;
  /** Filter komoditas (CITRUS, MANGO, BANANA, GUAVA; CRYSTAL_GUAVA tetap diterima sebagai alias lama). */
  cropType?: string;
  /** Jumlah maksimal dokumen referensi (1-10) */
  topK?: number;
}

export type KnowledgeTopicGroup =
  | 'GENERAL_PLANTATION'
  | 'CROP_SPECIFIC_CULTIVATION'
  | 'PEST_AND_DISEASE'
  | 'FERTILIZATION_AND_NUTRITION'
  | 'PESTICIDE_APPLICATION_SAFETY';

export interface KnowledgeChunkItem {
  id: string;
  title: string;
  sourceName: string;
  sourceUrl?: string;
  excerpt: string;
  category?: string;
  topicGroup?: KnowledgeTopicGroup;
  cropTypes?: string[];
  relevanceScore?: number;
  verified?: boolean;
}

export interface RetrieveAgriculturalKnowledgeOutput {
  query: string;
  count: number;
  items: KnowledgeChunkItem[];
  disclaimer: string;
}

/**
 * Kontrak integrasi modul Agricultural Knowledge Base / RAG milik Arya.
 */
export interface AgriculturalKnowledgePort {
  retrieveKnowledge(
    input: RetrieveAgriculturalKnowledgeInput,
  ): Promise<RetrieveAgriculturalKnowledgeOutput>;
}

/* -------------------------------------------------------------------------- */
/*                       KONTRAK IMAGE REFERENCE SEARCH                       */
/* -------------------------------------------------------------------------- */

export type ImageReferenceMediaType =
  | 'FIELD_PHOTO'
  | 'SCIENTIFIC_ILLUSTRATION'
  | 'DIAGRAM'
  | 'EDUCATIONAL_IMAGE';

export type ImageReferenceCategory =
  | 'DISEASE_SYMPTOM_REFERENCE'
  | 'GENERAL_CROP_REFERENCE';

export type ImageReferenceSourceTier =
  | 'INSTITUTIONAL'
  | 'SCIENTIFIC_OPEN'
  | 'CITIZEN_SCIENCE_VERIFIED';

export interface SearchAgriculturalImagesInput {
  ownerId: string;
  query: string;
  cropType?: string;
  pestOrDisease?: string;
  symptoms?: string;
  comparisonMode?: boolean;
  limit?: number;
}

export interface AgriculturalImageResultItem {
  id: string;
  title: string;
  imageUrl: string;
  thumbnailUrl?: string;
  pageUrl: string;
  sourceName: string;
  sourceDomain: string;
  sourceTier: ImageReferenceSourceTier;
  mediaType: ImageReferenceMediaType;
  referenceType?: ImageReferenceCategory;
  pestOrDisease: string;
  cropName: string;
  description: string;
  comparisonRole?: 'HEALTHY' | 'DISEASED' | 'DAMAGE' | 'PEST' | 'GENERAL';
  license?: string;
  attribution?: string;
  mimeType: string;
  verified: boolean;
}

export interface SearchAgriculturalImagesOutput {
  query: string;
  count: number;
  comparisonMode: boolean;
  items: AgriculturalImageResultItem[];
  disclaimer: string;
}

export interface AgriculturalImageSearchPort {
  searchImages(input: SearchAgriculturalImagesInput): Promise<SearchAgriculturalImagesOutput>;
}

/* -------------------------------------------------------------------------- */
/*                               KONTRAK YOSEF                                */
/* -------------------------------------------------------------------------- */

export interface GetOrchardDataInput {
  ownerId: string;
  orchardId?: string;
}

export interface GetBlockDataInput {
  ownerId: string;
  blockId?: string;
  orchardId?: string;
}

export interface GetInventoryDataInput {
  ownerId: string;
  category?: 'FERTILIZER' | 'PESTICIDE' | 'PLANT_CARE';
  lowStockOnly?: boolean;
}

export interface GetWeatherDataInput {
  ownerId: string;
  orchardId?: string;
  blockId?: string;
  latitude?: number;
  longitude?: number;
  adm4Code?: string;
  locationLabel?: string;
  locationSource?: 'device_gps' | 'profile_location' | 'manual';
  provider?: 'open-meteo' | 'bmkg' | 'auto';
  compareProviders?: boolean;
}

export interface GetDoseRulesInput {
  ownerId: string;
  targetCrop?: 'CITRUS' | 'MANGO' | 'BANANA' | 'GUAVA' | 'CRYSTAL_GUAVA' | 'OTHER';
  search?: string;
}

export interface GetWorkScheduleInput {
  ownerId: string;
  blockId?: string;
  status?: 'DRAFT' | 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED' | 'COMPLETED' | 'CANCELLED';
  limit?: number;
}

export interface CreateDraftWorkPlanInput {
  ownerId: string;
  blockId: string;
  title: string;
  workType: 'FERTILIZATION' | 'SPRAYING' | 'INSPECTION' | 'PRUNING' | 'OTHER_CARE';
  scheduledAt: string;
  inventoryItemId?: string;
  doseRuleId?: string;
  plannedQuantity?: number;
  plannedUnit?: string;
  recommendationReason: string;
  limitations?: string;
}

export interface UpdateDraftWorkPlanInput {
  ownerId: string;
  scheduleId: string;
  title?: string;
  scheduledAt?: string;
  plannedQuantity?: number;
  revisionReason?: string;
}

export interface SubmitForApprovalInput {
  ownerId: string;
  scheduleId: string;
}

export interface GetApprovalStatusInput {
  ownerId: string;
  workScheduleId?: string;
  blockId?: string;
  limit?: number;
}

export interface ApprovalStatusItem {
  workScheduleId: string;
  title: string;
  scheduleStatus: 'DRAFT' | 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED' | 'COMPLETED' | 'CANCELLED';
  latestDecision?: 'APPROVED' | 'MODIFIED' | 'REJECTED' | null;
  decisionNotes?: string | null;
  decidedAt?: string | null;
  blockName?: string;
  scheduledAt?: string;
}

export interface GetApprovalStatusOutput {
  count: number;
  items: ApprovalStatusItem[];
  note: string;
}

/**
 * Kontrak integrasi modul backend tools, cuaca, dan approval milik Yosef.
 * Semua method bersifat opsional agar Yosef dapat mengintegrasikan bertahap.
 */
export interface YosefToolsPort {
  getOrchardData?(input: GetOrchardDataInput): Promise<unknown>;
  getBlockData?(input: GetBlockDataInput): Promise<unknown>;
  getInventoryData?(input: GetInventoryDataInput): Promise<unknown>;
  getWeatherData?(input: GetWeatherDataInput): Promise<unknown>;
  getDoseRules?(input: GetDoseRulesInput): Promise<unknown>;
  getWorkSchedule?(input: GetWorkScheduleInput): Promise<unknown>;
  createDraftWorkPlan?(input: CreateDraftWorkPlanInput): Promise<unknown>;
  updateDraftWorkPlan?(input: UpdateDraftWorkPlanInput): Promise<unknown>;
  submitForApproval?(input: SubmitForApprovalInput): Promise<unknown>;
  getApprovalStatus?(input: GetApprovalStatusInput): Promise<GetApprovalStatusOutput>;
}

/* -------------------------------------------------------------------------- */
/*                      MATRIKS INTEGRASI TOOL TARGET                         */
/* -------------------------------------------------------------------------- */

export interface TargetToolContractSpec {
  toolName: string;
  ownerModule: ToolOwnerModule;
  safetyLevel: ToolSafetyLevel;
  sourceLabel: string;
  description: string;
  requiredParams: string[];
  optionalParams: string[];
  notes: string;
}

export const TARGET_TOOL_CONTRACT_SPECS: readonly TargetToolContractSpec[] = [
  {
    toolName: 'get_orchard_data',
    ownerModule: 'YOSEF',
    safetyLevel: 'READ_ONLY',
    sourceLabel: 'Data Kebun',
    description: 'Mengambil daftar atau detail kebun milik pengelola.',
    requiredParams: [],
    optionalParams: ['orchardId'],
    notes: 'Sementara dijembatani oleh FunctionCallingService existing hingga Yosef menyediakan YOSEF_TOOLS_PORT.',
  },
  {
    toolName: 'get_block_data',
    ownerModule: 'YOSEF',
    safetyLevel: 'READ_ONLY',
    sourceLabel: 'Data Blok Tanaman',
    description: 'Mengambil detail blok tanaman (luas, komoditas, populasi, usia, catatan kondisi).',
    requiredParams: [],
    optionalParams: ['blockId', 'orchardId'],
    notes: 'Sementara dijembatani ke handler get_block_details pada FunctionCallingService existing.',
  },
  {
    toolName: 'get_inventory_data',
    ownerModule: 'YOSEF',
    safetyLevel: 'READ_ONLY',
    sourceLabel: 'Data Stok Bahan',
    description: 'Mengambil status stok pupuk, pestisida, dan bahan perawatan tanaman.',
    requiredParams: [],
    optionalParams: ['category', 'lowStockOnly'],
    notes: 'Sementara dijembatani ke handler get_inventory_status pada FunctionCallingService existing.',
  },
  {
    toolName: 'get_weather_data',
    ownerModule: 'YOSEF',
    safetyLevel: 'READ_ONLY',
    sourceLabel: 'Prakiraan Cuaca',
    description: 'Mengambil prakiraan cuaca berdasarkan koordinat kebun/blok.',
    requiredParams: [],
    optionalParams: ['orchardId', 'blockId'],
    notes: 'Sementara dijembatani ke handler get_weather_forecast (Open-Meteo existing).',
  },
  {
    toolName: 'get_dose_rules',
    ownerModule: 'YOSEF',
    safetyLevel: 'READ_ONLY',
    sourceLabel: 'Aturan Dosis Terverifikasi',
    description: 'Mengambil aturan dosis berstatus VERIFIED dan non-simulasi.',
    requiredParams: [],
    optionalParams: ['targetCrop', 'search'],
    notes: 'Sementara dijembatani ke handler get_verified_dose_rules pada FunctionCallingService existing.',
  },
  {
    toolName: 'get_work_schedule',
    ownerModule: 'YOSEF',
    safetyLevel: 'READ_ONLY',
    sourceLabel: 'Jadwal Pekerjaan',
    description: 'Mengambil daftar jadwal atau draft pekerjaan milik pengelola.',
    requiredParams: [],
    optionalParams: ['blockId', 'status', 'limit'],
    notes: 'Sementara dijembatani ke handler get_work_schedule existing.',
  },
  {
    toolName: 'create_draft_work_plan',
    ownerModule: 'YOSEF',
    safetyLevel: 'DRAFT_ONLY',
    sourceLabel: 'Draft Rencana Kerja',
    description: 'Membuat usulan rencana kerja berstatus DRAFT saja (tidak mengaktifkan jadwal atau mengurangi stok).',
    requiredParams: ['blockId', 'title', 'workType', 'scheduledAt', 'recommendationReason'],
    optionalParams: ['inventoryItemId', 'doseRuleId', 'plannedQuantity', 'plannedUnit', 'limitations'],
    notes: 'Human-in-the-loop wajib: status selalu DRAFT hingga disetujui manusia.',
  },
  {
    toolName: 'update_draft_work_plan',
    ownerModule: 'YOSEF',
    safetyLevel: 'DRAFT_ONLY',
    sourceLabel: 'Revisi Draft Rencana Kerja',
    description:
      'Memperbarui draft rencana kerja yang sudah ada (hanya status DRAFT atau PENDING_APPROVAL) dan mengembalikan statusnya ke DRAFT untuk ditinjau ulang manusia.',
    requiredParams: ['scheduleId'],
    optionalParams: ['title', 'scheduledAt', 'plannedQuantity', 'revisionReason'],
    notes:
      'Terintegrasi dengan ApprovalWorkflowRepository.editPlan milik Yosef. Menolak status APPROVED, REJECTED, COMPLETED, atau CANCELLED.',
  },
  {
    toolName: 'submit_for_approval',
    ownerModule: 'YOSEF',
    safetyLevel: 'DRAFT_ONLY',
    sourceLabel: 'Pengajuan Persetujuan Draft',
    description:
      'Mengajukan rencana berstatus DRAFT ke PENDING_APPROVAL untuk ditinjau manusia. Idempoten dan tidak pernah menyetujui draft.',
    requiredParams: ['scheduleId'],
    optionalParams: [],
    notes:
      'Terintegrasi dengan ApprovalWorkflowRepository.submitForApproval milik Yosef dengan actorType AI_AGENT dan audit log.',
  },
  {
    toolName: 'get_approval_status',
    ownerModule: 'YOSEF',
    safetyLevel: 'READ_ONLY',
    sourceLabel: 'Status Persetujuan',
    description: 'Memeriksa status persetujuan pengelola kebun terhadap draft rencana kerja.',
    requiredParams: [],
    optionalParams: ['workScheduleId', 'blockId', 'limit'],
    notes: 'Terintegrasi read-only melalui ApprovalsService.getApprovalStatusForAi (YOSEF_TOOLS_PORT). AI tetap dilarang menyetujui/menolak.',
  },
  {
    toolName: 'analyze_plant_image',
    ownerModule: 'ARYA',
    safetyLevel: 'ADVISORY',
    sourceLabel: 'Analisis Foto Tanaman',
    description: 'Menganalisis foto daun/buah milik pengguna untuk indikasi visual awal beserta keterbatasannya.',
    requiredParams: [],
    optionalParams: ['detectionId', 'storagePath', 'blockId', 'notes'],
    notes: 'Terintegrasi melalui adapter PLANT_IMAGE_ANALYSIS_PORT ke ImageAnalysisService yang sudah ada dengan validasi kepemilikan ownerId.',
  },
  {
    toolName: 'retrieve_agricultural_knowledge',
    ownerModule: 'ARYA',
    safetyLevel: 'READ_ONLY',
    sourceLabel: 'Basis Pengetahuan Pertanian',
    description: 'Mengambil referensi agronomi terpercaya (RAG) untuk mendukung rekomendasi.',
    requiredParams: ['query'],
    optionalParams: ['cropType', 'topK'],
    notes: 'Terintegrasi melalui AgriculturalKnowledgeService (AGRICULTURAL_KNOWLEDGE_PORT) dengan korpus terkurasi CITRUS dan panduan keselamatan semprot lintas komoditas FAO; dapat diganti modul RAG eksternal Arya tanpa mengubah orchestrator.',
  },
  {
    toolName: 'search_plantation_images',
    ownerModule: 'ARYA',
    safetyLevel: 'READ_ONLY',
    sourceLabel: 'Gambar Referensi Perkebunan',
    description:
      'Mencari gambar referensi tanaman perkebunan multi-komoditas, hama, penyakit, gejala kerusakan, atau perbandingan sehat vs sakit dari sumber ilmiah/terbuka tepercaya. Berbeda dengan analyze_plant_image (yang menganalisis foto unggahan pengguna).',
    requiredParams: ['query'],
    optionalParams: ['cropType', 'pestOrDisease', 'symptoms', 'comparisonMode', 'limit'],
    notes:
      'Terintegrasi melalui AgriculturalImageSearchService dengan alias kompatibilitas search_agricultural_images.',
  },
  {
    toolName: 'create_orchard',
    ownerModule: 'YOSEF',
    safetyLevel: 'WRITE_DATA',
    sourceLabel: 'Simpan Data Kebun',
    description: 'Membuat kebun baru di Firestore melalui OrchardsService/FarmRepository.',
    requiredParams: ['name', 'location'],
    optionalParams: ['primaryCrop', 'totalAreaHa', 'latitude', 'longitude', 'conditionNotes'],
    notes: 'Terintegrasi melalui AiDataToolsService dengan isolasi ownerId server-side dan pencegahan duplikasi.',
  },
  {
    toolName: 'update_orchard_data',
    ownerModule: 'YOSEF',
    safetyLevel: 'WRITE_DATA',
    sourceLabel: 'Perbarui Data Kebun',
    description: 'Memperbarui metadata kebun milik pengelola yang sedang login.',
    requiredParams: ['orchardId'],
    optionalParams: ['name', 'location', 'primaryCrop', 'totalAreaHa', 'latitude', 'longitude', 'conditionNotes'],
    notes: 'Terintegrasi melalui AiDataToolsService dengan validasi kepemilikan transaksi Firestore.',
  },
  {
    toolName: 'create_block',
    ownerModule: 'YOSEF',
    safetyLevel: 'WRITE_DATA',
    sourceLabel: 'Simpan Data Blok',
    description: 'Membuat blok tanaman baru yang terhubung ke orchardId milik pengelola.',
    requiredParams: ['orchardId', 'name', 'areaHa'],
    optionalParams: ['cropType', 'plantCount', 'plantAgeMonths', 'plantedAt', 'latitude', 'longitude', 'conditionNotes'],
    notes: 'Terintegrasi melalui AiDataToolsService/BlocksService dengan transaksi verifikasi kebun induk.',
  },
  {
    toolName: 'update_block_data',
    ownerModule: 'YOSEF',
    safetyLevel: 'WRITE_DATA',
    sourceLabel: 'Perbarui Data Blok',
    description: 'Memperbarui informasi blok tanaman milik pengelola.',
    requiredParams: ['blockId'],
    optionalParams: ['orchardId', 'name', 'areaHa', 'cropType', 'plantCount', 'plantAgeMonths', 'plantedAt', 'latitude', 'longitude', 'conditionNotes'],
    notes: 'Terintegrasi melalui AiDataToolsService/BlocksService dengan validasi kepemilikan.',
  },
  {
    toolName: 'create_inventory_item',
    ownerModule: 'YOSEF',
    safetyLevel: 'WRITE_DATA',
    sourceLabel: 'Simpan Item Inventaris',
    description: 'Mendaftarkan item pupuk/pestisida/perawatan baru beserta stok awal IN secara atomik.',
    requiredParams: ['productName', 'category', 'unit'],
    optionalParams: ['initialStock', 'minimumStock', 'activeIngredient', 'notes'],
    notes: 'Terintegrasi melalui AiDataToolsService/InventoryService/InventoryRepository batch commit.',
  },
  {
    toolName: 'update_inventory_item',
    ownerModule: 'YOSEF',
    safetyLevel: 'WRITE_DATA',
    sourceLabel: 'Perbarui Metadata Inventaris',
    description: 'Memperbarui metadata item inventaris tanpa mengubah jumlah stok.',
    requiredParams: ['itemId'],
    optionalParams: ['productName', 'category', 'activeIngredient', 'unit', 'minimumStock', 'notes'],
    notes: 'Jumlah stok hanya boleh berubah melalui adjust_inventory_stock (terkonfirmasi) atau realisasi resmi.',
  },
  {
    toolName: 'adjust_inventory_stock',
    ownerModule: 'YOSEF',
    safetyLevel: 'CONFIRM_REQUIRED',
    sourceLabel: 'Penyesuaian Stok Bahan',
    description: 'Menambah stok masuk (IN) atau penyesuaian stok (ADJUSTMENT) melalui transaksi Firestore dan audit log.',
    requiredParams: ['itemId', 'movementType', 'quantityChange'],
    optionalParams: ['referenceNote'],
    notes: 'Wajib konfirmasi eksplisit pengguna (Human-in-the-Loop) sebelum eksekusi.',
  },
  {
    toolName: 'create_dose_rule',
    ownerModule: 'YOSEF',
    safetyLevel: 'WRITE_DATA',
    sourceLabel: 'Simpan Aturan Dosis',
    description: 'Menyimpan aturan dosis baru milik pengelola dengan status PENDING_REVIEW.',
    requiredParams: ['targetCrop', 'targetPestOrDisease', 'productName', 'doseAmount', 'doseUnit', 'applicationMethod', 'sourceReference'],
    optionalParams: ['activeIngredient', 'safetyNotes'],
    notes: 'AI tidak diizinkan menetapkan status VERIFIED secara otomatis.',
  },
] as const;

import type {
  AccountRole,
  BlockActiveStatus,
  BlockGrowthStage,
  ApprovalDecision,
  CropType,
  InventoryCategory,
  MessageRole,
  MovementType,
  VerificationStatus,
  WorkScheduleStatus,
  WorkType,
} from '../../common/domain.enums';

/** Nilai JSON bebas (setara kolom jsonb). */
export type JsonValue = unknown;

export interface UserProfile {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  role: AccountRole;
  avatarUrl: string | null;
  preferences: JsonValue;
  createdAt: Date;
  updatedAt: Date;
}

export interface Orchard {
  id: string;
  ownerId: string;
  name: string;
  location: string;
  latitude: number | null;
  longitude: number | null;
  adm4Code?: string | null;
  totalAreaHa: number | null;
  primaryCrop: CropType;
  conditionNotes: string | null;
  isSimulation: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface Block {
  id: string;
  orchardId: string;
  ownerId: string;
  name: string;
  areaHa: number;
  cropType: CropType;
  variety?: string | null;
  growthStage?: BlockGrowthStage | null;
  activeStatus?: BlockActiveStatus;
  soilCondition?: string | null;
  plantCount: number | null;
  plantAgeMonths: number | null;
  plantedAt: Date | null;
  latitude: number | null;
  longitude: number | null;
  adm4Code?: string | null;
  conditionNotes: string | null;
  isSimulation: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface InventoryItem {
  id: string;
  ownerId: string;
  productName: string;
  category: InventoryCategory;
  activeIngredient: string | null;
  currentStock: number;
  unit: string;
  minimumStock: number;
  notes: string | null;
  isSimulation: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface StockMovement {
  id: string;
  ownerId: string;
  itemId: string;
  realizationId: string | null;
  movementType: MovementType;
  quantityChange: number;
  balanceAfter: number;
  referenceNote: string | null;
  createdAt: Date;
}

export interface DoseRule {
  id: string;
  ownerId: string;
  targetCrop: CropType;
  targetPestOrDisease: string;
  productName: string;
  activeIngredient: string | null;
  doseAmount: number;
  doseUnit: string;
  applicationMethod: string;
  sourceReference: string;
  safetyNotes: string | null;
  verificationStatus: VerificationStatus;
  isSimulation: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface Detection {
  id: string;
  ownerId: string;
  blockId: string;
  storagePath: string;
  mimeType: string;
  suspectedIssue: string | null;
  visualSymptoms: string[];
  followUpAdvice: string | null;
  confidenceScore: number | null;
  confidenceNote: string | null;
  rawModelSummary: JsonValue;
  isSimulation: boolean;
  createdAt: Date;
}

export interface WorkSchedule {
  id: string;
  ownerId: string;
  blockId: string;
  inventoryItemId: string | null;
  doseRuleId: string | null;
  title: string;
  workType: WorkType;
  scheduledAt: Date;
  plannedQuantity: number | null;
  plannedUnit: string | null;
  recommendationReason: string | null;
  weatherContext: JsonValue;
  limitations: string | null;
  generatedByAi: boolean;
  status: WorkScheduleStatus;
  isSimulation: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface Approval {
  id: string;
  ownerId: string;
  workScheduleId: string;
  decision: ApprovalDecision;
  decisionNotes: string | null;
  snapshotPlan: JsonValue;
  decidedAt: Date;
}

export interface WorkRealization {
  id: string;
  ownerId: string;
  workScheduleId: string;
  idempotencyKey: string;
  actualDate: Date;
  actualQuantityUsed: number;
  quantityUnit: string | null;
  observations: string | null;
  notes: string | null;
  photoStoragePath: string | null;
  createdAt: Date;
}

export interface Report {
  id: string;
  ownerId: string;
  title: string;
  periodStart: Date | null;
  periodEnd: Date | null;
  summaryData: JsonValue;
  generatedByAi: boolean;
  createdAt: Date;
}

export interface AiConversation {
  id: string;
  ownerId: string;
  title: string;
  createdAt: Date;
  updatedAt: Date;
}

/** Sama seperti schema lama: AIMessage tidak punya ownerId; akses diturunkan dari percakapan. */
export interface AiMessage {
  id: string;
  conversationId: string;
  role: MessageRole;
  content: string;
  metadata: JsonValue;
  createdAt: Date;
}

export interface AuditLog {
  id: string;
  ownerId: string;
  actorType: string;
  action: string;
  entityType: string;
  entityId: string | null;
  details: JsonValue;
  createdAt: Date;
}

export type CareRuleType = 'IRRIGATION' | 'FERTILIZATION';
export type WeatherCondition = 'RAIN_EXPECTED' | 'NO_RAIN';
export type GrowthPhase = 'VEGETATIVE' | 'GENERATIVE';

/** Aturan pengairan/pemupukan. Tidak memuat dosis; dosis tetap di `dose_rules` terverifikasi. */
export interface CareRule {
  id: string;
  ownerId: string;
  type: CareRuleType;
  cropType: CropType;
  /** Hanya untuk IRRIGATION. */
  weatherCondition: WeatherCondition | null;
  /** Hanya untuk FERTILIZATION. */
  growthPhase: GrowthPhase | null;
  recommendation: string;
  sourceName: string;
  sourceUrl: string;
  /** true = aturan alur demo, bukan anjuran lapangan. */
  isSimulation: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export type RecommendationStatus = 'WAITING_FEEDBACK' | 'FEEDBACK_RECEIVED' | 'COMPLETED';

export interface RecommendationContent {
  summary: string;
  irrigation: string | null;
  fertilization: string | null;
  disease: string | null;
}

export interface RecommendationContext {
  /** Cuaca saat rekomendasi dibuat, mis. hasil WeatherService. */
  weather: JsonValue;
  /** Sumber data cuaca, mis. `open-meteo`. */
  weatherSource: string | null;
  weatherFetchedAt: string | null;
  symptoms: string[];
  /** ID entri knowledge base, atau URL sumber bila belum ada entrinya. */
  referenceIds: string[];
  careRuleIds: string[];
  diseasePrediction: JsonValue;
}

export interface RecommendationFeedback {
  feedbackId: string;
  type: 'CONFIRM' | 'CORRECTION';
  note: string | null;
}

export interface RecommendationSession {
  id: string;
  ownerId: string;
  orchardId: string;
  blockId: string | null;
  requestId: string;
  status: RecommendationStatus;
  context: RecommendationContext;
  initialRecommendation: RecommendationContent;
  initialAt: Date;
  feedback: RecommendationFeedback | null;
  feedbackAt: Date | null;
  finalRecommendation: RecommendationContent | null;
  finalizedAt: Date | null;
  /** Terisi bila penilaian ulang terakhir gagal; boleh dicoba lagi. */
  lastReassessFailedAt: Date | null;
  isSimulation: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export type AccountRole = 'ORCHARD_MANAGER';

export interface CursorPage<T> {
  items: T[];
  nextCursor: string | null;
  hasMore: boolean;
}

export type CropType =
  | 'CITRUS'
  | 'MANGO'
  | 'BANANA'
  | 'GUAVA'
  | 'CRYSTAL_GUAVA'
  | 'OIL_PALM'
  | 'RUBBER'
  | 'COFFEE'
  | 'COCOA'
  | 'TEA'
  | 'COCONUT'
  | 'SUGARCANE'
  | 'OTHER';

export interface DemoSessionResponse {
  isDemo: true;
  session: {
    access_token: string;
    refresh_token: string;
    expires_in: number;
    expires_at?: number;
    token_type: string;
  };
  user: {
    id: string;
    email: string;
    fullName: string;
  };
}
export type BlockGrowthStage =
  | 'VEGETATIVE'
  | 'FLOWERING'
  | 'FRUIT_DEVELOPMENT'
  | 'HARVEST'
  | 'POST_HARVEST'
  | 'DORMANT'
  | 'UNKNOWN';
export type BlockActiveStatus = 'ACTIVE' | 'INACTIVE';
export type InventoryCategory = 'FERTILIZER' | 'PESTICIDE' | 'PLANT_CARE';
export type MovementType = 'IN' | 'OUT_REALIZATION' | 'ADJUSTMENT';
export type VerificationStatus = 'VERIFIED' | 'PENDING_REVIEW' | 'SIMULATION_ONLY';

export interface ManagerUser {
  id: string;
  email: string;
  fullName: string;
}

export interface UserProfile {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  role: AccountRole;
  avatarUrl: string | null;
  preferences: Record<string, unknown> | null;
  createdAt: string;
  updatedAt: string;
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
  createdAt: string;
  updatedAt: string;
  _count?: { blocks: number };
  blocks?: Block[];
}

export interface Block {
  id: string;
  orchardId: string;
  ownerId: string;
  name: string;
  areaHa: number;
  cropType: CropType;
  commodity?: {
    code: string;
    name: string;
    scientificName: string | null;
    knowledgeStatus?: string;
    visionStatus?: string;
  };
  variety?: string | null;
  growthStage?: BlockGrowthStage | null;
  activeStatus?: BlockActiveStatus;
  soilCondition?: string | null;
  plantCount: number | null;
  plantAgeMonths: number | null;
  plantedAt: string | null;
  latitude: number | null;
  longitude: number | null;
  adm4Code?: string | null;
  conditionNotes: string | null;
  isSimulation: boolean;
  createdAt: string;
  updatedAt: string;
  orchard?: {
    id: string;
    name: string;
    location: string;
    primaryCrop: CropType;
  };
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
  createdAt: string;
  item?: {
    id: string;
    productName: string;
    unit: string;
    category: InventoryCategory;
  };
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
  isLowStock: boolean;
  createdAt: string;
  updatedAt: string;
  movements?: StockMovement[];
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
  createdAt: string;
  updatedAt: string;
}

export interface BackendHealthResponse {
  status: string;
  service: string;
  stage: string;
  timestamp: string;
  integrations: {
    database: {
      configured: boolean;
      connected: boolean;
    };
    supabase: {
      configured: boolean;
      hasServiceRole: boolean;
      storageConfigured?: boolean;
      storageBucket: string;
    };
    jwt?: {
      configured: boolean;
    };
    gemini: {
      configured: boolean;
      model: string;
    };
    weather: {
      provider: string;
      fallbackEnabled?: boolean;
      availableProviders?: string[];
    };
  };
}

export interface DashboardOverviewResponse {
  dataSource: 'postgresql' | 'database_not_connected';
  connected: boolean;
  message?: string;
  metrics: {
    orchardCount: number;
    blockCount: number;
    inventoryCount: number;
    lowStockCount: number;
    pendingApprovalCount: number;
    activeScheduleCount: number;
    lowStockItems: Array<{
      id: string;
      productName: string;
      currentStock: number;
      minimumStock: number;
      unit: string;
      category: string;
    }>;
    recentDetections: Array<{
      id: string;
      suspectedIssue: string | null;
      createdAt: string;
    }>;
    recentAuditLogs: Array<{
      id: string;
      action: string;
      actorType: string;
      createdAt: string;
    }>;
  } | null;
}

export interface CitrusSimulationPreview {
  label: string;
  disclaimer: string;
  orchard: {
    name: string;
    location: string;
    primaryCrop: string;
    totalAreaHa: number;
    isSimulation: boolean;
  };
  blocks: Array<{
    name: string;
    areaHa: number;
    plantCount: number;
    plantAgeMonths: number;
    conditionNotes: string;
    isSimulation: boolean;
  }>;
  inventoryItems: Array<{
    productName: string;
    category: string;
    currentStock: number;
    minimumStock: number;
    unit: string;
    isSimulation: boolean;
  }>;
  doseRuleSample: {
    targetCrop: string;
    targetPestOrDisease: string;
    productName: string;
    doseAmount: number;
    doseUnit: string;
    verificationStatus: string;
    label: string;
    isSimulation: boolean;
  };
  pendingApprovalDraft: {
    title: string;
    workType: string;
    status: string;
    recommendationReason: string;
    isSimulation: boolean;
  };
}

// Tahap 3 — Gemini API, AI Agent, Weather & Detections
export type WorkType = 'FERTILIZATION' | 'SPRAYING' | 'INSPECTION' | 'PRUNING' | 'OTHER_CARE';
export type WorkScheduleStatus =
  | 'DRAFT'
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'REJECTED'
  | 'COMPLETED'
  | 'CANCELLED';

export interface AiRuntimeStatus {
  apiKeyConfigured: boolean;
  model: string;
  timeoutMs: number;
  maxToolIterations: number;
  rateLimitMaxPerMinute: number;
}

export interface AiToolExecution {
  toolName: string;
  args: Record<string, unknown>;
  ok: boolean;
  status?: 'SUCCESS' | 'ERROR' | 'NOT_INTEGRATED' | 'BLOCKED' | 'CONFIRMATION_REQUIRED';
  ownerModule?: string;
  integrationStatus?: string;
  sourceLabel?: string;
  durationMs?: number;
  resultSummary?: string;
  error?: string;
}

export interface AiAgentPlanSummary {
  traceId: string;
  intent: string;
  complexity: 'SIMPLE' | 'MULTI_STEP';
  knownContext: string[];
  informationNeeds: string[];
  steps: Array<{
    id: string;
    label: string;
    reason: string;
    suggestedTools: string[];
    required: boolean;
  }>;
  requiresHumanApprovalNotice: boolean;
}

export interface AiSourceAttribution {
  toolName: string;
  label: string;
  status: 'USED' | 'UNAVAILABLE' | 'WAITING_INTEGRATION';
  ownerModule: string;
  note?: string;
}

export interface AiAnalysisMemory {
  detectionId?: string;
  suspectedIssue: string;
  visualSymptoms: string[];
  possibleCauses: string[];
  followUpAdvice?: string;
  limitations: string;
  sourceLabel: string;
  recordedAt: string;
}

export interface UserLocationContext {
  latitude: number;
  longitude: number;
  accuracyM?: number;
  label?: string;
  village?: string | null;
  district?: string | null;
  city?: string | null;
  province?: string | null;
  source: 'device_gps' | 'profile_location' | 'manual';
  capturedAt?: string;
}

export interface ReverseGeocodeResult {
  resolved: boolean;
  latitude: number;
  longitude: number;
  label: string | null;
  village: string | null;
  district: string | null;
  city: string | null;
  province: string | null;
  country: string | null;
  adm4Code: null;
  source: 'nominatim' | 'none';
  cached: boolean;
  message?: string;
}

export interface MutatedDataRecordSummary {
  entityType: 'Orchard' | 'Block' | 'InventoryItem' | 'DoseRule' | 'StockMovement';
  action: 'CREATED' | 'UPDATED' | 'STOCK_ADJUSTED';
  id: string;
  label: string;
  details?: string;
}

export interface AgriculturalImageReference {
  id: string;
  title: string;
  imageUrl: string;
  thumbnailUrl?: string;
  pageUrl: string;
  sourceName: string;
  sourceDomain: string;
  sourceTier: 'INSTITUTIONAL' | 'SCIENTIFIC_OPEN' | 'CITIZEN_SCIENCE_VERIFIED';
  mediaType: 'FIELD_PHOTO' | 'SCIENTIFIC_ILLUSTRATION' | 'DIAGRAM' | 'EDUCATIONAL_IMAGE';
  referenceType?: 'DISEASE_SYMPTOM_REFERENCE' | 'GENERAL_CROP_REFERENCE';
  pestOrDisease: string;
  cropName: string;
  description: string;
  comparisonRole?: 'HEALTHY' | 'DISEASED' | 'DAMAGE' | 'PEST' | 'GENERAL';
  license?: string;
  attribution?: string;
  mimeType: string;
  verified: boolean;
}

export interface PendingActionConfirmation {
  id: string;
  toolName: string;
  label: string;
  summary: string;
  args: Record<string, unknown>;
  createdAt: string;
}

export interface AiConversationContext {
  activeOrchardId?: string;
  activeOrchardName?: string;
  activeBlockId?: string;
  activeBlockName?: string;
  userLocation?: UserLocationContext;
  lastPhotoReference?: {
    detectionId?: string;
    storagePath?: string;
    blockId?: string;
    blockName?: string;
    orchardName?: string;
    signedImageUrl?: string | null;
    uploadedAt: string;
    notes?: string;
  };
  lastAnalysisResult?: AiAnalysisMemory;
  lastRecommendations: string[];
  activeDrafts: Array<{
    id: string;
    title: string;
    workType: string;
    status: string;
    blockId?: string;
    blockName?: string;
    scheduledAt?: string;
    createdAt: string;
  }>;
  pendingConfirmation?: PendingActionConfirmation | null;
  pendingClarifications: string[];
  userCorrections: Array<{
    targetLabel?: string;
    note: string;
    createdAt: string;
  }>;
  updatedAt: string;
}

export interface AiChatContextRef {
  orchardId?: string;
  orchardName?: string;
  blockId?: string;
  blockName?: string;
  detectionId?: string;
  storagePath?: string;
  photoNotes?: string;
  analysisSummary?: {
    suspectedIssue: string;
    visualSymptoms?: string[];
    possibleCauses?: string[];
    followUpAdvice?: string;
    limitations?: string;
  };
  userLocation?: UserLocationContext;
}

export interface AiChatCorrection {
  targetLabel?: string;
  note: string;
}

export interface AiMessage {
  id: string;
  conversationId: string;
  role: 'USER' | 'ASSISTANT' | 'TOOL' | 'SYSTEM';
  content: string;
  metadata?: {
    traceId?: string;
    model?: string;
    modelsUsed?: string[];
    iterationsUsed?: number;
    totalToolCalls?: number;
    plan?: AiAgentPlanSummary | null;
    toolExecutions?: AiToolExecution[];
    createdDrafts?: WorkSchedule[];
    updatedDrafts?: WorkSchedule[];
    submittedDrafts?: Array<{ scheduleId: string; title?: string; status: string }>;
    mutatedRecords?: MutatedDataRecordSummary[];
    referenceImages?: AgriculturalImageReference[];
    pendingConfirmation?: PendingActionConfirmation | null;
    progressSteps?: string[];
    sourcesUsed?: AiSourceAttribution[];
    dataGaps?: string[];
    clarificationQuestions?: string[];
    humanApprovalRequired?: boolean;
    activeAnalysis?: AiAnalysisMemory | null;
    contextRef?: AiChatContextRef;
    correction?: AiChatCorrection;
  } | null;
  createdAt: string;
}

export interface AiConversationSummary {
  id: string;
  ownerId: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messageCount: number;
  lastMessage: {
    id: string;
    role: string;
    content: string;
    createdAt: string;
  } | null;
}

export interface AiConversationDetail {
  id: string;
  ownerId: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  context?: AiConversationContext | null;
  messages: AiMessage[];
}

export interface AiChatResponse {
  conversationId: string;
  title: string;
  model: string;
  modelsUsed?: string[];
  iterationsUsed?: number;
  totalToolCalls?: number;
  traceId?: string;
  plan?: AiAgentPlanSummary | null;
  userMessage: AiMessage;
  assistantMessage: AiMessage;
  toolExecutions: AiToolExecution[];
  createdDrafts: WorkSchedule[];
  updatedDrafts?: WorkSchedule[];
  submittedDrafts?: Array<{ scheduleId: string; title?: string; status: string }>;
  mutatedRecords?: MutatedDataRecordSummary[];
  referenceImages?: AgriculturalImageReference[];
  pendingConfirmation?: PendingActionConfirmation | null;
  context?: AiConversationContext;
  sourcesUsed?: AiSourceAttribution[];
  dataGaps?: string[];
  progressSteps?: string[];
  clarificationQuestions?: string[];
  humanApprovalRequired?: boolean;
}

export interface WorkSchedule {
  id: string;
  ownerId: string;
  blockId: string;
  inventoryItemId: string | null;
  doseRuleId: string | null;
  title: string;
  workType: WorkType;
  scheduledAt: string;
  plannedQuantity: number | null;
  plannedUnit: string | null;
  recommendationReason: string | null;
  limitations: string | null;
  generatedByAi: boolean;
  status: WorkScheduleStatus;
  isSimulation: boolean;
  createdAt: string;
  updatedAt: string;
  block?: {
    id: string;
    name: string;
    cropType: CropType;
  };
  inventoryItem?: {
    id: string;
    productName: string;
    currentStock: number;
    unit: string;
  } | null;
  doseRule?: {
    id: string;
    productName: string;
    doseAmount: number;
    doseUnit: string;
    verificationStatus: VerificationStatus;
  } | null;
}

export interface ReportRealizationItem {
  id: string;
  realization: WorkRealizationRecord;
  schedule: WorkSchedule | null;
}

export type RecommendationSessionStatus =
  | 'WAITING_FEEDBACK'
  | 'FEEDBACK_RECEIVED'
  | 'COMPLETED';

export interface RecommendationContent {
  summary: string;
  irrigation: string | null;
  fertilization: string | null;
  disease: string | null;
}

export interface RecommendationSession {
  id: string;
  orchardId: string;
  blockId: string | null;
  status: RecommendationSessionStatus;
  context: {
    weatherSource: string | null;
    weatherFetchedAt: string | null;
    symptoms: string[];
    referenceIds: string[];
    careRuleIds: string[];
    diseasePrediction: unknown;
  };
  initialRecommendation: RecommendationContent;
  initialAt: string;
  feedback: {
    type: 'CONFIRM' | 'CORRECTION';
    note: string | null;
  } | null;
  feedbackAt: string | null;
  finalRecommendation: RecommendationContent | null;
  finalizedAt: string | null;
  lastReassessFailedAt?: string | null;
  isSimulation: boolean;
  createdAt: string;
  updatedAt: string;
}

export type ApprovalDecision = 'APPROVED' | 'MODIFIED' | 'REJECTED';

export interface ApprovalRecord {
  id: string;
  ownerId: string;
  workScheduleId: string;
  decision: ApprovalDecision;
  decisionNotes: string | null;
  snapshotPlan: unknown;
  decidedAt: string;
}

export interface CreateApprovalPayload {
  workScheduleId: string;
  decision: ApprovalDecision;
  decisionNotes?: string;
  nextStatus?: 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED';
}

export interface ApprovalDecisionResponse {
  approval: ApprovalRecord;
  workSchedule: WorkSchedule;
}

export interface ApprovalStatusItem {
  workScheduleId: string;
  title: string;
  scheduleStatus: WorkScheduleStatus;
  latestDecision?: ApprovalDecision | null;
  decisionNotes?: string | null;
  decidedAt?: string | null;
  blockName?: string;
  scheduledAt?: string;
}

export interface ApprovalStatusResponse {
  count: number;
  items: ApprovalStatusItem[];
  note: string;
}

export interface WorkRealizationRecord {
  id: string;
  ownerId: string;
  workScheduleId: string;
  idempotencyKey: string;
  actualDate: string;
  actualQuantityUsed: number;
  quantityUnit: string | null;
  observations: string | null;
  notes: string | null;
  photoStoragePath: string | null;
  createdAt: string;
}

export interface ConfirmRealizationPayload {
  workScheduleId: string;
  idempotencyKey: string;
  actualDate: string;
  actualQuantityUsed: number;
  quantityUnit?: string;
  observations?: string;
  notes?: string;
  photoStoragePath?: string;
}

export interface ConfirmRealizationResponse {
  realization: WorkRealizationRecord;
  stockMovement: StockMovement | null;
  replayed: boolean;
  workSchedule: WorkSchedule;
}

export type PlantImageQualityStatus = 'CLEAR' | 'UNCLEAR' | 'NOT_A_PLANT';
export type PlantConfidenceLevel = 'LOW' | 'MEDIUM' | 'UNKNOWN';

export interface PlantDetectionReference {
  id: string;
  title: string;
  source: string;
  url: string;
  documentId: string;
  topic: string;
  issueName: string;
  accessedAt: string;
  lastUpdated?: string | null;
  score: number;
  matchedTerms: string[];
  limitations: string;
  summary?: string;
}

export interface PlantDetectionRecommendedAction {
  action: string;
  sourceId: string;
  sourceTitle: string;
  sourceName: string;
  sourceUrl: string;
}

export interface PlantDetectionRagMeta {
  found: boolean;
  queryUsed: string;
  totalMatched: number;
  knowledgeBaseVersion: string | null;
  limitationMessage: string | null;
}

export interface PlantDetectionAnalysis {
  imageQuality: PlantImageQualityStatus;
  needsRetake: boolean;
  retakeGuidance: string | null;
  detectedCropType: string | null;
  needsCropInfo: boolean;
  cropInfoPrompt: string | null;
  visualCondition: string;
  suspectedIssue: string;
  visualSymptoms: string[];
  possibleCauses: string[];
  confidenceLevel: PlantConfidenceLevel;
  confidenceRationale: string;
  followUpAdvice: string;
  limitations: string;
}

export interface PlantDetection {
  id: string;
  ownerId: string;
  blockId: string | null;
  storagePath: string;
  mimeType: string;
  suspectedIssue: string | null;
  visualSymptoms: string[];
  followUpAdvice: string | null;
  confidenceScore: number | null;
  confidenceNote: string | null;
  possibleCauses: string[];
  limitations: string | null;
  signedImageUrl: string | null;
  isSimulation: boolean;
  createdAt: string;
  imageQuality?: PlantImageQualityStatus;
  needsRetake?: boolean;
  retakeGuidance?: string | null;
  detectedCropType?: string | null;
  needsCropInfo?: boolean;
  cropInfoPrompt?: string | null;
  visualCondition?: string | null;
  confidenceLevel?: PlantConfidenceLevel | null;
  confidenceRationale?: string | null;
  references?: PlantDetectionReference[];
  recommendedActions?: PlantDetectionRecommendedAction[];
  ragMeta?: PlantDetectionRagMeta | null;
  block?: {
    id: string;
    name: string;
    cropType: CropType;
    orchardId?: string;
    orchard?: {
      id: string;
      name: string;
    };
  } | null;
}

export interface PlantDetectionUploadResponse {
  detection: PlantDetection;
  possibleCauses: string[];
  limitations: string;
  signedImageUrl: string | null;
  analysis?: PlantDetectionAnalysis;
  references?: PlantDetectionReference[];
  recommendedActions?: PlantDetectionRecommendedAction[];
  ragMeta?: PlantDetectionRagMeta;
}

export type WeatherProviderId = 'open-meteo' | 'bmkg';
export type WeatherProviderMode = WeatherProviderId | 'auto';

export interface WeatherProviderAttempt {
  provider: WeatherProviderId;
  status: 'SUCCESS' | 'FAILED' | 'SKIPPED';
  reason?: string;
  durationMs?: number;
  httpStatus?: number;
}

export interface WeatherProviderOutput {
  provider: 'OPEN_METEO' | 'BMKG';
  source: WeatherProviderId;
  available: boolean;
  dataQuality: 'AVAILABLE' | 'PARTIAL' | 'MISSING_LOCATION' | 'MISSING_ADM4' | 'UNAVAILABLE';
  locationName: string | null;
  adm4Code: string | null;
  coordinates: {
    latitude: number;
    longitude: number;
  } | null;
  timezone: string | null;
  forecastTime: string | null;
  analysisDate: string | null;
  fetchedAt: string;
  current: WeatherForecast['current'];
  daily: WeatherForecast['daily'];
  hourlyPreview: WeatherForecast['hourlyPreview'];
  limitations: string[];
}

export interface WeatherForecast {
  available: boolean;
  needsLocation: boolean;
  message?: string;
  provider?: 'OPEN_METEO' | 'BMKG' | null;
  source: WeatherProviderId | 'none';
  requestedProvider?: WeatherProviderMode;
  fallbackUsed?: boolean;
  dataQuality?: 'AVAILABLE' | 'PARTIAL' | 'MISSING_LOCATION' | 'MISSING_ADM4' | 'UNAVAILABLE';
  locationSource?: 'device_gps' | 'profile_location' | 'manual' | 'orchard_block' | 'none';
  locationName: string | null;
  orchardId: string | null;
  blockId: string | null;
  adm4Code?: string | null;
  coordinates: {
    latitude: number;
    longitude: number;
  } | null;
  timezone: string | null;
  forecastTime?: string | null;
  analysisDate?: string | null;
  fetchedAt: string;
  current: {
    time: string;
    temperatureC: number | null;
    relativeHumidityPct?: number | null;
    weatherCode?: number | null;
    conditionLabel?: string;
    precipitationMm: number | null;
    rainMm: number | null;
    windSpeedKmh: number | null;
    windDirection?: string | null;
    cloudCoverPct?: number | null;
  } | null;
  daily: Array<{
    date: string;
    weatherCode?: number | null;
    conditionLabel?: string;
    tempMinC: number | null;
    tempMaxC: number | null;
    precipitationSumMm: number | null;
    precipitationProbabilityMaxPct: number | null;
    windSpeedMaxKmh: number | null;
  }>;
  hourlyPreview: Array<{
    time: string;
    temperatureC: number | null;
    relativeHumidityPct?: number | null;
    weatherCode?: number | null;
    conditionLabel?: string;
    precipitationProbabilityPct: number | null;
    precipitationMm: number | null;
    windSpeedKmh: number | null;
    windDirection?: string | null;
  }>;
  providerAttempts?: WeatherProviderAttempt[];
  missingConfig?: string[];
  limitations?: string[];
  comparison?: WeatherProviderOutput[];
}

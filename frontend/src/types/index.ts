export type AccountRole = 'ORCHARD_MANAGER';

export type CropType = 'CITRUS' | 'MANGO' | 'CRYSTAL_GUAVA' | 'OTHER';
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
  plantCount: number | null;
  plantAgeMonths: number | null;
  plantedAt: string | null;
  latitude: number | null;
  longitude: number | null;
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
  data?: unknown;
  error?: string;
}

export interface AiMessage {
  id: string;
  conversationId: string;
  role: 'USER' | 'ASSISTANT' | 'TOOL' | 'SYSTEM';
  content: string;
  metadata?: {
    model?: string;
    iterationsUsed?: number;
    toolExecutions?: AiToolExecution[];
    createdDrafts?: WorkSchedule[];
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
  messages: AiMessage[];
}

export interface AiChatResponse {
  conversationId: string;
  title: string;
  model: string;
  userMessage: AiMessage;
  assistantMessage: AiMessage;
  toolExecutions: AiToolExecution[];
  createdDrafts: WorkSchedule[];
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

export interface PlantDetection {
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
  possibleCauses: string[];
  limitations: string | null;
  signedImageUrl: string | null;
  isSimulation: boolean;
  createdAt: string;
  block?: {
    id: string;
    name: string;
    cropType: CropType;
    orchardId?: string;
    orchard?: {
      id: string;
      name: string;
    };
  };
}

export interface PlantDetectionUploadResponse {
  detection: PlantDetection;
  possibleCauses: string[];
  limitations: string;
  signedImageUrl: string | null;
}

export interface WeatherForecast {
  available: boolean;
  needsLocation: boolean;
  message?: string;
  source: 'open-meteo';
  locationName: string | null;
  orchardId: string | null;
  blockId: string | null;
  coordinates: {
    latitude: number;
    longitude: number;
  } | null;
  timezone: string | null;
  fetchedAt: string;
  current: {
    time: string;
    temperatureC: number | null;
    precipitationMm: number | null;
    rainMm: number | null;
    windSpeedKmh: number | null;
  } | null;
  daily: Array<{
    date: string;
    tempMinC: number | null;
    tempMaxC: number | null;
    precipitationSumMm: number | null;
    precipitationProbabilityMaxPct: number | null;
    windSpeedMaxKmh: number | null;
  }>;
  hourlyPreview: Array<{
    time: string;
    temperatureC: number | null;
    precipitationProbabilityPct: number | null;
    precipitationMm: number | null;
    windSpeedKmh: number | null;
  }>;
}

/**
 * Kontrak Persistence Percakapan AI Agrowana.
 *
 * DIRANCANG UNTUK INTEGRASI BELLA (Firebase Cloud Firestore):
 * Modul AI Agent Core tidak bergantung langsung pada Firestore SDK maupun Prisma.
 * Implementasi aktif saat ini adalah `FirestoreConversationPersistenceAdapter`
 * yang mendelegasikan seluruh penyimpanan ke `ConversationsRepository` milik Bella
 * (`ai_conversations` dan `ai_messages`) melalui binding `CONVERSATION_PERSISTENCE_PORT`
 * di `backend/src/ai/ai.module.ts`.
 */

export const CONVERSATION_PERSISTENCE_PORT = Symbol('CONVERSATION_PERSISTENCE_PORT');

export type ConversationMessageRole = 'USER' | 'ASSISTANT' | 'TOOL' | 'SYSTEM';

export interface ActivePhotoReference {
  detectionId?: string;
  storagePath?: string;
  blockId?: string;
  blockName?: string;
  orchardName?: string;
  signedImageUrl?: string | null;
  uploadedAt: string;
  notes?: string;
}

export interface AnalysisSummaryMemory {
  detectionId?: string;
  suspectedIssue: string;
  visualSymptoms: string[];
  possibleCauses: string[];
  followUpAdvice?: string;
  limitations: string;
  sourceLabel: string;
  recordedAt: string;
}

export interface ActiveDraftMemory {
  id: string;
  title: string;
  workType: string;
  status: string;
  blockId?: string;
  blockName?: string;
  scheduledAt?: string;
  createdAt: string;
}

export interface UserCorrectionMemory {
  targetLabel?: string;
  note: string;
  createdAt: string;
}

export interface UserLocationMemory {
  latitude: number;
  longitude: number;
  accuracyM?: number;
  label?: string;
  village?: string | null;
  district?: string | null;
  city?: string | null;
  province?: string | null;
  source: 'device_gps' | 'profile_location' | 'manual';
  capturedAt: string;
}

export interface LastWeatherObservationMemory {
  source: string;
  locationName?: string | null;
  temperatureC?: number | null;
  relativeHumidityPct?: number | null;
  precipitationMm?: number | null;
  conditionLabel?: string | null;
  observedAt?: string | null;
  timezone?: string | null;
  recordedAt: string;
}

export interface PendingActionConfirmation {
  id: string;
  toolName: string;
  label: string;
  summary: string;
  args: Record<string, unknown>;
  createdAt: string;
}

export interface MutatedDataRecordSummary {
  entityType: 'Orchard' | 'Block' | 'InventoryItem' | 'DoseRule' | 'StockMovement';
  action: 'CREATED' | 'UPDATED' | 'STOCK_ADJUSTED';
  id: string;
  label: string;
  details?: string;
}

/**
 * Konteks percakapan terstruktur untuk kesinambungan lintas giliran.
 * Semua data selalu diisolasi berdasarkan ownerId.
 */
export interface ConversationContextState {
  activeOrchardId?: string;
  activeOrchardName?: string;
  activeBlockId?: string;
  activeBlockName?: string;
  userLocation?: UserLocationMemory;
  lastWeatherObservation?: LastWeatherObservationMemory;
  lastPhotoReference?: ActivePhotoReference;
  lastAnalysisResult?: AnalysisSummaryMemory;
  lastRecommendations: string[];
  activeDrafts: ActiveDraftMemory[];
  pendingConfirmation?: PendingActionConfirmation | null;
  pendingClarifications: string[];
  userCorrections: UserCorrectionMemory[];
  updatedAt: string;
}

export interface ConversationMessageRecord {
  id: string;
  conversationId: string;
  role: ConversationMessageRole;
  content: string;
  metadata?: Record<string, unknown> | null;
  createdAt: Date;
}

export interface ConversationSummaryRecord {
  id: string;
  ownerId: string;
  title: string;
  createdAt: Date;
  updatedAt: Date;
  messageCount: number;
  lastMessage: {
    id: string;
    role: ConversationMessageRole;
    content: string;
    createdAt: Date;
  } | null;
}

export interface ConversationRecord {
  id: string;
  ownerId: string;
  title: string;
  createdAt: Date;
  updatedAt: Date;
  context?: ConversationContextState | null;
  messages: ConversationMessageRecord[];
}

export interface CreateConversationInput {
  ownerId: string;
  title: string;
  initialContext?: ConversationContextState;
}

export interface AppendMessageInput {
  conversationId: string;
  ownerId: string;
  role: ConversationMessageRole;
  content: string;
  metadata?: Record<string, unknown> | null;
}

export interface ConversationPersistencePort {
  /**
   * Menampilkan daftar percakapan milik ownerId tertentu (terurut updatedAt desc).
   * Implementasi WAJIB memfilter berdasarkan ownerId untuk isolasi antar pengguna.
   */
  listConversations(ownerId: string, limit?: number): Promise<ConversationSummaryRecord[]>;

  /**
   * Membuat percakapan baru milik ownerId.
   */
  createConversation(input: CreateConversationInput): Promise<ConversationRecord>;

  /**
   * Mengambil satu percakapan beserta seluruh pesannya.
   * Mengembalikan null jika tidak ditemukan.
   * Validasi kepemilikan (ownerId) dilakukan di layer service dan boleh diperketat di adapter.
   */
  getConversationById(id: string): Promise<ConversationRecord | null>;

  /**
   * Menambahkan satu pesan ke percakapan.
   * Implementasi WAJIB memvalidasi bahwa percakapan terkait dimiliki oleh input.ownerId.
   */
  appendMessage(input: AppendMessageInput): Promise<ConversationMessageRecord>;

  /**
   * Memperbarui judul percakapan milik ownerId.
   */
  updateConversationTitle(
    ownerId: string,
    conversationId: string,
    title: string,
  ): Promise<ConversationSummaryRecord>;

  /**
   * Menyimpan snapshot konteks percakapan (foto terakhir, blok aktif, draft aktif, koreksi).
   */
  saveConversationContext(
    ownerId: string,
    conversationId: string,
    context: ConversationContextState,
  ): Promise<void>;

  /**
   * Menghapus percakapan beserta seluruh pesannya milik ownerId.
   */
  deleteConversation(ownerId: string, conversationId: string): Promise<boolean>;

  /**
   * Memperbarui timestamp updatedAt percakapan.
   */
  touchConversation(conversationId: string): Promise<void>;
}

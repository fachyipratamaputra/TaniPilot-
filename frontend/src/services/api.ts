import type {
  AiChatContextRef,
  AiChatCorrection,
  AiChatResponse,
  AiConversationDetail,
  AiConversationSummary,
  AiRuntimeStatus,
  ApprovalDecisionResponse,
  ApprovalRecord,
  ApprovalStatusResponse,
  BackendHealthResponse,
  Block,
  BlockActiveStatus,
  BlockGrowthStage,
  CitrusSimulationPreview,
  ConfirmRealizationPayload,
  ConfirmRealizationResponse,
  CursorPage,
  CreateApprovalPayload,
  CropType,
  DashboardOverviewResponse,
  DemoSessionResponse,
  DoseRule,
  InventoryCategory,
  InventoryItem,
  Orchard,
  PlantDetection,
  PlantDetectionUploadResponse,
  StockMovement,
  UserProfile,
  VerificationStatus,
  ReverseGeocodeResult,
  RecommendationSession,
  ReportRealizationItem,
  WeatherForecast,
  WorkRealizationRecord,
  WorkSchedule,
  WorkScheduleStatus,
} from '../types';
import type { AuditLog } from './operationsApi';

import { API_BASE_URL, ApiHttpError, fetchApi, parseJsonSafely } from './apiBase';

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  accessToken?: string;
  body?: unknown;
}

async function requestJson<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers: HeadersInit = {
    'Content-Type': 'application/json',
  };
  if (options.accessToken) {
    headers.Authorization = `Bearer ${options.accessToken}`;
  }

  const response = await fetchApi(`${API_BASE_URL}${path}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  if (!response.ok) {
    const raw = await response.text().catch(() => '');
    let message = `Permintaan ke server gagal (${response.status}).`;
    if (raw && !raw.trim().startsWith('<')) {
      message = raw;
      try {
        const parsed = JSON.parse(raw) as { message?: string | string[] };
        if (Array.isArray(parsed.message)) {
          message = parsed.message.join(', ');
        } else if (typeof parsed.message === 'string') {
          message = parsed.message;
        }
      } catch {
        // Keep raw message if not JSON
      }
    }
    throw new ApiHttpError(message, response.status);
  }

  return parseJsonSafely<T>(response);
}

export const apiClient = {
  baseUrl: API_BASE_URL,
  getHealth: () => requestJson<BackendHealthResponse>('/health'),
  getAuthSession: (accessToken: string) =>
    requestJson<{
      authenticated: boolean;
      role: string;
      isDemo?: boolean;
      profile: UserProfile | null;
    }>('/auth/session', { accessToken }),
  startDemoSession: () =>
    requestJson<DemoSessionResponse>('/auth/demo', { method: 'POST' }),
  resetDemoData: (accessToken: string) =>
    requestJson<{ reset: boolean; isDemo: boolean; deletedDocuments: number }>(
      '/auth/demo/reset',
      { method: 'POST', accessToken },
    ),
  getCitrusSimulation: () => requestJson<CitrusSimulationPreview>('/demo/citrus-simulation'),
  getDashboardOverview: (accessToken: string) =>
    requestJson<DashboardOverviewResponse>('/dashboard/overview', { accessToken }),

  // Profile
  getProfile: (accessToken: string) =>
    requestJson<UserProfile>('/users/profile', { accessToken }),
  updateProfile: (
    accessToken: string,
    payload: { fullName?: string; phone?: string; avatarUrl?: string; preferences?: Record<string, unknown> },
  ) =>
    requestJson<UserProfile>('/users/profile', {
      method: 'PATCH',
      accessToken,
      body: payload,
    }),

  // Orchards
  getOrchards: (accessToken: string) => requestJson<Orchard[]>('/orchards', { accessToken }),
  getOrchard: (accessToken: string, id: string) =>
    requestJson<Orchard>(`/orchards/${id}`, { accessToken }),
  createOrchard: (
    accessToken: string,
    payload: {
      name: string;
      location: string;
      latitude?: number;
      longitude?: number;
      totalAreaHa?: number;
      primaryCrop?: CropType;
      conditionNotes?: string;
    },
  ) => requestJson<Orchard>('/orchards', { method: 'POST', accessToken, body: payload }),
  updateOrchard: (
    accessToken: string,
    id: string,
    payload: Partial<{
      name: string;
      location: string;
      latitude: number;
      longitude: number;
      totalAreaHa: number;
      primaryCrop: CropType;
      conditionNotes: string;
    }>,
  ) => requestJson<Orchard>(`/orchards/${id}`, { method: 'PATCH', accessToken, body: payload }),
  deleteOrchard: (accessToken: string, id: string) =>
    requestJson<{ deleted: boolean; id: string }>(`/orchards/${id}`, {
      method: 'DELETE',
      accessToken,
    }),

  // Blocks
  getBlocks: (accessToken: string, orchardId?: string) =>
    requestJson<Block[]>(orchardId ? `/blocks?orchardId=${encodeURIComponent(orchardId)}` : '/blocks', {
      accessToken,
    }),
  getBlock: (accessToken: string, id: string) =>
    requestJson<Block>(`/blocks/${id}`, { accessToken }),
  createBlock: (
    accessToken: string,
    payload: {
      orchardId: string;
      name: string;
      areaHa: number;
      cropType?: CropType;
      variety?: string;
      growthStage?: BlockGrowthStage;
      activeStatus?: BlockActiveStatus;
      soilCondition?: string;
      plantCount?: number;
      plantAgeMonths?: number;
      plantedAt?: string;
      latitude?: number;
      longitude?: number;
      conditionNotes?: string;
    },
  ) => requestJson<Block>('/blocks', { method: 'POST', accessToken, body: payload }),
  updateBlock: (
    accessToken: string,
    id: string,
    payload: Partial<{
      orchardId: string;
      name: string;
      areaHa: number;
      cropType: CropType;
      variety: string;
      growthStage: BlockGrowthStage;
      activeStatus: BlockActiveStatus;
      soilCondition: string;
      plantCount: number;
      plantAgeMonths: number;
      plantedAt: string;
      latitude: number;
      longitude: number;
      conditionNotes: string;
    }>,
  ) => requestJson<Block>(`/blocks/${id}`, { method: 'PATCH', accessToken, body: payload }),
  deleteBlock: (accessToken: string, id: string) =>
    requestJson<{ deleted: boolean; id: string }>(`/blocks/${id}`, {
      method: 'DELETE',
      accessToken,
    }),

  // Inventory & StockMovements
  getInventory: (accessToken: string, params?: { category?: InventoryCategory; lowStockOnly?: boolean }) => {
    const query = new URLSearchParams();
    if (params?.category) query.set('category', params.category);
    if (params?.lowStockOnly) query.set('lowStockOnly', 'true');
    const suffix = query.toString() ? `?${query.toString()}` : '';
    return requestJson<InventoryItem[]>(`/inventory${suffix}`, { accessToken });
  },
  getInventoryItem: (accessToken: string, id: string) =>
    requestJson<InventoryItem>(`/inventory/${id}`, { accessToken }),
  createInventoryItem: (
    accessToken: string,
    payload: {
      productName: string;
      category: InventoryCategory;
      activeIngredient?: string;
      initialStock?: number;
      unit: string;
      minimumStock: number;
      notes?: string;
    },
  ) => requestJson<InventoryItem>('/inventory', { method: 'POST', accessToken, body: payload }),
  updateInventoryItem: (
    accessToken: string,
    id: string,
    payload: Partial<{
      productName: string;
      category: InventoryCategory;
      activeIngredient: string;
      unit: string;
      minimumStock: number;
      notes: string;
    }>,
  ) => requestJson<InventoryItem>(`/inventory/${id}`, { method: 'PATCH', accessToken, body: payload }),
  getStockMovements: (accessToken: string, itemId?: string) =>
    requestJson<StockMovement[]>(
      itemId ? `/inventory/movements?itemId=${encodeURIComponent(itemId)}` : '/inventory/movements',
      { accessToken },
    ),
  getReportSchedulesPage: (
    accessToken: string,
    params: { fromDate?: string; toDate?: string; cursor?: string },
  ) => requestJson<CursorPage<WorkSchedule>>(
    `/work-schedules/report-page?${reportPageQuery(params)}`,
    { accessToken },
  ),
  getReportRealizationsPage: (
    accessToken: string,
    params: { fromDate?: string; toDate?: string; cursor?: string },
  ) => requestJson<CursorPage<ReportRealizationItem>>(
    `/realizations/report-page?${reportPageQuery(params)}`,
    { accessToken },
  ),
  getReportStockMovementsPage: (
    accessToken: string,
    params: { fromDate?: string; toDate?: string; cursor?: string },
  ) => requestJson<CursorPage<StockMovement>>(
    `/inventory/movements/report-page?${reportPageQuery(params)}`,
    { accessToken },
  ),
  getReportAuditLogsPage: (
    accessToken: string,
    params: { fromDate?: string; toDate?: string; cursor?: string },
  ) => requestJson<CursorPage<AuditLog>>(
    `/reports/audit-logs/page?${reportPageQuery(params)}`,
    { accessToken },
  ),
  recordStockMovement: (
    accessToken: string,
    payload: {
      itemId: string;
      movementType: 'IN' | 'ADJUSTMENT';
      quantityChange: number;
      referenceNote?: string;
    },
  ) =>
    requestJson<{ item: InventoryItem; movement: StockMovement }>('/inventory/movements', {
      method: 'POST',
      accessToken,
      body: payload,
    }),

  // Dose Rules
  getDoseRules: (accessToken: string, params?: { targetCrop?: CropType; verifiedOnly?: boolean }) => {
    const query = new URLSearchParams();
    if (params?.targetCrop) query.set('targetCrop', params.targetCrop);
    if (params?.verifiedOnly) query.set('verifiedOnly', 'true');
    const suffix = query.toString() ? `?${query.toString()}` : '';
    return requestJson<DoseRule[]>(`/dose-rules${suffix}`, { accessToken });
  },
  getDoseRule: (accessToken: string, id: string) =>
    requestJson<DoseRule>(`/dose-rules/${id}`, { accessToken }),
  createDoseRule: (
    accessToken: string,
    payload: {
      targetCrop: CropType;
      targetPestOrDisease: string;
      productName: string;
      activeIngredient?: string;
      doseAmount: number;
      doseUnit: string;
      applicationMethod: string;
      sourceReference: string;
      safetyNotes?: string;
      verificationStatus?: VerificationStatus;
      isSimulation?: boolean;
    },
  ) => requestJson<DoseRule>('/dose-rules', { method: 'POST', accessToken, body: payload }),
  updateDoseRule: (
    accessToken: string,
    id: string,
    payload: Partial<{
      targetCrop: CropType;
      targetPestOrDisease: string;
      productName: string;
      activeIngredient: string;
      doseAmount: number;
      doseUnit: string;
      applicationMethod: string;
      sourceReference: string;
      safetyNotes: string;
      verificationStatus: VerificationStatus;
      isSimulation: boolean;
    }>,
  ) => requestJson<DoseRule>(`/dose-rules/${id}`, { method: 'PATCH', accessToken, body: payload }),
  deleteDoseRule: (accessToken: string, id: string) =>
    requestJson<{ deleted: boolean; id: string }>(`/dose-rules/${id}`, {
      method: 'DELETE',
      accessToken,
    }),

  reverseGeocode: (accessToken: string, latitude: number, longitude: number) => {
    const query = new URLSearchParams({
      latitude: String(latitude),
      longitude: String(longitude),
    });
    return requestJson<ReverseGeocodeResult>(`/weather/reverse-geocode?${query.toString()}`, {
      accessToken,
    });
  },

  // Weather (Multi-provider: BMKG / Open-Meteo / AUTO)
  getWeatherForecast: (
    accessToken: string,
    params?: {
      orchardId?: string;
      blockId?: string;
      latitude?: number;
      longitude?: number;
      adm4Code?: string;
      provider?: 'open-meteo' | 'bmkg' | 'auto';
      fallback?: boolean;
      compare?: boolean;
      locationLabel?: string;
      locationSource?: 'device_gps' | 'profile_location' | 'manual';
    },
  ) => {
    const query = new URLSearchParams();
    if (params?.latitude !== undefined && params?.longitude !== undefined) {
      query.set('latitude', String(params.latitude));
      query.set('longitude', String(params.longitude));
      if (params.locationLabel) query.set('locationLabel', params.locationLabel);
      if (params.locationSource) query.set('locationSource', params.locationSource);
    }
    if (params?.adm4Code) query.set('adm4Code', params.adm4Code);
    if (params?.provider) query.set('provider', params.provider);
    if (params?.fallback !== undefined) query.set('fallback', String(params.fallback));
    if (params?.compare !== undefined) query.set('compare', String(params.compare));
    if (params?.orchardId) query.set('orchardId', params.orchardId);
    if (params?.blockId) query.set('blockId', params.blockId);
    const suffix = query.toString() ? `?${query.toString()}` : '';
    return requestJson<WeatherForecast>(`/weather/forecast${suffix}`, { accessToken });
  },

  // Tahap 3 — AI Agent & Chat
  getAiStatus: (accessToken: string) =>
    requestJson<AiRuntimeStatus>('/ai/status', { accessToken }),
  getAiConversations: (accessToken: string) =>
    requestJson<AiConversationSummary[]>('/ai/conversations', { accessToken }),
  getRecommendations: (accessToken: string, orchardId?: string) => {
    const query = orchardId ? `?orchardId=${encodeURIComponent(orchardId)}` : '';
    return requestJson<RecommendationSession[]>(`/recommendations${query}`, { accessToken });
  },
  getRecommendation: (accessToken: string, id: string) =>
    requestJson<RecommendationSession>(`/recommendations/${encodeURIComponent(id)}`, {
      accessToken,
    }),
  submitRecommendationFeedback: (
    accessToken: string,
    id: string,
    payload: { feedbackId: string; type: 'CONFIRM' | 'CORRECTION'; note?: string },
  ) =>
    requestJson<{ session: RecommendationSession; replayed: boolean }>(
      `/recommendations/${encodeURIComponent(id)}/feedback`,
      {
        method: 'POST',
        accessToken,
        body: payload,
      },
    ),
  createAiConversation: (accessToken: string, title?: string) =>
    requestJson<AiConversationSummary>('/ai/conversations', {
      method: 'POST',
      accessToken,
      body: { title },
    }),
  getAiConversation: (accessToken: string, id: string) =>
    requestJson<AiConversationDetail>(`/ai/conversations/${id}`, { accessToken }),
  renameAiConversation: (accessToken: string, id: string, title: string) =>
    requestJson<AiConversationSummary>(`/ai/conversations/${id}`, {
      method: 'PATCH',
      accessToken,
      body: { title },
    }),
  deleteAiConversation: (accessToken: string, id: string) =>
    requestJson<{ deleted: boolean; id: string }>(`/ai/conversations/${id}`, {
      method: 'DELETE',
      accessToken,
    }),
  sendAiChatMessage: (
    accessToken: string,
    payload: {
      conversationId?: string;
      message: string;
      contextRef?: AiChatContextRef;
      correction?: AiChatCorrection;
      confirmPendingAction?: boolean;
      cancelPendingAction?: boolean;
    },
  ) =>
    requestJson<AiChatResponse>('/ai/chat', {
      method: 'POST',
      accessToken,
      body: payload,
    }),

  // Tahap 3 — Plant Detections (Multimodal + Supabase Storage)
  getDetections: (accessToken: string, blockId?: string) =>
    requestJson<PlantDetection[]>(
      blockId ? `/detections?blockId=${encodeURIComponent(blockId)}` : '/detections',
      { accessToken },
    ),
  detectPlantImage: async (
    accessToken: string,
    payload: { blockId?: string; image: Blob; fileName?: string; notes?: string },
  ): Promise<PlantDetectionUploadResponse> => {
    const formData = new FormData();
    if (payload.blockId?.trim()) {
      formData.append('blockId', payload.blockId.trim());
    }
    if (payload.notes?.trim()) {
      formData.append('notes', payload.notes.trim());
    }
    formData.append('image', payload.image, payload.fileName ?? 'plant-photo.jpg');

    const response = await fetchApi(`${API_BASE_URL}/ai/detect`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      body: formData,
    });

    if (!response.ok) {
      const raw = await response.text().catch(() => '');
      let message = `Analisis foto gagal (${response.status}).`;
      if (raw && !raw.trim().startsWith('<')) {
        message = raw;
        try {
          const parsed = JSON.parse(raw) as { message?: string | string[] };
          if (Array.isArray(parsed.message)) {
            message = parsed.message.join(', ');
          } else if (typeof parsed.message === 'string') {
            message = parsed.message;
          }
        } catch {
          // Keep raw message if not JSON
        }
      }
      throw new Error(message);
    }

    return parseJsonSafely<PlantDetectionUploadResponse>(response);
  },

  // Tahap 3 — Work Schedules (read-only DRAFT listing)
  getWorkSchedules: (
    accessToken: string,
    params?: { blockId?: string; status?: WorkScheduleStatus },
  ) => {
    const query = new URLSearchParams();
    if (params?.blockId) query.set('blockId', params.blockId);
    if (params?.status) query.set('status', params.status);
    const suffix = query.toString() ? `?${query.toString()}` : '';
    return requestJson<WorkSchedule[]>(`/work-schedules${suffix}`, { accessToken });
  },

  getWorkScheduleById: (accessToken: string, id: string) =>
    requestJson<WorkSchedule>(`/work-schedules/${id}`, { accessToken }),

  // Tahap 4 — Human Approval & Realization
  recordApproval: (accessToken: string, payload: CreateApprovalPayload) =>
    requestJson<ApprovalDecisionResponse>('/approvals', {
      method: 'POST',
      accessToken,
      body: payload,
    }),

  getScheduleApprovals: (accessToken: string, workScheduleId: string) =>
    requestJson<ApprovalRecord[]>(`/approvals/schedule/${workScheduleId}`, { accessToken }),

  getApprovalStatuses: (
    accessToken: string,
    params?: { workScheduleId?: string; blockId?: string; limit?: number },
  ) => {
    const query = new URLSearchParams();
    if (params?.workScheduleId) query.set('workScheduleId', params.workScheduleId);
    if (params?.blockId) query.set('blockId', params.blockId);
    if (params?.limit !== undefined) query.set('limit', String(params.limit));
    const suffix = query.toString() ? `?${query.toString()}` : '';
    return requestJson<ApprovalStatusResponse>(`/approvals/status${suffix}`, { accessToken });
  },

  confirmRealization: (accessToken: string, payload: ConfirmRealizationPayload) =>
    requestJson<ConfirmRealizationResponse>('/realizations', {
      method: 'POST',
      accessToken,
      body: payload,
    }),

  getScheduleRealization: (accessToken: string, workScheduleId: string) =>
    requestJson<WorkRealizationRecord | null>(`/realizations/schedule/${workScheduleId}`, {
      accessToken,
    }),
};

function reportPageQuery(params: { fromDate?: string; toDate?: string; cursor?: string }) {
  const query = new URLSearchParams();
  if (params.fromDate) query.set('fromDate', params.fromDate);
  if (params.toDate) query.set('toDate', params.toDate);
  if (params.cursor) query.set('cursor', params.cursor);
  query.set('limit', '100');
  return query.toString();
}

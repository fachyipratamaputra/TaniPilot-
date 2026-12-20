import type {
  AiChatResponse,
  AiConversationDetail,
  AiConversationSummary,
  AiRuntimeStatus,
  BackendHealthResponse,
  Block,
  CitrusSimulationPreview,
  CropType,
  DashboardOverviewResponse,
  DoseRule,
  InventoryCategory,
  InventoryItem,
  Orchard,
  PlantDetection,
  PlantDetectionUploadResponse,
  StockMovement,
  UserProfile,
  VerificationStatus,
  WeatherForecast,
  WorkSchedule,
  WorkScheduleStatus,
} from '../types';

const API_BASE_URL = (
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim() ||
  'http://localhost:3000/api/v1'
).replace(/\/+$/, '');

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

  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  if (!response.ok) {
    const raw = await response.text().catch(() => '');
    let message = raw || `Permintaan API gagal (${response.status})`;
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
    throw new Error(message);
  }

  return (await response.json()) as T;
}

export const apiClient = {
  baseUrl: API_BASE_URL,
  getHealth: () => requestJson<BackendHealthResponse>('/health'),
  getAuthSession: (accessToken: string) =>
    requestJson<{ authenticated: boolean; role: string; profile: UserProfile | null }>(
      '/auth/session',
      { accessToken },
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

  // Tahap 3 — Weather (Open-Meteo)
  getWeatherForecast: (
    accessToken: string,
    params?: { orchardId?: string; blockId?: string },
  ) => {
    const query = new URLSearchParams();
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
  createAiConversation: (accessToken: string, title?: string) =>
    requestJson<AiConversationSummary>('/ai/conversations', {
      method: 'POST',
      accessToken,
      body: { title },
    }),
  getAiConversation: (accessToken: string, id: string) =>
    requestJson<AiConversationDetail>(`/ai/conversations/${id}`, { accessToken }),
  sendAiChatMessage: (
    accessToken: string,
    payload: { conversationId?: string; message: string },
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
    payload: { blockId: string; image: Blob; fileName?: string; notes?: string },
  ): Promise<PlantDetectionUploadResponse> => {
    const formData = new FormData();
    formData.append('blockId', payload.blockId);
    if (payload.notes?.trim()) {
      formData.append('notes', payload.notes.trim());
    }
    formData.append('image', payload.image, payload.fileName ?? 'plant-photo.jpg');

    const response = await fetch(`${API_BASE_URL}/ai/detect`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      body: formData,
    });

    if (!response.ok) {
      const raw = await response.text().catch(() => '');
      let message = raw || `Analisis foto gagal (${response.status})`;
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
      throw new Error(message);
    }

    return (await response.json()) as PlantDetectionUploadResponse;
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
};

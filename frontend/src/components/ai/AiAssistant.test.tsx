import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AiChatProvider } from '../../contexts/AiChatContext';
import { AuthContext } from '../../contexts/auth-context';
import { AiAssistantPage } from '../../pages/AiAssistantPage';
import { apiClient } from '../../services/api';
import { toFriendlyAiError } from './aiUiHelpers';
import { FormattedAiMessage } from './FormattedAiMessage';

vi.mock('../../services/api', () => ({
  apiClient: {
    getAiConversations: vi.fn(),
    getAiConversation: vi.fn(),
    sendAiChatMessage: vi.fn(),
    deleteAiConversation: vi.fn(),
    getWorkSchedules: vi.fn(),
    getBlocks: vi.fn(),
    getWeatherForecast: vi.fn(),
    detectPlantImage: vi.fn(),
    getDetections: vi.fn(),
  },
}));

const mockAuthValue = {
  user: { id: 'user-1', email: 'pengelola@tanipilot.test', fullName: 'Budi Santoso' },
  session: null,
  accessToken: 'token-valid',
  loading: false,
  supabaseConfigured: true,
  signIn: vi.fn(),
  signUp: vi.fn(),
  signOut: vi.fn(),
  resetPassword: vi.fn(),
};

if (typeof window !== 'undefined' && typeof window.matchMedia !== 'function') {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

function renderAiPage(initialEntry = '/ai-assistant') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <AuthContext.Provider value={mockAuthValue}>
        <AiChatProvider>
          <AiAssistantPage />
        </AiChatProvider>
      </AuthContext.Provider>
    </MemoryRouter>,
  );
}

describe('TaniPilot AI Unified Page & Helpers', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(apiClient.getAiConversations).mockResolvedValue([]);
    vi.mocked(apiClient.getWorkSchedules).mockResolvedValue([]);
    vi.mocked(apiClient.getBlocks).mockResolvedValue([]);
    vi.mocked(apiClient.getDetections).mockResolvedValue([]);
    vi.mocked(apiClient.getWeatherForecast).mockResolvedValue({
      available: false,
      needsLocation: true,
      source: 'open-meteo',
      locationName: null,
      orchardId: null,
      blockId: null,
      coordinates: null,
      timezone: null,
      fetchedAt: new Date().toISOString(),
      current: null,
      daily: [],
      hourlyPreview: [],
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('sanitizes technical errors into farmer-friendly Indonesian messages', () => {
    expect(toFriendlyAiError('GEMINI_API_KEY belum dikonfigurasi di backend/.env')).not.toContain(
      'GEMINI_API_KEY',
    );
    expect(toFriendlyAiError('SUPABASE_SECRET_KEY missing')).not.toContain('SUPABASE');
    expect(toFriendlyAiError('PostgreSQL connection refused')).not.toContain('PostgreSQL');
    expect(toFriendlyAiError('Firebase not connected')).not.toContain('Firebase');
    expect(toFriendlyAiError('Neon database error')).not.toContain('Neon');
    expect(toFriendlyAiError('429 rate limit exceeded')).toContain('padat');
    expect(toFriendlyAiError('Request timeout aborted')).toContain('waktu lebih lama');
    expect(toFriendlyAiError('Failed to fetch')).toContain('Koneksi');
  });

  it('renders formatted markdown-like assistant text safely', () => {
    render(
      <FormattedAiMessage
        text={'## Ringkasan\n**Kondisi awal** perlu dicek:\n- Daun menggulung\n- Bercak ringan'}
      />,
    );
    expect(screen.getByText('Ringkasan')).toBeTruthy();
    expect(screen.getByText('Kondisi awal')).toBeTruthy();
    expect(screen.getByText('Daun menggulung')).toBeTruthy();
  });

  it('renders unified TaniPilot AI page with Chat AI & Deteksi Tanaman tabs and no technical jargon', async () => {
    renderAiPage();

    expect((await screen.findAllByText('TaniPilot AI')).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole('tab', { name: /Chat AI/i })).toBeTruthy();
    expect(screen.getByRole('tab', { name: /Deteksi Tanaman/i })).toBeTruthy();
    expect(screen.getByText(/Ada yang bisa dibantu untuk kebun Anda hari ini/i)).toBeTruthy();

    const bodyText = document.body.textContent ?? '';
    const forbiddenLabels = [
      'Tahap 3',
      'Tahap 4',
      'GEMINI_API_KEY',
      'backend/.env',
      'PostgreSQL',
      'Neon',
      'Firebase connected',
      'Backend connected',
      'Database connected',
      'API Key Siap',
      'Key Belum Ada',
    ];
    for (const label of forbiddenLabels) {
      expect(bodyText.toLowerCase()).not.toContain(label.toLowerCase());
    }

    // Switch to Deteksi Tanaman tab inside the same page
    fireEvent.click(screen.getByRole('tab', { name: /Deteksi Tanaman/i }));
    expect(await screen.findByText(/Unggah & Analisis Foto Tanaman/i)).toBeTruthy();
  });

  it('opens Deteksi Tanaman tab directly when ?tab=detect query is present', async () => {
    renderAiPage('/ai-assistant?tab=detect');
    expect(await screen.findByText(/Unggah & Analisis Foto Tanaman/i)).toBeTruthy();
  });

  it('displays assistant reply, analysis card, sources, draft card, and inline correction form', async () => {
    const convDetail = {
      id: 'conv-1',
      ownerId: 'user-1',
      title: 'Cek Daun Blok A1',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      context: {
        activeBlockName: 'Blok A1',
        lastAnalysisResult: {
          detectionId: 'det-1',
          suspectedIssue: 'Kemungkinan kutu daun',
          visualSymptoms: ['Daun muda menggulung'],
          possibleCauses: ['Serangan hama awal'],
          limitations: 'Indikasi awal dari foto, bukan diagnosis pasti.',
          sourceLabel: 'Analisis Foto Tanaman',
          recordedAt: new Date().toISOString(),
        },
        lastRecommendations: [],
        activeDrafts: [],
        pendingClarifications: [],
        userCorrections: [],
        updatedAt: new Date().toISOString(),
      },
      messages: [
        {
          id: 'm1',
          conversationId: 'conv-1',
          role: 'USER' as const,
          content: 'Apa tindakan untuk tanaman ini?',
          createdAt: new Date().toISOString(),
        },
        {
          id: 'm2',
          conversationId: 'conv-1',
          role: 'TOOL' as const,
          content: 'Menjalankan 2 pemeriksaan data',
          createdAt: new Date().toISOString(),
        },
        {
          id: 'm3',
          conversationId: 'conv-1',
          role: 'ASSISTANT' as const,
          content: 'Lakukan pemeriksaan langsung pada pucuk daun terlebih dahulu.',
          metadata: {
            sourcesUsed: [
              {
                toolName: 'get_block_data',
                label: 'Data Blok Tanaman',
                status: 'USED' as const,
                ownerModule: 'YOSEF',
              },
              {
                toolName: 'retrieve_agricultural_knowledge',
                label: 'Basis Pengetahuan Pertanian',
                status: 'WAITING_INTEGRATION' as const,
                ownerModule: 'ARYA',
              },
            ],
            createdDrafts: [
              {
                id: 'draft-1',
                ownerId: 'user-1',
                blockId: 'blk-1',
                inventoryItemId: null,
                doseRuleId: null,
                title: 'Inspeksi Pucuk Blok A1',
                workType: 'INSPECTION' as const,
                scheduledAt: '2026-12-28T08:00:00Z',
                plannedQuantity: null,
                plannedUnit: null,
                recommendationReason: 'Pemeriksaan lanjutan gejala daun menggulung.',
                limitations: null,
                generatedByAi: true,
                status: 'DRAFT' as const,
                isSimulation: false,
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
                block: { id: 'blk-1', name: 'Blok A1', cropType: 'CITRUS' as const },
              },
            ],
            activeAnalysis: {
              detectionId: 'det-1',
              suspectedIssue: 'Kemungkinan kutu daun',
              visualSymptoms: ['Daun muda menggulung'],
              possibleCauses: ['Serangan hama awal'],
              limitations: 'Indikasi awal dari foto, bukan diagnosis pasti.',
              sourceLabel: 'Analisis Foto Tanaman',
              recordedAt: new Date().toISOString(),
            },
          },
          createdAt: new Date().toISOString(),
        },
      ],
    };

    vi.mocked(apiClient.getAiConversations).mockResolvedValue([
      {
        id: 'conv-1',
        ownerId: 'user-1',
        title: 'Cek Daun Blok A1',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        messageCount: 2,
        lastMessage: null,
      },
    ]);
    vi.mocked(apiClient.getAiConversation).mockResolvedValue(convDetail);

    renderAiPage();

    const convBtn = await screen.findByText('Cek Daun Blok A1');
    fireEvent.click(convBtn);

    await waitFor(() => {
      expect(screen.getByText(/Hasil Analisis Awal: Kemungkinan kutu daun/i)).toBeTruthy();
    });
    expect(screen.getByText('Data Blok Tanaman')).toBeTruthy();
    expect(screen.getByText(/Basis Pengetahuan Pertanian \(belum tersedia\)/i)).toBeTruthy();
    expect(screen.getByText('Inspeksi Pucuk Blok A1')).toBeTruthy();
    expect(screen.queryByText(/Menjalankan 2 pemeriksaan data/i)).toBeNull();

    fireEvent.click(screen.getByText('Koreksi / Beri masukan'));
    expect(screen.getByText(/Sampaikan koreksi atau kendala di lapangan/i)).toBeTruthy();
  });

  it('keeps conversation history visible even if loading draft work schedules fails', async () => {
    vi.mocked(apiClient.getAiConversations).mockResolvedValue([
      {
        id: 'conv-keep',
        ownerId: 'user-1',
        title: 'Riwayat Tetap Muncul',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        messageCount: 2,
        lastMessage: null,
      },
    ]);
    vi.mocked(apiClient.getWorkSchedules).mockRejectedValue(new Error('Draft service unavailable'));

    renderAiPage();

    expect(await screen.findByText('Riwayat Tetap Muncul')).toBeTruthy();
    expect(
      screen.getByText('Daftar draft rencana kerja belum dapat dimuat saat ini.'),
    ).toBeTruthy();
  });

  it('displays created record IDs, progress steps, and interactive stock confirmation card', async () => {
    const pending = {
      id: 'confirm-1',
      toolName: 'adjust_inventory_stock',
      label: 'Tambah Stok Masuk',
      summary: 'Tambah Stok Masuk "NPK" sebesar +25 kg (50 kg -> 75 kg).',
      args: { itemId: 'inv-1', movementType: 'IN', quantityChange: 25 },
      createdAt: new Date().toISOString(),
    };
    const convDetail = {
      id: 'conv-data-1',
      ownerId: 'user-1',
      title: 'Siapkan Kebun Jeruk',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      context: {
        lastRecommendations: [],
        activeDrafts: [],
        pendingConfirmation: pending,
        pendingClarifications: [],
        userCorrections: [],
        updatedAt: new Date().toISOString(),
      },
      messages: [
        {
          id: 'm-user',
          conversationId: 'conv-data-1',
          role: 'USER' as const,
          content: 'Siapkan kebun jeruk baru dan tambah stok NPK 25 kg',
          createdAt: new Date().toISOString(),
        },
        {
          id: 'm-ai',
          conversationId: 'conv-data-1',
          role: 'ASSISTANT' as const,
          content: 'Kebun Jeruk Demo Putra berhasil disimpan. Mohon konfirmasi perubahan stok NPK.',
          metadata: {
            progressSteps: ['Memahami pertanyaan Anda', 'Membuat dan menyimpan kebun baru'],
            mutatedRecords: [
              {
                entityType: 'Orchard' as const,
                action: 'CREATED' as const,
                id: 'orchard-uuid-1234',
                label: 'Kebun Jeruk Demo Putra',
                details: 'Batu • CITRUS',
              },
            ],
            pendingConfirmation: pending,
          },
          createdAt: new Date().toISOString(),
        },
      ],
    };

    vi.mocked(apiClient.getAiConversations).mockResolvedValue([
      {
        id: 'conv-data-1',
        ownerId: 'user-1',
        title: 'Siapkan Kebun Jeruk',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        messageCount: 2,
        lastMessage: null,
      },
    ]);
    vi.mocked(apiClient.getAiConversation).mockResolvedValue(convDetail);
    vi.mocked(apiClient.sendAiChatMessage).mockResolvedValue({
      conversationId: 'conv-data-1',
      title: 'Siapkan Kebun Jeruk',
      model: 'server-hitl',
      userMessage: {
        id: 'm-user-2',
        conversationId: 'conv-data-1',
        role: 'USER',
        content: 'Ya, konfirmasi dan jalankan perubahan stok ini.',
        createdAt: new Date().toISOString(),
      },
      assistantMessage: {
        id: 'm-ai-2',
        conversationId: 'conv-data-1',
        role: 'ASSISTANT',
        content: 'Stok NPK berhasil diperbarui.',
        createdAt: new Date().toISOString(),
      },
      toolExecutions: [],
      createdDrafts: [],
      mutatedRecords: [
        {
          entityType: 'StockMovement',
          action: 'STOCK_ADJUSTED',
          id: 'mov-uuid-5678',
          label: 'NPK (+25 kg)',
          details: 'Saldo akhir: 75 kg • IN',
        },
      ],
      pendingConfirmation: null,
    });

    renderAiPage();

    fireEvent.click(await screen.findByText('Siapkan Kebun Jeruk'));

    await waitFor(() => {
      expect(screen.getByText(/ID: orchard-uuid-1234/i)).toBeTruthy();
    });
    expect(screen.getByText(/Membuat dan menyimpan kebun baru/i)).toBeTruthy();
    expect(screen.getByText(/Konfirmasi Diperlukan: Tambah Stok Masuk/i)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Konfirmasi & Jalankan/i }));

    await waitFor(() => {
      expect(apiClient.sendAiChatMessage).toHaveBeenCalledWith(
        'token-valid',
        expect.objectContaining({
          conversationId: 'conv-data-1',
          confirmPendingAction: true,
        }),
      );
    });
  });
});

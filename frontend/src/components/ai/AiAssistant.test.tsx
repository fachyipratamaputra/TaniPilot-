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

describe('Agrowana AI Unified Page & Helpers', () => {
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

  it('renders unified AI Agent Chat workspace WITHOUT separate Deteksi Tanaman tab and with inline photo/camera controls', async () => {
    renderAiPage();

    expect((await screen.findAllByText('AI Agent')).length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByRole('tab', { name: /Deteksi Tanaman/i })).toBeNull();
    expect(screen.queryByRole('tab', { name: /Chat AI/i })).toBeNull();
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(screen.getByRole('button', { name: /Ambil foto dengan kamera/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Unggah foto dari galeri/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Kirim pesan/i })).toBeTruthy();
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
  });

  it('integrates Gemini Vision photo upload with question and RAG references directly inside Chat AI', async () => {
    vi.mocked(apiClient.detectPlantImage).mockResolvedValue({
      detection: {
        id: 'det-vision-1',
        ownerId: 'user-1',
        blockId: null,
        storagePath: 'user-1/general/daun.jpg',
        mimeType: 'image/jpeg',
        suspectedIssue: 'Indikasi awal bercak daun',
        visualSymptoms: ['Bercak kecokelatan pada tepi daun'],
        followUpAdvice: 'Periksa kelembapan tajuk dan sanitasi daun jatuh.',
        confidenceScore: null,
        confidenceNote: 'Indikasi visual awal, bukan diagnosis pasti.',
        possibleCauses: ['Infeksi jamur awal'],
        limitations: 'Indikasi awal berbasis foto, bukan diagnosis pasti.',
        signedImageUrl: 'https://signed.example.test/daun.jpg',
        isSimulation: false,
        createdAt: new Date().toISOString(),
      },
      possibleCauses: ['Infeksi jamur awal'],
      limitations: 'Indikasi awal berbasis foto, bukan diagnosis pasti.',
      signedImageUrl: 'https://signed.example.test/daun.jpg',
      references: [
        {
          id: 'ref-1',
          title: 'Panduan Pengelolaan Bercak Daun',
          source: 'Basis Pengetahuan Agronomi',
          url: 'https://example.org/bercak-daun',
          documentId: 'doc-1',
          topic: 'Penyakit Daun',
          issueName: 'Bercak Daun',
          accessedAt: '2027-01-01T00:00:00.000Z',
          score: 0.9,
          matchedTerms: ['bercak'],
          limitations: 'Referensi umum.',
        },
      ],
    });
    vi.mocked(apiClient.sendAiChatMessage).mockResolvedValue({
      conversationId: 'conv-vision-1',
      title: 'Analisis Foto Daun',
      model: 'gemini-3.5-flash-lite',
      userMessage: {
        id: 'u-v1',
        conversationId: 'conv-vision-1',
        role: 'USER',
        content: 'Ini tanaman saya kenapa ya?',
        metadata: {
          contextRef: { detectionId: 'det-vision-1' },
        },
        createdAt: new Date().toISOString(),
      },
      assistantMessage: {
        id: 'a-v1',
        conversationId: 'conv-vision-1',
        role: 'ASSISTANT',
        content: 'Dari foto tampak indikasi awal bercak daun. Ini bukan diagnosis pasti.',
        metadata: {
          activeAnalysis: {
            detectionId: 'det-vision-1',
            suspectedIssue: 'Indikasi awal bercak daun',
            visualSymptoms: ['Bercak kecokelatan pada tepi daun'],
            possibleCauses: ['Infeksi jamur awal'],
            limitations: 'Indikasi awal berbasis foto, bukan diagnosis pasti.',
            sourceLabel: 'Analisis Foto Tanaman',
            recordedAt: new Date().toISOString(),
          },
        },
        createdAt: new Date().toISOString(),
      },
      toolExecutions: [],
      createdDrafts: [],
    });
    vi.mocked(apiClient.getAiConversation).mockResolvedValue({
      id: 'conv-vision-1',
      ownerId: 'user-1',
      title: 'Analisis Foto Daun',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      messages: [
        {
          id: 'u-v1',
          conversationId: 'conv-vision-1',
          role: 'USER',
          content: 'Ini tanaman saya kenapa ya?',
          metadata: {
            contextRef: { detectionId: 'det-vision-1' },
          },
          createdAt: new Date().toISOString(),
        },
        {
          id: 'a-v1',
          conversationId: 'conv-vision-1',
          role: 'ASSISTANT',
          content: 'Dari foto tampak indikasi awal bercak daun. Ini bukan diagnosis pasti.',
          metadata: {
            activeAnalysis: {
              detectionId: 'det-vision-1',
              suspectedIssue: 'Indikasi awal bercak daun',
              visualSymptoms: ['Bercak kecokelatan pada tepi daun'],
              possibleCauses: ['Infeksi jamur awal'],
              limitations: 'Indikasi awal berbasis foto, bukan diagnosis pasti.',
              sourceLabel: 'Analisis Foto Tanaman',
              recordedAt: new Date().toISOString(),
            },
          },
          createdAt: new Date().toISOString(),
        },
      ],
    });

    renderAiPage();

    expect((await screen.findAllByText('AI Agent')).length).toBeGreaterThanOrEqual(1);
    const galleryInput = screen.getByLabelText(/Input gambar galeri/i) as HTMLInputElement;
    const leafFile = new File(['fake-jpeg'], 'daun-jeruk.jpg', { type: 'image/jpeg' });
    fireEvent.change(galleryInput, { target: { files: [leafFile] } });

    expect(
      await screen.findByAltText(/Pratinjau foto tanaman/i, {}, { timeout: 4000 }),
    ).toBeTruthy();

    const questionInput = screen.getByLabelText(/Kolom pertanyaan AI Agent/i);
    fireEvent.change(questionInput, { target: { value: 'Ini tanaman saya kenapa ya?' } });
    fireEvent.click(screen.getByRole('button', { name: /Kirim pesan/i }));

    await waitFor(() => {
      expect(apiClient.detectPlantImage).toHaveBeenCalledWith(
        'token-valid',
        expect.objectContaining({
          fileName: 'daun-jeruk.jpg',
          notes: 'Ini tanaman saya kenapa ya?',
        }),
      );
      expect(apiClient.sendAiChatMessage).toHaveBeenCalledWith(
        'token-valid',
        expect.objectContaining({
          message: 'Ini tanaman saya kenapa ya?',
          contextRef: expect.objectContaining({
            detectionId: 'det-vision-1',
          }),
        }),
      );
    });

    expect(await screen.findByText(/Hasil Analisis Awal: Indikasi awal bercak daun/i)).toBeTruthy();
    expect(screen.getByText(/Panduan Pengelolaan Bercak Daun/i)).toBeTruthy();
    expect(screen.getByText(/Referensi Agronomi Terkait/i)).toBeTruthy();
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

  it('renders collapsible Agent activity evidence panel and approval link from real metadata', async () => {
    const convDetail = {
      id: 'conv-evidence-1',
      ownerId: 'user-1',
      title: 'Cek Penyiraman Jeruk',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      context: {
        lastRecommendations: [],
        activeDrafts: [],
        pendingClarifications: [],
        userCorrections: [],
        updatedAt: new Date().toISOString(),
      },
      messages: [
        {
          id: 'me-user',
          conversationId: 'conv-evidence-1',
          role: 'USER' as const,
          content: 'Apakah kebun jeruk saya perlu disiram hari ini?',
          createdAt: new Date().toISOString(),
        },
        {
          id: 'me-ai',
          conversationId: 'conv-evidence-1',
          role: 'ASSISTANT' as const,
          content: 'Saya telah memeriksa data kebun dan cuaca sebelum membuat draft.',
          metadata: {
            traceId: 'trace-12345678',
            model: 'gemini-3.5-flash-lite',
            iterationsUsed: 2,
            plan: {
              traceId: 'trace-12345678',
              intent: 'WEATHER_CHECK',
              complexity: 'MULTI_STEP' as const,
              knownContext: [],
              informationNeeds: ['Cuaca terkini'],
              steps: [
                {
                  id: 's1',
                  label: 'Memeriksa kondisi cuaca terkini',
                  reason: 'Menilai curah hujan sebelum penyiraman.',
                  suggestedTools: ['get_weather_data'],
                  required: true,
                },
              ],
              requiresHumanApprovalNotice: true,
            },
            toolExecutions: [
              {
                toolName: 'get_weather_data',
                args: {},
                ok: true,
                status: 'SUCCESS' as const,
                sourceLabel: 'Data Cuaca Terkini',
                durationMs: 142,
              },
            ],
            createdDrafts: [
              {
                id: 'draft-ev-1',
                ownerId: 'user-1',
                blockId: 'blk-1',
                inventoryItemId: null,
                doseRuleId: null,
                title: 'Penyiraman Pagi Blok A1',
                workType: 'OTHER_CARE' as const,
                scheduledAt: '2026-12-30T07:00:00Z',
                plannedQuantity: null,
                plannedUnit: null,
                recommendationReason: 'Kondisi kering dan tidak ada hujan.',
                limitations: null,
                generatedByAi: true,
                status: 'DRAFT' as const,
                isSimulation: false,
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
              },
            ],
          },
          createdAt: new Date().toISOString(),
        },
      ],
    };

    vi.mocked(apiClient.getAiConversations).mockResolvedValue([
      {
        id: 'conv-evidence-1',
        ownerId: 'user-1',
        title: 'Cek Penyiraman Jeruk',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        messageCount: 2,
        lastMessage: null,
      },
    ]);
    vi.mocked(apiClient.getAiConversation).mockResolvedValue(convDetail);

    renderAiPage();

    fireEvent.click(await screen.findByText('Cek Penyiraman Jeruk'));

    expect(await screen.findByText(/Aktivitas AI Agent/i)).toBeTruthy();
    expect(screen.getByText(/1 langkah/i)).toBeTruthy();
    expect(screen.getByText(/Mengambil informasi cuaca/i)).toBeTruthy();
    expect(screen.getByText('Selesai')).toBeTruthy();
    expect(screen.getByText(/Sumber: Data Cuaca Terkini/i)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Tinjau di Persetujuan/i })).toBeTruthy();

    const bodyText = document.body.textContent ?? '';
    expect(bodyText).not.toContain('get_weather_data');
    expect(bodyText).not.toContain('142 ms');
    expect(bodyText).not.toContain('gemini-3.5-flash-lite');
    expect(bodyText).not.toContain('trace-12345678');
    expect(bodyText).not.toContain('WEATHER_CHECK');
    expect(bodyText).not.toContain('Iterasi:');
  });

  it('redacts sensitive args/text and renders resultSummary without leaking secrets in evidence panel', async () => {
    const convDetail = {
      id: 'conv-sec-1',
      ownerId: 'user-1',
      title: 'Uji Sanitasi Bukti',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      context: {
        lastRecommendations: [],
        activeDrafts: [],
        pendingClarifications: [],
        userCorrections: [],
        updatedAt: new Date().toISOString(),
      },
      messages: [
        {
          id: 'ms-user',
          conversationId: 'conv-sec-1',
          role: 'USER' as const,
          content: 'Cek cuaca kebun jeruk',
          createdAt: new Date().toISOString(),
        },
        {
          id: 'ms-ai',
          conversationId: 'conv-sec-1',
          role: 'ASSISTANT' as const,
          content: 'Cuaca sudah diperiksa.',
          metadata: {
            toolExecutions: [
              {
                toolName: 'get_weather_data',
                args: {
                  orchardId: 'orchard-1',
                  apiKey: 'AIzaSySecretMustHide123456',
                  authorization: 'Bearer ultra-secret-jwt',
                  note: 'token=AIzaSyEmbeddedSecret99999 password=plainPwLeak!',
                },
                ok: true,
                status: 'SUCCESS' as const,
                sourceLabel: 'Data Cuaca Terkini',
                durationMs: 95,
                resultSummary:
                  'Cuaca open-meteo • Kebun A: 27 °C, hujan 0 mm (Bearer leak-check-token, Basic dXNlcjpwYXNzMTIz).',
                data: { secretRawPayload: 'RAW_DATA_MUST_NOT_RENDER' },
                thought: 'CHAIN_OF_THOUGHT_MUST_NOT_RENDER',
                thoughtSignature: 'THOUGHT_SIG_MUST_NOT_RENDER',
              } as never,
            ],
          },
          createdAt: new Date().toISOString(),
        },
      ],
    };

    vi.mocked(apiClient.getAiConversations).mockResolvedValue([
      {
        id: 'conv-sec-1',
        ownerId: 'user-1',
        title: 'Uji Sanitasi Bukti',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        messageCount: 2,
        lastMessage: null,
      },
    ]);
    vi.mocked(apiClient.getAiConversation).mockResolvedValue(convDetail);

    renderAiPage();

    fireEvent.click(await screen.findByText('Uji Sanitasi Bukti'));

    expect(await screen.findByText(/Aktivitas AI Agent/i)).toBeTruthy();
    expect(screen.getByText(/Cuaca open-meteo • Kebun A: 27 °C, hujan 0 mm/i)).toBeTruthy();

    const body = document.body.textContent ?? '';
    expect(body).not.toContain('AIzaSySecretMustHide123456');
    expect(body).not.toContain('ultra-secret-jwt');
    expect(body).not.toContain('AIzaSyEmbeddedSecret99999');
    expect(body).not.toContain('leak-check-token');
    expect(body).not.toContain('plainPwLeak');
    expect(body).not.toContain('dXNlcjpwYXNzMTIz');
    expect(body).not.toContain('RAW_DATA_MUST_NOT_RENDER');
    expect(body).not.toContain('CHAIN_OF_THOUGHT_MUST_NOT_RENDER');
    expect(body).not.toContain('THOUGHT_SIG_MUST_NOT_RENDER');
    expect(body).not.toContain('apiKey');
    expect(body).not.toContain('authorization');
    expect(body).not.toContain('get_weather_data');
    expect(body).not.toContain('95 ms');
    expect(body).toContain('Bearer [disembunyikan]');
    expect(body).toContain('Basic [disembunyikan]');
  });
});

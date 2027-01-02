import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AiChatProvider } from '../../contexts/AiChatContext';
import { AuthContext } from '../../contexts/auth-context';
import { DashboardPage } from '../../pages/DashboardPage';
import { apiClient } from '../../services/api';
import { FloatingAiAssistant } from './FloatingAiAssistant';

vi.mock('../../services/api', () => ({
  apiClient: {
    getDashboardOverview: vi.fn(),
    getBlocks: vi.fn(),
    getWorkSchedules: vi.fn(),
    getDetections: vi.fn(),
    getAiConversations: vi.fn(),
    getAiConversation: vi.fn(),
    sendAiChatMessage: vi.fn(),
    deleteAiConversation: vi.fn(),
    getWeatherForecast: vi.fn(),
    detectPlantImage: vi.fn(),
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

describe('Dashboard Cleanup & Global Floating AI Assistant', () => {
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
    vi.mocked(apiClient.getDashboardOverview).mockResolvedValue({
      dataSource: 'postgresql',
      connected: true,
      metrics: {
        orchardCount: 0,
        blockCount: 0,
        inventoryCount: 0,
        lowStockCount: 0,
        pendingApprovalCount: 0,
        activeScheduleCount: 0,
        lowStockItems: [],
        recentDetections: [],
        recentAuditLogs: [],
      },
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('renders clean professional Dashboard with NO simulation or backend technical panels', async () => {
    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <AuthContext.Provider value={mockAuthValue}>
          <AiChatProvider>
            <DashboardPage />
            <FloatingAiAssistant />
          </AiChatProvider>
        </AuthContext.Provider>
      </MemoryRouter>,
    );

    expect(await screen.findByRole('heading', { name: /Budi Santoso/i })).toBeTruthy();
    expect(screen.getByText('Jumlah Kebun')).toBeTruthy();
    expect(screen.getByText('Blok Perkebunan')).toBeTruthy();
    expect(screen.getByText('Jumlah Tanaman')).toBeTruthy();
    expect(screen.getByText('Ringkasan Stok Bahan')).toBeTruthy();
    expect(screen.getByText('Jadwal Pekerjaan Terdekat')).toBeTruthy();
    expect(screen.getByText('Deteksi Tanaman Terbaru')).toBeTruthy();

    // Ensure ALL simulation, dev stage, and technical backend labels are gone
    const text = (document.body.textContent ?? '').toLowerCase();
    const forbidden = [
      'fokus implementasi awal',
      'pratinjau fondasi',
      'data simulasi',
      'tahap 1',
      'tahap 2',
      'tahap 3',
      'status layanan backend api',
      'backend terhubung',
      'postgresql',
      'prisma',
      'supabase auth',
      'jwt guard',
      'gemini-3.5',
      'gemini api',
      'kebun jeruk simulasi batu',
      'jeruk keprok',
      'jeruk siam',
      'abamektin',
      'pending_approval',
      'pratinjau lokal',
      'mode pratinjau tahap 1',
    ];
    for (const phrase of forbidden) {
      expect(text).not.toContain(phrase);
    }

    // Floating robot mascot & speech bubble must be visible
    expect(screen.getByRole('button', { name: /Buka Agrowana AI Assistant/i })).toBeTruthy();
    expect(screen.getByText('AI Assistant')).toBeTruthy();
    expect(screen.getByText(/Halo! Saya Agrowana AI/i)).toBeTruthy();

    // Sidebar left menu keeps all operational menus intact without duplicate "Agrowana AI" item
    const menuEl = document.querySelector('ion-menu');
    expect(menuEl).toBeTruthy();
    const menuText = menuEl?.textContent ?? '';
    expect(menuText).toContain('Dashboard');
    expect(menuText).not.toContain('Agrowana AI');
    expect(menuText).toContain('Kebun & Blok');
    expect(menuText).toContain('Stok Bahan');
    expect(menuText).toContain('Aturan Dosis');
    expect(menuText).toContain('Jadwal Kerja');
    expect(menuText).toContain('Persetujuan');
    expect(menuText).toContain('Realisasi');
    expect(menuText).toContain('Laporan');

    // Dashboard green banner must NOT contain "Agrowana AI" or "Muat Ulang" buttons
    const heading = screen.getByRole('heading', { name: /Budi Santoso/i });
    const bannerText = (heading.closest('section')?.textContent ?? '').toLowerCase();
    expect(bannerText).not.toContain('agrowana ai');
    expect(bannerText).not.toContain('muat ulang');

    // Mobile bottom navigation bar is rendered for mobile/tablet only (hidden on desktop via lg:hidden)
    const mobileNav = screen.getByRole('navigation', { name: /Navigasi Utama Mobile/i });
    expect(mobileNav).toBeTruthy();
    expect(mobileNav.className).toContain('lg:hidden');
    expect(mobileNav.textContent).toContain('Home');
    expect(mobileNav.textContent).toContain('Kebun');
    expect(mobileNav.textContent).toContain('AI Agent');
    expect(mobileNav.textContent).toContain('Aktivitas');
    expect(mobileNav.textContent).toContain('Profil');
  });

  it('preserves user message and supports retrying after a transient 503 error in Floating AI Assistant', async () => {
    vi.mocked(apiClient.sendAiChatMessage)
      .mockRejectedValueOnce(new Error('Layanan asisten AI sedang sibuk karena tingginya permintaan (503).'))
      .mockResolvedValueOnce({
        conversationId: 'conv-retry-1',
        title: 'Daun jeruk menguning',
        model: 'gemini-3.5-flash-lite',
        userMessage: {
          id: 'u-r1',
          conversationId: 'conv-retry-1',
          role: 'USER',
          content: 'Apa penyebab daun jeruk menguning?',
          createdAt: new Date().toISOString(),
        },
        assistantMessage: {
          id: 'a-r1',
          conversationId: 'conv-retry-1',
          role: 'ASSISTANT',
          content: 'Daun jeruk menguning dapat dipicu defisiensi hara, drainase buruk, hama, atau HLB.',
          createdAt: new Date().toISOString(),
        },
        toolExecutions: [],
        createdDrafts: [],
      });
    vi.mocked(apiClient.getAiConversation).mockResolvedValue({
      id: 'conv-retry-1',
      ownerId: 'user-1',
      title: 'Daun jeruk menguning',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      messages: [
        {
          id: 'u-r1',
          conversationId: 'conv-retry-1',
          role: 'USER',
          content: 'Apa penyebab daun jeruk menguning?',
          createdAt: new Date().toISOString(),
        },
        {
          id: 'a-r1',
          conversationId: 'conv-retry-1',
          role: 'ASSISTANT',
          content: 'Daun jeruk menguning dapat dipicu defisiensi hara, drainase buruk, hama, atau HLB.',
          createdAt: new Date().toISOString(),
        },
      ],
    });

    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <AuthContext.Provider value={mockAuthValue}>
          <AiChatProvider>
            <FloatingAiAssistant />
          </AiChatProvider>
        </AuthContext.Provider>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Buka Agrowana AI Assistant/i }));
    const input = screen.getByPlaceholderText(/Tulis pesan untuk Agrowana AI/i) as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: 'Apa penyebab daun jeruk menguning?' } });
    fireEvent.click(screen.getByRole('button', { name: /Kirim pesan/i }));

    // Friendly error shown, raw 503 hidden, user text preserved, Retry button shown
    const errorEl = await screen.findByText(/Layanan asisten AI sedang sibuk/i);
    expect(errorEl.textContent).not.toContain('503');
    expect(input.value).toBe('Apa penyebab daun jeruk menguning?');

    fireEvent.click(screen.getByRole('button', { name: /Coba Lagi/i }));

    expect(
      await screen.findByText(/Daun jeruk menguning dapat dipicu defisiensi hara/i),
    ).toBeTruthy();
    expect(apiClient.sendAiChatMessage).toHaveBeenCalledTimes(2);
    expect(input.value).toBe('');
  });

  it('opens Floating AI Assistant panel and sends message through the shared backend AI client', async () => {
    vi.mocked(apiClient.sendAiChatMessage).mockResolvedValue({
      conversationId: 'conv-float-1',
      title: 'Cek kebun',
      model: 'gemini-3.5-flash-lite',
      userMessage: {
        id: 'u1',
        conversationId: 'conv-float-1',
        role: 'USER',
        content: 'Halo asisten',
        createdAt: new Date().toISOString(),
      },
      assistantMessage: {
        id: 'a1',
        conversationId: 'conv-float-1',
        role: 'ASSISTANT',
        content: 'Halo! Ada yang bisa saya bantu untuk kebun Anda?',
        createdAt: new Date().toISOString(),
      },
      toolExecutions: [],
      createdDrafts: [],
    });
    vi.mocked(apiClient.getAiConversation).mockResolvedValue({
      id: 'conv-float-1',
      ownerId: 'user-1',
      title: 'Cek kebun',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      messages: [
        {
          id: 'u1',
          conversationId: 'conv-float-1',
          role: 'USER',
          content: 'Halo asisten',
          createdAt: new Date().toISOString(),
        },
        {
          id: 'a1',
          conversationId: 'conv-float-1',
          role: 'ASSISTANT',
          content: 'Halo! Ada yang bisa saya bantu untuk kebun Anda?',
          createdAt: new Date().toISOString(),
        },
      ],
    });

    render(
      <MemoryRouter initialEntries={['/orchards']}>
        <AuthContext.Provider value={mockAuthValue}>
          <AiChatProvider>
            <FloatingAiAssistant />
          </AiChatProvider>
        </AuthContext.Provider>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Buka Agrowana AI Assistant/i }));
    expect(screen.getByLabelText(/Panel Percakapan Agrowana AI/i)).toBeTruthy();

    const input = screen.getByPlaceholderText(/Tulis pesan untuk Agrowana AI/i);
    fireEvent.change(input, { target: { value: 'Halo asisten' } });
    fireEvent.click(screen.getByRole('button', { name: /Kirim pesan/i }));

    await waitFor(() => {
      expect(apiClient.sendAiChatMessage).toHaveBeenCalledWith(
        'token-valid',
        expect.objectContaining({ message: 'Halo asisten' }),
      );
    });
    expect(await screen.findByText(/Ada yang bisa saya bantu untuk kebun Anda\?/i)).toBeTruthy();
    expect(document.body.textContent ?? '').not.toContain(
      'Terhubung dengan halaman Agrowana AI',
    );
    expect(screen.getByRole('button', { name: /Ambil foto dengan kamera/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Pilih gambar dari galeri/i })).toBeTruthy();
  });

  it('supports image preview, remove, validation, and real /ai/detect + chat integration in Floating AI Assistant', async () => {
    vi.mocked(apiClient.getBlocks).mockResolvedValue([
      {
        id: 'blk-1',
        ownerId: 'user-1',
        orchardId: 'orc-1',
        name: 'Blok A1',
        cropType: 'CITRUS',
        areaHa: 1.5,
        plantCount: 120,
        plantAgeMonths: 24,
        plantedAt: null,
        latitude: null,
        longitude: null,
        conditionNotes: null,
        isSimulation: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        orchard: {
          id: 'orc-1',
          name: 'Kebun Harapan',
          location: 'Batu, Jawa Timur',
          primaryCrop: 'CITRUS',
        },
      },
    ]);
    vi.mocked(apiClient.detectPlantImage).mockResolvedValue({
      detection: {
        id: 'det-99',
        ownerId: 'user-1',
        blockId: 'blk-1',
        storagePath: 'user-1/blk-1/leaf.jpg',
        mimeType: 'image/jpeg',
        suspectedIssue: 'Indikasi awal bercak daun',
        visualSymptoms: ['Bercak kuning kecil'],
        followUpAdvice: 'Periksa kelembapan daun secara langsung.',
        confidenceScore: null,
        confidenceNote: null,
        possibleCauses: ['Kelembapan tinggi'],
        limitations: 'Indikasi awal berbasis foto, bukan diagnosis pasti.',
        signedImageUrl: null,
        isSimulation: false,
        createdAt: new Date().toISOString(),
      },
      possibleCauses: ['Kelembapan tinggi'],
      limitations: 'Indikasi awal berbasis foto, bukan diagnosis pasti.',
      signedImageUrl: null,
    });
    vi.mocked(apiClient.sendAiChatMessage).mockResolvedValue({
      conversationId: 'conv-img-1',
      title: 'Pemeriksaan Daun Blok A1',
      model: 'gemini-3.5-flash-lite',
      userMessage: {
        id: 'u-img',
        conversationId: 'conv-img-1',
        role: 'USER',
        content: 'Tolong periksa kondisi daun tanaman ini.',
        metadata: {
          contextRef: { blockId: 'blk-1', blockName: 'Blok A1', detectionId: 'det-99' },
        },
        createdAt: new Date().toISOString(),
      },
      assistantMessage: {
        id: 'a-img',
        conversationId: 'conv-img-1',
        role: 'ASSISTANT',
        content: 'Terlihat indikasi awal bercak daun. Periksa kondisi langsung di lapangan.',
        metadata: {
          activeAnalysis: {
            detectionId: 'det-99',
            suspectedIssue: 'Indikasi awal bercak daun',
            visualSymptoms: ['Bercak kuning kecil'],
            possibleCauses: ['Kelembapan tinggi'],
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
      id: 'conv-img-1',
      ownerId: 'user-1',
      title: 'Pemeriksaan Daun Blok A1',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      messages: [
        {
          id: 'u-img',
          conversationId: 'conv-img-1',
          role: 'USER',
          content: 'Tolong periksa kondisi daun tanaman ini.',
          metadata: {
            contextRef: { blockId: 'blk-1', blockName: 'Blok A1', detectionId: 'det-99' },
          },
          createdAt: new Date().toISOString(),
        },
        {
          id: 'a-img',
          conversationId: 'conv-img-1',
          role: 'ASSISTANT',
          content: 'Terlihat indikasi awal bercak daun. Periksa kondisi langsung di lapangan.',
          metadata: {
            activeAnalysis: {
              detectionId: 'det-99',
              suspectedIssue: 'Indikasi awal bercak daun',
              visualSymptoms: ['Bercak kuning kecil'],
              possibleCauses: ['Kelembapan tinggi'],
              limitations: 'Indikasi awal berbasis foto, bukan diagnosis pasti.',
              sourceLabel: 'Analisis Foto Tanaman',
              recordedAt: new Date().toISOString(),
            },
          },
          createdAt: new Date().toISOString(),
        },
      ],
    });

    render(
      <MemoryRouter initialEntries={['/orchards']}>
        <AuthContext.Provider value={mockAuthValue}>
          <AiChatProvider>
            <FloatingAiAssistant />
          </AiChatProvider>
        </AuthContext.Provider>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Buka Agrowana AI Assistant/i }));
    const galleryInput = screen.getByLabelText(/Input gambar galeri/i) as HTMLInputElement;

    // 1. Reject unsupported file format
    const badFile = new File(['abc'], 'animasi.gif', { type: 'image/gif' });
    fireEvent.change(galleryInput, { target: { files: [badFile] } });
    expect(await screen.findByText(/Format gambar tidak didukung/i)).toBeTruthy();

    // 2. Reject oversized file (> 4 MB)
    const bigFile = new File([new Uint8Array(4 * 1024 * 1024 + 1)], 'besar.jpg', {
      type: 'image/jpeg',
    });
    fireEvent.change(galleryInput, { target: { files: [bigFile] } });
    expect(await screen.findByText(/Maksimal ukuran file adalah 4 MB/i)).toBeTruthy();

    // 2b. Accept file exactly 4 MB
    const exactLimitFile = new File([new Uint8Array(4 * 1024 * 1024)], 'pas4mb.jpg', {
      type: 'image/jpeg',
    });
    fireEvent.change(galleryInput, { target: { files: [exactLimitFile] } });
    expect(await screen.findByAltText(/Pratinjau gambar tanaman/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Hapus gambar/i }));
    expect(screen.queryByAltText(/Pratinjau gambar tanaman/i)).toBeNull();

    // 3. Accept valid file and show preview, then remove
    const goodFile = new File(['fake-jpeg-bytes'], 'daun.jpg', { type: 'image/jpeg' });
    fireEvent.change(galleryInput, { target: { files: [goodFile] } });
    expect(await screen.findByAltText(/Pratinjau gambar tanaman/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Hapus gambar/i }));
    expect(screen.queryByAltText(/Pratinjau gambar tanaman/i)).toBeNull();

    // 4. Attach valid file, explicitly select optional block + message, and send through /ai/detect -> /ai/chat
    fireEvent.change(galleryInput, { target: { files: [goodFile] } });
    expect(await screen.findByAltText(/Pratinjau gambar tanaman/i)).toBeTruthy();

    const blockSelect = await screen.findByLabelText(/Pilih blok kebun \(opsional\)/i);
    fireEvent.change(blockSelect, { target: { value: 'blk-1' } });

    const input = screen.getByPlaceholderText(/Tambahkan keterangan foto/i);
    fireEvent.change(input, { target: { value: 'Tolong periksa kondisi daun tanaman ini.' } });
    fireEvent.click(screen.getByRole('button', { name: /Kirim pesan/i }));

    await waitFor(() => {
      expect(apiClient.detectPlantImage).toHaveBeenCalledWith(
        'token-valid',
        expect.objectContaining({
          blockId: 'blk-1',
          fileName: 'daun.jpg',
          notes: 'Tolong periksa kondisi daun tanaman ini.',
        }),
      );
      expect(apiClient.sendAiChatMessage).toHaveBeenCalledWith(
        'token-valid',
        expect.objectContaining({
          message: 'Tolong periksa kondisi daun tanaman ini.',
          contextRef: expect.objectContaining({
            blockId: 'blk-1',
            detectionId: 'det-99',
          }),
        }),
      );
    });

    expect(await screen.findByText(/Indikasi Awal: Indikasi awal bercak daun/i)).toBeTruthy();
    expect(screen.getByText(/Foto Blok A1 terlampir/i)).toBeTruthy();
  });

  it('allows uploading and analyzing plant photo WITHOUT any orchard or block configured', async () => {
    vi.mocked(apiClient.getBlocks).mockResolvedValue([]);
    vi.mocked(apiClient.detectPlantImage).mockResolvedValue({
      detection: {
        id: 'det-standalone',
        ownerId: 'user-1',
        blockId: null,
        block: null,
        storagePath: 'user-1/general/leaf.jpg',
        mimeType: 'image/jpeg',
        suspectedIssue: 'Indikasi awal klorosis ringan',
        visualSymptoms: ['Tepi daun kekuningan'],
        followUpAdvice: 'Periksa kelembapan tanah dan pola simetri warna daun.',
        confidenceScore: null,
        confidenceNote: null,
        possibleCauses: ['Gangguan unsur hara'],
        limitations: 'Indikasi visual awal berbasis foto, bukan diagnosis pasti.',
        signedImageUrl: null,
        isSimulation: false,
        createdAt: new Date().toISOString(),
      },
      possibleCauses: ['Gangguan unsur hara'],
      limitations: 'Indikasi visual awal berbasis foto, bukan diagnosis pasti.',
      signedImageUrl: null,
    });
    vi.mocked(apiClient.sendAiChatMessage).mockResolvedValue({
      conversationId: 'conv-standalone',
      title: 'Cek Foto Tanaman',
      model: 'gemini-test',
      userMessage: {
        id: 'u-st',
        conversationId: 'conv-standalone',
        role: 'USER',
        content: 'Periksa daun ini.',
        metadata: { contextRef: { detectionId: 'det-standalone' } },
        createdAt: new Date().toISOString(),
      },
      assistantMessage: {
        id: 'a-st',
        conversationId: 'conv-standalone',
        role: 'ASSISTANT',
        content: 'Tampak indikasi klorosis ringan. Periksa pola simetri daun.',
        createdAt: new Date().toISOString(),
      },
      toolExecutions: [],
      createdDrafts: [],
    });
    vi.mocked(apiClient.getAiConversation).mockResolvedValue({
      id: 'conv-standalone',
      ownerId: 'user-1',
      title: 'Cek Foto Tanaman',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      messages: [
        {
          id: 'u-st',
          conversationId: 'conv-standalone',
          role: 'USER',
          content: 'Periksa daun ini.',
          metadata: { contextRef: { detectionId: 'det-standalone' } },
          createdAt: new Date().toISOString(),
        },
        {
          id: 'a-st',
          conversationId: 'conv-standalone',
          role: 'ASSISTANT',
          content: 'Tampak indikasi klorosis ringan. Periksa pola simetri daun.',
          createdAt: new Date().toISOString(),
        },
      ],
    });

    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <AuthContext.Provider value={mockAuthValue}>
          <AiChatProvider>
            <FloatingAiAssistant />
          </AiChatProvider>
        </AuthContext.Provider>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Buka Agrowana AI Assistant/i }));
    const galleryInput = screen.getByLabelText(/Input gambar galeri/i) as HTMLInputElement;
    const leafFile = new File(['jpeg-bytes'], 'daun-bebas.jpg', { type: 'image/jpeg' });
    fireEvent.change(galleryInput, { target: { files: [leafFile] } });

    expect(await screen.findByAltText(/Pratinjau gambar tanaman/i)).toBeTruthy();
    expect(document.body.textContent ?? '').not.toContain(
      'Tambahkan data kebun dan blok terlebih dahulu',
    );
    expect(screen.getByText(/Siap dianalisis langsung oleh Agrowana AI/i)).toBeTruthy();

    fireEvent.change(screen.getByPlaceholderText(/Tambahkan keterangan foto/i), {
      target: { value: 'Periksa daun ini.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Kirim pesan/i }));

    await waitFor(() => {
      expect(apiClient.detectPlantImage).toHaveBeenCalledWith(
        'token-valid',
        expect.objectContaining({
          blockId: undefined,
          fileName: 'daun-bebas.jpg',
          notes: 'Periksa daun ini.',
        }),
      );
      expect(apiClient.sendAiChatMessage).toHaveBeenCalledWith(
        'token-valid',
        expect.objectContaining({
          message: 'Periksa daun ini.',
          contextRef: expect.objectContaining({ detectionId: 'det-standalone' }),
        }),
      );
    });
  });

  it('hides Floating AI Assistant on /login route', () => {
    render(
      <MemoryRouter initialEntries={['/login']}>
        <AuthContext.Provider value={mockAuthValue}>
          <AiChatProvider>
            <FloatingAiAssistant />
          </AiChatProvider>
        </AuthContext.Provider>
      </MemoryRouter>,
    );

    expect(screen.queryByRole('button', { name: /Buka Agrowana AI Assistant/i })).toBeNull();
  });
});

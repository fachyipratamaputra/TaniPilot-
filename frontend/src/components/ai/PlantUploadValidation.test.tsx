import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AiChatProvider } from '../../contexts/AiChatContext';
import { AuthContext } from '../../contexts/auth-context';
import { AiAssistantPage } from '../../pages/AiAssistantPage';
import { DetectionsPage } from '../../pages/DetectionsPage';
import { apiClient } from '../../services/api';
import { capturePlantPhoto } from '../../utils/capacitor';
import { MAX_PLANT_IMAGE_SIZE_BYTES } from './aiUiHelpers';
import { PlantDetectionPanel } from './PlantDetectionPanel';

vi.mock('../../services/api', () => ({
  apiClient: {
    getAiConversations: vi.fn(),
    getAiConversation: vi.fn(),
    sendAiChatMessage: vi.fn(),
    deleteAiConversation: vi.fn(),
    getWorkSchedules: vi.fn(),
    getBlocks: vi.fn(),
    getDetections: vi.fn(),
    getHealth: vi.fn(),
    getWeatherForecast: vi.fn(),
    detectPlantImage: vi.fn(),
  },
}));

vi.mock('../../utils/capacitor', () => ({
  capturePlantPhoto: vi.fn(),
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

const mockBlock = {
  id: 'blk-1',
  ownerId: 'user-1',
  orchardId: 'orch-1',
  name: 'Blok A1',
  cropType: 'CITRUS' as const,
  areaHa: 1.5,
  plantCount: 250,
  plantAgeMonths: 36,
  plantedAt: '2021-01-01T00:00:00.000Z',
  latitude: null,
  longitude: null,
  conditionNotes: null,
  isSimulation: false,
  orchard: {
    id: 'orch-1',
    name: 'Kebun Jeruk Utama',
    location: 'Malang, Jawa Timur',
    primaryCrop: 'CITRUS' as const,
  },
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

const mockDetectionResponse = {
  detection: {
    id: 'det-1',
    ownerId: 'user-1',
    blockId: 'blk-1',
    storagePath: 'user-1/blk-1/leaf.jpg',
    mimeType: 'image/jpeg',
    suspectedIssue: 'Indikasi awal bercak daun',
    visualSymptoms: ['Bercak kuning ringan'],
    followUpAdvice: 'Periksa langsung bagian bawah daun.',
    confidenceScore: null,
    confidenceNote: 'Indikasi visual awal.',
    possibleCauses: ['Gangguan visual ringan'],
    limitations: 'Bukan diagnosis pasti.',
    signedImageUrl: 'https://signed.example.test/leaf.jpg',
    isSimulation: false,
    createdAt: new Date().toISOString(),
    block: { id: 'blk-1', name: 'Blok A1', cropType: 'CITRUS' as const },
  },
  possibleCauses: ['Gangguan visual ringan'],
  limitations: 'Bukan diagnosis pasti.',
  signedImageUrl: 'https://signed.example.test/leaf.jpg',
};

function makeOversizedJpegDataUrl(sizeBytes: number): string {
  const bytes = new Uint8Array(sizeBytes);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return `data:image/jpeg;base64,${btoa(binary)}`;
}

function getToastMessages(): string[] {
  return Array.from(document.body.querySelectorAll('ion-toast')).map(
    (el) => (el as unknown as { message?: string }).message ?? el.getAttribute('message') ?? '',
  );
}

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

describe('Plant image upload validation across all 3 frontend upload flows', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(apiClient.getAiConversations).mockResolvedValue([]);
    vi.mocked(apiClient.getWorkSchedules).mockResolvedValue([]);
    vi.mocked(apiClient.getBlocks).mockResolvedValue([mockBlock]);
    vi.mocked(apiClient.getDetections).mockResolvedValue([]);
    vi.mocked(apiClient.getHealth).mockResolvedValue(null as never);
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
    vi.mocked(apiClient.detectPlantImage).mockResolvedValue(mockDetectionResponse);
  });

  afterEach(() => {
    cleanup();
  });

  it('PlantDetectionPanel rejects invalid MIME, files > 4 MB, and oversized camera captures, while accepting exact 4 MB', async () => {
    const { container } = render(
      <MemoryRouter>
        <AuthContext.Provider value={mockAuthValue}>
          <PlantDetectionPanel />
        </AuthContext.Provider>
      </MemoryRouter>,
    );

    expect(await screen.findByText(/Unggah & Analisis Foto Tanaman/i)).toBeTruthy();
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    expect(fileInput).toBeTruthy();

    // 1. Reject unsupported MIME type
    const badMime = new File(['gif-bytes'], 'anim.gif', { type: 'image/gif' });
    fireEvent.change(fileInput, { target: { files: [badMime] } });
    expect((await screen.findAllByText(/Format gambar tidak didukung/i)).length).toBeGreaterThan(0);
    expect(apiClient.detectPlantImage).not.toHaveBeenCalled();

    // 2. Reject file > 4 MB
    const oversized = new File(
      [new Uint8Array(MAX_PLANT_IMAGE_SIZE_BYTES + 1)],
      'terlalu-besar.jpg',
      { type: 'image/jpeg' },
    );
    fireEvent.change(fileInput, { target: { files: [oversized] } });
    expect((await screen.findAllByText(/Maksimal ukuran file adalah 4 MB/i)).length).toBeGreaterThan(0);
    expect(apiClient.detectPlantImage).not.toHaveBeenCalled();

    // 3. Reject oversized camera capture before preview/upload
    vi.mocked(capturePlantPhoto).mockResolvedValueOnce({
      dataUrl: makeOversizedJpegDataUrl(MAX_PLANT_IMAGE_SIZE_BYTES + 1),
      format: 'jpeg',
      source: 'camera',
    });
    fireEvent.click(screen.getByText('Kamera'));
    await waitFor(() => {
      expect(screen.getAllByText(/Maksimal ukuran file adalah 4 MB/i).length).toBeGreaterThan(0);
    });
    expect(apiClient.detectPlantImage).not.toHaveBeenCalled();

    // 4. Accept exact 4 MB JPEG and upload via apiClient.detectPlantImage
    const exactLimit = new File([new Uint8Array(MAX_PLANT_IMAGE_SIZE_BYTES)], 'pas-4mb.jpg', {
      type: 'image/jpeg',
    });
    fireEvent.change(fileInput, { target: { files: [exactLimit] } });
    fireEvent.click(screen.getByText('Analisis Foto Tanaman'));
    await waitFor(() => {
      expect(apiClient.detectPlantImage).toHaveBeenCalledTimes(1);
    });
  });

  it('AiAssistantPage inline composer rejects invalid MIME and files > 4 MB, while accepting exact 4 MB JPEG', async () => {
    vi.mocked(apiClient.sendAiChatMessage).mockResolvedValue({
      conversationId: 'conv-val-1',
      title: 'Cek Foto',
      model: 'gemini-test',
      userMessage: {
        id: 'u-val',
        conversationId: 'conv-val-1',
        role: 'USER',
        content: 'Cek foto',
        createdAt: new Date().toISOString(),
      },
      assistantMessage: {
        id: 'a-val',
        conversationId: 'conv-val-1',
        role: 'ASSISTANT',
        content: 'Indikasi awal diterima.',
        createdAt: new Date().toISOString(),
      },
      toolExecutions: [],
      createdDrafts: [],
    });
    vi.mocked(apiClient.getAiConversation).mockResolvedValue({
      id: 'conv-val-1',
      ownerId: 'user-1',
      title: 'Cek Foto',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      messages: [],
    });

    render(
      <MemoryRouter initialEntries={['/ai-assistant']}>
        <AuthContext.Provider value={mockAuthValue}>
          <AiChatProvider>
            <AiAssistantPage />
          </AiChatProvider>
        </AuthContext.Provider>
      </MemoryRouter>,
    );

    expect((await screen.findAllByText('AI Agent')).length).toBeGreaterThan(0);
    const galleryInput = screen.getByLabelText(/Input gambar galeri/i) as HTMLInputElement;
    expect(galleryInput).toBeTruthy();

    // 1. Reject unsupported MIME type
    const badMime = new File(['gif-bytes'], 'anim.gif', { type: 'image/gif' });
    fireEvent.change(galleryInput, { target: { files: [badMime] } });
    expect(await screen.findByText(/Format gambar tidak didukung/i)).toBeTruthy();
    expect(apiClient.detectPlantImage).not.toHaveBeenCalled();

    // 2. Reject file > 4 MB
    const oversized = new File(
      [new Uint8Array(MAX_PLANT_IMAGE_SIZE_BYTES + 1)],
      'terlalu-besar.jpg',
      { type: 'image/jpeg' },
    );
    fireEvent.change(galleryInput, { target: { files: [oversized] } });
    expect(await screen.findByText(/Maksimal ukuran file adalah 4 MB/i)).toBeTruthy();
    expect(apiClient.detectPlantImage).not.toHaveBeenCalled();

    // 3. Accept exact 4 MB JPEG and upload via apiClient.detectPlantImage
    const exactLimit = new File([new Uint8Array(MAX_PLANT_IMAGE_SIZE_BYTES)], 'pas-4mb.jpg', {
      type: 'image/jpeg',
    });
    fireEvent.change(galleryInput, { target: { files: [exactLimit] } });
    expect(await screen.findByAltText(/Pratinjau foto tanaman/i)).toBeTruthy();

    const sendBtn = screen.getByRole('button', { name: /Kirim pesan/i }) as HTMLButtonElement;
    await waitFor(() => {
      expect(sendBtn.disabled).toBe(false);
    });
    fireEvent.click(sendBtn);
    await waitFor(() => {
      expect(apiClient.detectPlantImage).toHaveBeenCalledTimes(1);
    });
  });

  it('DetectionsPage rejects invalid MIME, files > 4 MB, and oversized camera captures, while accepting exact 4 MB', async () => {
    const { container } = render(
      <MemoryRouter>
        <AuthContext.Provider value={mockAuthValue}>
          <DetectionsPage />
        </AuthContext.Provider>
      </MemoryRouter>,
    );

    expect(await screen.findByText(/Unggah Foto Daun atau Buah/i)).toBeTruthy();
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    expect(fileInput).toBeTruthy();

    // 1. Reject unsupported MIME type
    const badMime = new File(['gif-bytes'], 'anim.gif', { type: 'image/gif' });
    fireEvent.change(fileInput, { target: { files: [badMime] } });
    await waitFor(() => {
      expect(
        getToastMessages().some((msg) => /Format gambar tidak didukung/i.test(msg)),
      ).toBe(true);
    });
    expect(apiClient.detectPlantImage).not.toHaveBeenCalled();

    // 2. Reject file > 4 MB
    const oversized = new File(
      [new Uint8Array(MAX_PLANT_IMAGE_SIZE_BYTES + 1)],
      'terlalu-besar.jpg',
      { type: 'image/jpeg' },
    );
    fireEvent.change(fileInput, { target: { files: [oversized] } });
    await waitFor(() => {
      expect(
        getToastMessages().some((msg) => /Maksimal ukuran file adalah 4 MB/i.test(msg)),
      ).toBe(true);
    });
    expect(apiClient.detectPlantImage).not.toHaveBeenCalled();

    // 3. Reject oversized camera capture
    vi.mocked(capturePlantPhoto).mockResolvedValueOnce({
      dataUrl: makeOversizedJpegDataUrl(MAX_PLANT_IMAGE_SIZE_BYTES + 1),
      format: 'jpeg',
      source: 'camera',
    });
    fireEvent.click(screen.getByText('Ambil Kamera'));
    await waitFor(() => {
      expect(
        getToastMessages().some((msg) => /Maksimal ukuran file adalah 4 MB/i.test(msg)),
      ).toBe(true);
    });
    expect(apiClient.detectPlantImage).not.toHaveBeenCalled();

    // 4. Accept exact 4 MB JPEG and upload via apiClient.detectPlantImage
    const exactLimit = new File([new Uint8Array(MAX_PLANT_IMAGE_SIZE_BYTES)], 'pas-4mb.jpg', {
      type: 'image/jpeg',
    });
    fireEvent.change(fileInput, { target: { files: [exactLimit] } });
    fireEvent.click(screen.getByText('Analisis Foto Tanaman'));
    await waitFor(() => {
      expect(apiClient.detectPlantImage).toHaveBeenCalledTimes(1);
    });
  });
});

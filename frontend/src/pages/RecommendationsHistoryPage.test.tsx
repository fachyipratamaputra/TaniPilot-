import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { ReactNode } from 'react';
import { AuthContext } from '../contexts/auth-context';
import { RecommendationsHistoryPage } from './RecommendationsHistoryPage';
import { apiClient } from '../services/api';
import type { RecommendationSession } from '../types';

vi.mock('../services/api', () => ({
  apiClient: {
    getRecommendations: vi.fn(),
    getRecommendation: vi.fn(),
    submitRecommendationFeedback: vi.fn(),
    getOrchards: vi.fn(),
    getBlocks: vi.fn(),
  },
}));

vi.mock('../layouts/MainLayout', () => ({
  MainLayout: ({ title, children }: { title: string; children: ReactNode }) => (
    <div><h1>{title}</h1>{children}</div>
  ),
}));

const authValue = {
  user: { id: 'owner-1', email: 'owner@example.test', fullName: 'Pengelola' },
  session: null,
  accessToken: 'authenticated-token',
  loading: false,
  supabaseConfigured: true,
  signIn: vi.fn(),
  signUp: vi.fn(),
  signOut: vi.fn(),
  resetPassword: vi.fn(),
};

const session: RecommendationSession = {
  id: 'recommendation-1',
  orchardId: 'orchard-1',
  blockId: 'block-1',
  status: 'WAITING_FEEDBACK',
  context: {
    weatherSource: 'bmkg',
    weatherFetchedAt: '2026-04-01T10:00:00.000Z',
    symptoms: [],
    referenceIds: [],
    careRuleIds: [],
    diseasePrediction: null,
  },
  initialRecommendation: {
    summary: 'Periksa kelembapan tanah sebelum penyiraman.',
    irrigation: 'Siram bila tanah kering.',
    fertilization: null,
    disease: null,
  },
  initialAt: '2026-04-01T10:00:00.000Z',
  feedback: null,
  feedbackAt: null,
  finalRecommendation: null,
  finalizedAt: null,
  isSimulation: false,
  createdAt: '2026-04-01T10:00:00.000Z',
  updatedAt: '2026-04-01T10:00:00.000Z',
};

describe('RecommendationsHistoryPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(apiClient.getRecommendations).mockResolvedValue([session]);
    vi.mocked(apiClient.getRecommendation).mockResolvedValue(session);
    vi.mocked(apiClient.getOrchards).mockResolvedValue([
      {
        id: 'orchard-1',
        ownerId: 'owner-1',
        name: 'Kebun Uji',
        location: 'Batu',
        latitude: null,
        longitude: null,
        totalAreaHa: 1,
        primaryCrop: 'CITRUS',
        conditionNotes: null,
        isSimulation: false,
        createdAt: '',
        updatedAt: '',
      },
    ]);
    vi.mocked(apiClient.getBlocks).mockResolvedValue([
      {
        id: 'block-1',
        ownerId: 'owner-1',
        orchardId: 'orchard-1',
        name: 'Blok Utara',
        areaHa: 1,
        cropType: 'CITRUS',
        plantCount: null,
        plantAgeMonths: null,
        plantedAt: null,
        latitude: null,
        longitude: null,
        conditionNotes: null,
        isSimulation: false,
        createdAt: '',
        updatedAt: '',
      },
    ]);
  });

  afterEach(cleanup);

  it('renders only saved recommendations returned by the authenticated API', async () => {
    const { container } = render(
      <MemoryRouter initialEntries={['/recommendations']}>
        <AuthContext.Provider value={authValue}>
          <Routes>
            <Route path="/recommendations" element={<RecommendationsHistoryPage />} />
          </Routes>
        </AuthContext.Provider>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Periksa kelembapan tanah sebelum penyiraman.')).toBeTruthy();
    expect(screen.getByText('Kebun Uji · Blok Utara')).toBeTruthy();
    expect(screen.getByText(/Jeruk/)).toBeTruthy();
    expect(screen.getByText('Menunggu masukan (WAITING_FEEDBACK)')).toBeTruthy();
    expect(container.querySelector('ion-icon')).toBeTruthy();
    expect(apiClient.getRecommendations).toHaveBeenCalledWith('authenticated-token', undefined);

    fireEvent.change(screen.getByLabelText('Filter kebun'), {
      target: { value: 'orchard-1' },
    });
    await waitFor(() =>
      expect(apiClient.getRecommendations).toHaveBeenLastCalledWith(
        'authenticated-token',
        'orchard-1',
      ),
    );
  });

  it('loads the backend detail route without changing the saved recommendation', async () => {
    const completedSession: RecommendationSession = {
      ...session,
      status: 'COMPLETED',
      context: {
        ...session.context,
        symptoms: ['bercak daun'],
        referenceIds: ['citrus-greasy-spot-eppo'],
        careRuleIds: ['rule-1'],
      },
      feedback: {
        type: 'CORRECTION',
        note: 'Tanah di kebun masih kering.',
      },
      feedbackAt: '2026-04-01T12:00:00.000Z',
      finalRecommendation: {
        summary: 'Lakukan penyiraman ringan sore ini.',
        irrigation: 'Siram secukupnya.',
        fertilization: null,
        disease: null,
      },
      finalizedAt: '2026-04-01T12:05:00.000Z',
    };
    vi.mocked(apiClient.getRecommendation).mockResolvedValue(completedSession);

    render(
      <MemoryRouter initialEntries={['/recommendations/recommendation-1']}>
        <AuthContext.Provider value={authValue}>
          <Routes>
            <Route path="/recommendations/:id" element={<RecommendationsHistoryPage />} />
          </Routes>
        </AuthContext.Provider>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Rekomendasi awal')).toBeTruthy();
    expect(screen.getByText('Selesai (COMPLETED)')).toBeTruthy();
    expect(screen.getByText(/Cuaca saat dibuat: bmkg/)).toBeTruthy();
    expect(screen.getByText(/bercak daun/)).toBeTruthy();
    expect(screen.getByText(/citrus-greasy-spot-eppo/)).toBeTruthy();
    expect(screen.getByText(/rule-1/)).toBeTruthy();
    expect(screen.getByText('Tanah di kebun masih kering.')).toBeTruthy();
    expect(screen.getByText('Rekomendasi akhir setelah masukan')).toBeTruthy();
    expect(screen.getByText('Lakukan penyiraman ringan sore ini.')).toBeTruthy();
    expect(apiClient.getRecommendation).toHaveBeenCalledWith(
      'authenticated-token',
      'recommendation-1',
    );
  });

  it('shows honest empty state without dummy items and keeps recommendations visible if metadata fails', async () => {
    vi.mocked(apiClient.getRecommendations).mockResolvedValue([]);
    render(
      <MemoryRouter initialEntries={['/recommendations']}>
        <AuthContext.Provider value={authValue}>
          <Routes>
            <Route path="/recommendations" element={<RecommendationsHistoryPage />} />
          </Routes>
        </AuthContext.Provider>
      </MemoryRouter>,
    );
    expect(await screen.findByText(/Belum ada rekomendasi tersimpan di akun ini/)).toBeTruthy();

    cleanup();
    vi.mocked(apiClient.getRecommendations).mockResolvedValue([session]);
    vi.mocked(apiClient.getOrchards).mockRejectedValue(new Error('Orchards down'));
    render(
      <MemoryRouter initialEntries={['/recommendations']}>
        <AuthContext.Provider value={authValue}>
          <Routes>
            <Route path="/recommendations" element={<RecommendationsHistoryPage />} />
          </Routes>
        </AuthContext.Provider>
      </MemoryRouter>,
    );
    expect(await screen.findByText('Periksa kelembapan tanah sebelum penyiraman.')).toBeTruthy();
    expect(screen.getByText(/data kebun gagal dimuat/)).toBeTruthy();
  });

  it('allows submitting CONFIRM or CORRECTION feedback for WAITING_FEEDBACK recommendation', async () => {
    vi.mocked(apiClient.getRecommendation).mockResolvedValue(session);
    vi.mocked(apiClient.submitRecommendationFeedback).mockResolvedValue({
      replayed: false,
      session: {
        ...session,
        status: 'FEEDBACK_RECEIVED',
        feedback: { type: 'CORRECTION', note: 'Tanah masih lembap pagi ini.' },
        feedbackAt: '2026-04-02T08:00:00.000Z',
      },
    });

    render(
      <MemoryRouter initialEntries={['/recommendations/recommendation-1']}>
        <AuthContext.Provider value={authValue}>
          <Routes>
            <Route path="/recommendations/:id" element={<RecommendationsHistoryPage />} />
          </Routes>
        </AuthContext.Provider>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Kirim masukan kondisi lapangan')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Koreksi kondisi' }));
    fireEvent.click(screen.getByRole('button', { name: 'Kirim masukan' }));
    expect(await screen.findByText(/wajib diisi untuk koreksi/i)).toBeTruthy();

    fireEvent.change(screen.getByLabelText(/Catatan lapangan/i), {
      target: { value: 'Tanah masih lembap pagi ini.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Kirim masukan' }));

    await waitFor(() =>
      expect(apiClient.submitRecommendationFeedback).toHaveBeenCalledWith(
        'authenticated-token',
        'recommendation-1',
        expect.objectContaining({
          type: 'CORRECTION',
          note: 'Tanah masih lembap pagi ini.',
        }),
      ),
    );
    expect(await screen.findByText('Masukan diterima (FEEDBACK_RECEIVED)')).toBeTruthy();
    expect(screen.getByText('Tanah masih lembap pagi ini.')).toBeTruthy();
  });
});

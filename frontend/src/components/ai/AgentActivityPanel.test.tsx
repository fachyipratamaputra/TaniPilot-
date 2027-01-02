import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthContext } from '../../contexts/auth-context';
import { MainLayout } from '../../layouts/MainLayout';
import { AgentActivityPanel } from './AgentActivityPanel';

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

const mockAuth = {
  user: { id: 'user-1', email: 'pengelola@tanipilot.test', fullName: 'Budi Santoso' },
  session: null,
  accessToken: 'token-valid',
  loading: false,
  supabaseConfigured: true,
  signIn: async () => ({ error: null }),
  signUp: async () => ({ error: null, needsEmailConfirmation: false }),
  signOut: async () => undefined,
  resetPassword: async () => ({ error: null }),
};

describe('AgentActivityPanel & Sidebar AI Navigation', () => {
  afterEach(() => {
    cleanup();
  });

  it('renders successful farmer-friendly activities without internal technical metadata', () => {
    render(
      <AgentActivityPanel
        defaultOpen
        toolExecutions={[
          {
            toolName: 'get_orchard_data',
            args: { ownerId: 'internal-uid-secret' },
            ok: true,
            status: 'SUCCESS',
            sourceLabel: 'Data Kebun Anda',
            durationMs: 42,
            resultSummary: 'Ditemukan 1 kebun aktif.',
          },
          {
            toolName: 'get_weather_data',
            args: { orchardId: 'orch-1' },
            ok: true,
            status: 'SUCCESS',
            sourceLabel: 'Open-Meteo',
            durationMs: 120,
            resultSummary: 'Cerah berawan, suhu 28 °C, curah hujan 0 mm.',
          },
          {
            toolName: 'retrieve_agricultural_knowledge',
            args: { query: 'penyiraman jeruk' },
            ok: true,
            status: 'SUCCESS',
            sourceLabel: 'Referensi Pertanian Jeruk',
            durationMs: 65,
            resultSummary: 'Ditemukan 2 panduan penyiraman jeruk.',
          },
        ]}
      />,
    );

    expect(screen.getByText('Aktivitas AI Agent')).toBeTruthy();
    expect(screen.getByText('3 langkah')).toBeTruthy();
    expect(screen.getByText('Memeriksa data kebun')).toBeTruthy();
    expect(screen.getByText('Mengambil informasi cuaca')).toBeTruthy();
    expect(screen.getByText('Mencari referensi pertanian')).toBeTruthy();
    expect(screen.getByText('Sumber: Open-Meteo')).toBeTruthy();
    expect(screen.getAllByText('Selesai').length).toBe(3);

    const text = document.body.textContent ?? '';
    expect(text).not.toContain('get_orchard_data');
    expect(text).not.toContain('get_weather_data');
    expect(text).not.toContain('retrieve_agricultural_knowledge');
    expect(text).not.toContain('42 ms');
    expect(text).not.toContain('internal-uid-secret');
    expect(text).not.toContain('SUCCESS');
  });

  it('renders failed, blocked, confirmation-required, and unavailable tool states safely', () => {
    render(
      <AgentActivityPanel
        defaultOpen
        toolExecutions={[
          {
            toolName: 'get_weather_data',
            args: {},
            ok: false,
            status: 'ERROR',
            sourceLabel: 'WeatherService',
            error:
              'TypeError: timeout at WeatherService.fetch (weather.service.ts:44:12) GEMINI_API_KEY=AIzaSyLeak',
            resultSummary: 'Do not show misleading success summary on error',
          },
          {
            toolName: 'retrieve_agricultural_knowledge',
            args: {},
            ok: false,
            status: 'NOT_INTEGRATED',
            sourceLabel: 'Basis Pengetahuan',
          },
          {
            toolName: 'create_draft_work_plan',
            args: {},
            ok: false,
            status: 'BLOCKED',
          },
          {
            toolName: 'adjust_inventory_stock',
            args: {},
            ok: false,
            status: 'CONFIRMATION_REQUIRED',
            resultSummary: 'Menunggu konfirmasi pengelola untuk perubahan stok NPK.',
          },
        ]}
      />,
    );

    expect(screen.getByText('Belum dapat dilakukan')).toBeTruthy();
    expect(screen.getByText('Belum tersedia')).toBeTruthy();
    expect(screen.getByText('Memerlukan informasi tambahan')).toBeTruthy();
    expect(screen.getByText('Menunggu konfirmasi Anda')).toBeTruthy();
    expect(screen.getByText(/Layanan ini belum tersedia saat ini/i)).toBeTruthy();
    expect(screen.queryByText(/Do not show misleading success summary/i)).toBeNull();

    const text = document.body.textContent ?? '';
    expect(text).not.toContain('WeatherService');
    expect(text).not.toContain('weather.service.ts');
    expect(text).not.toContain('AIzaSyLeak');
    expect(text).not.toContain('GEMINI_API_KEY');
    expect(text).not.toContain('NOT_INTEGRATED');
  });

  it('shows processing state while agent is running', () => {
    render(
      <AgentActivityPanel
        isProcessing
        processingLabel="Memeriksa data kebun yang relevan..."
      />,
    );

    expect(screen.getByText('Aktivitas AI Agent')).toBeTruthy();
    expect(screen.getByText('Sedang diproses')).toBeTruthy();
    expect(screen.getByText('Memeriksa data kebun yang relevan...')).toBeTruthy();
  });

  it('shows clear empty state when requested and hides when idle without evidence', () => {
    const { unmount } = render(<AgentActivityPanel toolExecutions={[]} />);
    expect(screen.queryByText('Aktivitas AI Agent')).toBeNull();
    unmount();

    render(<AgentActivityPanel toolExecutions={[]} defaultOpen showEmptyState />);
    expect(screen.getByText('Belum ada aktivitas')).toBeTruthy();
    expect(
      screen.getByText(/Belum ada aktivitas pemeriksaan data untuk jawaban ini/i),
    ).toBeTruthy();
  });

  it.each(['/ai', '/ai-assistant'])('does not render duplicate Agrowana AI drawer item on %s', (path) => {
    render(
      <MemoryRouter initialEntries={[path]}>
        <AuthContext.Provider value={mockAuth}>
          <MainLayout title="AI Agent">
            <div>Konten</div>
          </MainLayout>
        </AuthContext.Provider>
      </MemoryRouter>,
    );

    const menuItems = Array.from(document.querySelectorAll('ion-menu ion-item'));
    const aiItem = menuItems.find((el) => el.textContent?.includes('Agrowana AI'));
    expect(aiItem).toBeUndefined();
    expect(screen.getByRole('navigation', { name: /Navigasi Utama Mobile/i }).textContent).toContain(
      'AI Agent',
    );
  });

  it('shows BMKG, fallback, and comparison weather activity labels accurately', () => {
    render(
      <AgentActivityPanel
        defaultOpen
        toolExecutions={[
          {
            toolName: 'get_weather_data',
            args: { provider: 'bmkg' },
            ok: true,
            status: 'SUCCESS',
            resultSummary: 'Cuaca bmkg • Gambir: Berawan, 26 °C • rilis 2026-12-29 12:00:00.',
          },
          {
            toolName: 'get_weather_data',
            args: { provider: 'bmkg' },
            ok: true,
            status: 'SUCCESS',
            resultSummary: 'Cuaca open-meteo [fallback] • Batu: Hujan ringan, 21 °C.',
          },
          {
            toolName: 'get_weather_data',
            args: { compareProviders: true },
            ok: true,
            status: 'SUCCESS',
            resultSummary:
              'Cuaca bmkg • Gambir: Berawan, 26 °C • perbandingan: bmkg vs open-meteo.',
          },
        ]}
      />,
    );

    expect(screen.getByText('Mengambil data cuaca BMKG')).toBeTruthy();
    expect(screen.getByText('Menggunakan provider alternatif Open-Meteo')).toBeTruthy();
    expect(screen.getByText('Membandingkan data cuaca BMKG dan Open-Meteo')).toBeTruthy();
    expect(screen.getByText(/Sumber: BMKG$/i)).toBeTruthy();
    expect(screen.getByText(/Sumber: Open-Meteo \(alternatif\)/i)).toBeTruthy();
    expect(screen.getByText(/Sumber: BMKG & Open-Meteo/i)).toBeTruthy();
  });
});

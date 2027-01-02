import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthContext } from '../contexts/auth-context';
import { LoginPage } from './LoginPage';
import { ProfilePage } from './ProfilePage';
import { apiClient } from '../services/api';

vi.mock('../services/api', () => ({
  apiClient: {
    getProfile: vi.fn(),
    updateProfile: vi.fn(),
  },
}));

vi.mock('../layouts/MainLayout', () => ({
  MainLayout: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
}));

const baseAuth = {
  user: null,
  session: null,
  accessToken: null,
  loading: false,
  initError: null,
  retryInit: vi.fn(),
  isDemo: false,
  supabaseConfigured: true,
  signIn: vi.fn().mockResolvedValue({ error: null }),
  signInDemo: vi.fn().mockResolvedValue({ error: null }),
  resetDemoData: vi.fn().mockResolvedValue({ error: null }),
  signUp: vi.fn().mockResolvedValue({ error: null, needsEmailConfirmation: true }),
  resetPassword: vi.fn().mockResolvedValue({ error: null }),
  signOut: vi.fn().mockResolvedValue(undefined),
};

describe('Demo Mode UI (LoginPage & ProfilePage)', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('allows one-click demo login without email or password and navigates to dashboard', async () => {
    const signInDemo = vi.fn().mockResolvedValue({ error: null });
    render(
      <MemoryRouter initialEntries={['/login']}>
        <AuthContext.Provider value={{ ...baseAuth, signInDemo }}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/dashboard" element={<div>Halaman Dashboard Demo</div>} />
          </Routes>
        </AuthContext.Provider>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Masuk sebagai Demo/i }));
    await waitFor(() => expect(signInDemo).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('Halaman Dashboard Demo')).toBeTruthy();
  });

  it('shows a clear error message when demo login fails on the backend', async () => {
    const signInDemo = vi
      .fn()
      .mockResolvedValue({ error: 'Mode demo belum diaktifkan pada server.' });
    render(
      <MemoryRouter initialEntries={['/login']}>
        <AuthContext.Provider value={{ ...baseAuth, signInDemo }}>
          <LoginPage />
        </AuthContext.Provider>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Masuk sebagai Demo/i }));
    expect(await screen.findByText('Mode demo belum diaktifkan pada server.')).toBeTruthy();
  });

  it('shows Mode Demo controls only when isDemo is true on ProfilePage', async () => {
    vi.mocked(apiClient.getProfile).mockResolvedValue({
      id: 'demo-id',
      email: 'panitia-demo@agrowana.test',
      fullName: 'Panitia Demo',
      phone: null,
      role: 'ORCHARD_MANAGER',
      avatarUrl: null,
      preferences: null,
      createdAt: '',
      updatedAt: '',
    });

    const resetDemoData = vi.fn().mockResolvedValue({ error: null });
    const signOut = vi.fn().mockResolvedValue(undefined);
    render(
      <MemoryRouter initialEntries={['/profile']}>
        <AuthContext.Provider
          value={{
            ...baseAuth,
            isDemo: true,
            accessToken: 'demo-token',
            user: { id: 'demo-id', email: 'panitia-demo@agrowana.test', fullName: 'Panitia Demo' },
            resetDemoData,
            signOut,
          }}
        >
          <Routes>
            <Route path="/profile" element={<ProfilePage />} />
            <Route path="/login" element={<div>Kembali ke Login</div>} />
          </Routes>
        </AuthContext.Provider>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Mode Demo Aktif')).toBeTruthy();
    expect(screen.getByText(/akun Demo dapat digunakan beberapa panitia/i)).toBeTruthy();

    fireEvent.click(screen.getByText('Mulai ulang data demo'));
    expect(await screen.findByRole('alertdialog', { name: /Konfirmasi mulai ulang data demo/i })).toBeTruthy();
    expect(resetDemoData).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText('Batal'));
    expect(resetDemoData).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText('Mulai ulang data demo'));
    fireEvent.click(await screen.findByText('Ya, mulai ulang'));
    await waitFor(() => expect(resetDemoData).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByText('Keluar dari Mode Demo'));
    await waitFor(() => expect(signOut).toHaveBeenCalledTimes(1));
  });

  it('maps 404, rate-limit, and network demo login errors to clear Indonesian messages', async () => {
    const signInDemo = vi
      .fn()
      .mockResolvedValueOnce({ error: 'Permintaan ke server gagal (404).' })
      .mockResolvedValueOnce({ error: 'Too many requests' })
      .mockResolvedValueOnce({ error: 'Failed to fetch' });
    render(
      <MemoryRouter initialEntries={['/login']}>
        <AuthContext.Provider value={{ ...baseAuth, signInDemo }}>
          <LoginPage />
        </AuthContext.Provider>
      </MemoryRouter>,
    );

    const demoBtn = screen.getByRole('button', { name: /Masuk sebagai Demo/i });
    fireEvent.click(demoBtn);
    expect(await screen.findByText(/Endpoint Mode Demo belum tersedia/i)).toBeTruthy();

    fireEvent.click(demoBtn);
    expect(await screen.findByText(/Terlalu banyak percobaan masuk/i)).toBeTruthy();

    fireEvent.click(demoBtn);
    expect(await screen.findByText(/Tidak dapat terhubung ke server kebun/i)).toBeTruthy();
  });
});

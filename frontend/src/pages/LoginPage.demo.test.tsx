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

  it('maps 404, rate-limit, timeout, network, 401/403, 5xx, and session errors to distinct Indonesian messages', async () => {
    const signInDemo = vi
      .fn()
      .mockResolvedValueOnce({ error: 'Permintaan ke server gagal (404).' })
      .mockResolvedValueOnce({ error: 'Too many requests' })
      .mockResolvedValueOnce({
        error: 'Permintaan ke server kebun melebihi batas waktu. Periksa koneksi internet Anda lalu coba lagi.',
      })
      .mockResolvedValueOnce({ error: 'Failed to fetch' })
      .mockResolvedValueOnce({ error: 'Permintaan ke server gagal (401).' })
      .mockResolvedValueOnce({ error: 'Permintaan ke server gagal (503).' })
      .mockResolvedValueOnce({ error: 'Proses pembentukan sesi login gagal. Silakan coba lagi.' });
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
    const timeoutMsg = await screen.findByText(/membutuhkan waktu terlalu lama/i);
    expect(timeoutMsg.textContent).not.toMatch(/Tidak dapat terhubung ke server kebun/i);

    fireEvent.click(demoBtn);
    const networkMsg = await screen.findByText(/Tidak dapat terhubung ke server kebun/i);
    expect(networkMsg.textContent).not.toMatch(/membutuhkan waktu terlalu lama/i);

    fireEvent.click(demoBtn);
    expect(await screen.findByText(/Autentikasi atau akses ditolak/i)).toBeTruthy();

    fireEvent.click(demoBtn);
    expect(await screen.findByText(/Server sedang mengalami gangguan sementara/i)).toBeTruthy();

    fireEvent.click(demoBtn);
    expect(await screen.findByText(/Proses pembentukan sesi login gagal/i)).toBeTruthy();
  });

  it('keeps normal email/password login working alongside demo login', async () => {
    const signIn = vi.fn().mockResolvedValue({ error: null });
    render(
      <MemoryRouter initialEntries={['/login']}>
        <AuthContext.Provider value={{ ...baseAuth, signIn }}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/dashboard" element={<div>Halaman Dashboard Biasa</div>} />
          </Routes>
        </AuthContext.Provider>
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'pengelola@kebun.id' } });
    fireEvent.change(screen.getByLabelText('Kata Sandi'), { target: { value: 'Rahasia123!' } });
    fireEvent.click(screen.getByRole('button', { name: /Masuk ke Agrowana/i }));
    await waitFor(() => expect(signIn).toHaveBeenCalledWith('pengelola@kebun.id', 'Rahasia123!'));
    expect(await screen.findByText('Halaman Dashboard Biasa')).toBeTruthy();
  });
});

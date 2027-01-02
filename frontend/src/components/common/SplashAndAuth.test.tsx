import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthContext } from '../../contexts/auth-context';
import { ForgotPasswordPage } from '../../pages/ForgotPasswordPage';
import { LoginPage } from '../../pages/LoginPage';
import { OnboardingPage } from '../../pages/OnboardingPage';
import { RegisterPage } from '../../pages/RegisterPage';
import { MobileBottomNav } from '../navigation/MobileBottomNav';
import { SplashScreen } from './SplashScreen';
import { AgrowanaLogo } from './AgrowanaLogo';
import agrowanaLogo from '../../assets/branding/agrowana-logo.png';

const baseAuth = {
  user: null,
  session: null,
  accessToken: null,
  loading: false,
  initError: null,
  retryInit: vi.fn(),
  supabaseConfigured: true,
  signIn: vi.fn().mockResolvedValue({ error: null }),
  signUp: vi.fn().mockResolvedValue({ error: null, needsEmailConfirmation: true }),
  resetPassword: vi.fn().mockResolvedValue({ error: null }),
  signOut: vi.fn().mockResolvedValue(undefined),
};

describe('Splash Screen, Logo, Onboarding, Auth & Mobile Navigation', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('renders SplashScreen with Agrowana branding, copy, and animated loading dots', () => {
    render(<SplashScreen />);
    expect(screen.getByText('AGROWANA')).toBeTruthy();
    expect(screen.getByText('Menyiapkan Agrowana Anda')).toBeTruthy();
    expect(
      screen.getByText('Sebentar, Agrowana sedang menyiapkan workspace perkebunan Anda.'),
    ).toBeTruthy();
    expect(screen.getByLabelText('Memuat aplikasi')).toBeTruthy();
  });

  it('renders SplashScreen error state with retry action when init fails', () => {
    const onRetry = vi.fn();
    render(<SplashScreen error="Koneksi bermasalah" onRetry={onRetry} />);
    expect(screen.getByText('Gagal Menyiapkan Aplikasi')).toBeTruthy();
    expect(screen.getByText('Koneksi bermasalah')).toBeTruthy();
    fireEvent.click(screen.getByText('Coba Lagi'));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('uses the same Agrowana logo asset and does not substitute a different logo', () => {
    render(<AgrowanaLogo size="lg" />);
    const img = screen.getByAltText('Logo AGROWANA') as HTMLImageElement;
    expect(img.getAttribute('src')).toBe(agrowanaLogo);
    expect(img.className).toContain('object-contain');

    fireEvent.error(img);
    expect(screen.queryByAltText('Logo AGROWANA')).toBeNull();
    expect(document.querySelector('ion-icon')).toBeNull();
  });

  it('renders OnboardingPage with headline and advances to Mulai Sekarang CTA', () => {
    render(
      <MemoryRouter initialEntries={['/onboarding']}>
        <AuthContext.Provider value={baseAuth}>
          <OnboardingPage />
        </AuthContext.Provider>
      </MemoryRouter>,
    );

    expect(screen.getByText('YOUR PLANTATION, SMARTER.')).toBeTruthy();
    fireEvent.click(screen.getByText('Lanjut'));
    fireEvent.click(screen.getByText('Lanjut'));
    expect(screen.getByText('Mulai Sekarang')).toBeTruthy();
  });

  it('renders redesigned LoginPage with validation and show/hide password toggle', async () => {
    render(
      <MemoryRouter initialEntries={['/login']}>
        <AuthContext.Provider value={baseAuth}>
          <LoginPage />
        </AuthContext.Provider>
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { name: 'Selamat Datang' })).toBeTruthy();
    expect(
      screen.getByText('Masuk ke Agrowana dan kelola perkebunan Anda dengan lebih cerdas.'),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Masuk ke Agrowana' })).toBeTruthy();
    expect(screen.getByText('Lupa kata sandi?')).toBeTruthy();

    const pwInput = screen.getByLabelText('Kata Sandi') as HTMLInputElement;
    expect(pwInput.type).toBe('password');
    fireEvent.click(screen.getByRole('button', { name: 'Lihat kata sandi' }));
    expect(pwInput.type).toBe('text');

    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'invalid-email' } });
    fireEvent.click(screen.getByRole('button', { name: 'Masuk ke Agrowana' }));
    expect(await screen.findByText('Format email tidak valid.')).toBeTruthy();
  });

  it('renders RegisterPage without free role selection', () => {
    render(
      <MemoryRouter initialEntries={['/register']}>
        <AuthContext.Provider value={baseAuth}>
          <RegisterPage />
        </AuthContext.Provider>
      </MemoryRouter>,
    );

    expect(screen.getByText('Registrasi Pengelola Kebun')).toBeTruthy();
    expect(screen.queryByRole('combobox')).toBeNull();
  });

  it('renders ForgotPasswordPage and submits reset password email', async () => {
    render(
      <MemoryRouter initialEntries={['/forgot-password']}>
        <AuthContext.Provider value={baseAuth}>
          <ForgotPasswordPage />
        </AuthContext.Provider>
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByLabelText('Email Terdaftar'), {
      target: { value: 'pengelola@tanipilot.id' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Kirim Tautan Pemulihan' }));

    expect(await screen.findByText(/Tautan pemulihan kata sandi telah dikirim/i)).toBeTruthy();
    expect(baseAuth.resetPassword).toHaveBeenCalledWith('pengelola@tanipilot.id');
  });

  it('renders MobileBottomNav with 5 items hidden on desktop', () => {
    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <MobileBottomNav role="ORCHARD_MANAGER" />
      </MemoryRouter>,
    );

    const nav = screen.getByRole('navigation', { name: 'Navigasi Utama Mobile' });
    expect(nav.className).toContain('lg:hidden');
    for (const label of ['Home', 'Kebun', 'AI Agent', 'Aktivitas', 'Profil']) {
      expect(nav.textContent).toContain(label);
    }
  });
});

import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import * as useAuthModule from './hooks/useAuth';
import App from './App';

if (typeof window !== 'undefined' && typeof window.matchMedia !== 'function') {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => false,
    }),
  });
}

describe('Agrowana App Routing & Auth Pages', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    cleanup();
  });

  // @ionic/react-router v9.1.1 (StackManager.tsx:750-759) schedules an untracked
  // setTimeout(VIEW_UNMOUNT_DELAY_MS = 250) on view redirect without clearing it in
  // componentWillUnmount or checking _isMounted. Flush pending Ionic transition timers
  // before Vitest tears down jsdom so forceUpdate() does not run with window undefined.
  afterAll(async () => {
    await new Promise((resolve) => setTimeout(resolve, 350));
  });

  it('renders login page by default with Pengelola Kebun identity', async () => {
    window.history.pushState({}, '', '/login');
    render(<App />);
    expect(await screen.findByText('Agrowana')).toBeTruthy();
    expect(screen.getByText(/AKUN PENGELOLA KEBUN/i)).toBeTruthy();
  });

  it.each([
    '/dashboard',
    '/orchards',
    '/inventory',
    '/dose-rules',
    '/detections',
    '/ai',
    '/ai-assistant',
  ])('redirects unauthenticated access from %s to /login', async (path) => {
    window.history.pushState({}, '', path);
    render(<App />);
    expect(await screen.findByText(/AKUN PENGELOLA KEBUN/i)).toBeTruthy();
  });

  it('renders register page at /register', async () => {
    window.history.pushState({}, '', '/register');
    render(<App />);
    expect(await screen.findByText(/Registrasi Pengelola Kebun/i)).toBeTruthy();
  });

  it('redirects authenticated /ai alias to /ai-assistant without duplicate drawer item', async () => {
    vi.spyOn(useAuthModule, 'useAuth').mockReturnValue({
      user: { id: 'user-1', email: 'pengelola@tanipilot.test', fullName: 'Budi Santoso' },
      session: null,
      accessToken: 'token-valid',
      loading: false,
      supabaseConfigured: true,
      signIn: vi.fn(),
      signUp: vi.fn(),
      signOut: vi.fn(),
      resetPassword: vi.fn(),
    });

    window.history.pushState({}, '', '/ai');
    render(<App />);

    expect(await screen.findByLabelText(/Kolom pertanyaan AI Agent/i, {}, { timeout: 8000 })).toBeTruthy();
    await waitFor(() => {
      expect(window.location.pathname).toBe('/ai-assistant');
    });

    const menuItems = Array.from(document.querySelectorAll('ion-menu ion-item'));
    const aiItem = menuItems.find((el) => el.textContent?.includes('Agrowana AI'));
    expect(aiItem).toBeUndefined();
    const bottomNav = screen.getByRole('navigation', { name: /Navigasi Utama Mobile/i });
    expect(bottomNav.textContent).toContain('AI Agent');
  }, 15000);

  it('preserves query string when redirecting authenticated /ai?tab=detect to /ai-assistant?tab=detect', async () => {
    vi.spyOn(useAuthModule, 'useAuth').mockReturnValue({
      user: { id: 'user-1', email: 'pengelola@tanipilot.test', fullName: 'Budi Santoso' },
      session: null,
      accessToken: 'token-valid',
      loading: false,
      supabaseConfigured: true,
      signIn: vi.fn(),
      signUp: vi.fn(),
      signOut: vi.fn(),
      resetPassword: vi.fn(),
    });

    window.history.pushState({}, '', '/ai?tab=detect');
    render(<App />);

    expect(await screen.findByRole('button', { name: /Unggah foto dari galeri/i }, { timeout: 8000 })).toBeTruthy();
    expect(screen.queryByRole('tab', { name: /Deteksi Tanaman/i })).toBeNull();
    await waitFor(() => {
      expect(window.location.pathname).toBe('/ai-assistant');
      expect(window.location.search).toBe('?tab=detect');
    });
  }, 15000);
});

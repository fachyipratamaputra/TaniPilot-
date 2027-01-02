import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { SettingsPage } from './SettingsPage';

vi.mock('../layouts/MainLayout', () => ({
  MainLayout: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
}));

vi.mock('../hooks/useAuth', () => ({
  useAuth: () => ({
    signOut: vi.fn(),
    supabaseConfigured: true,
    user: { email: 'manager@example.test' },
  }),
}));

vi.mock('../services/api', () => ({
  apiClient: { getHealth: vi.fn().mockResolvedValue(null) },
}));

vi.mock('../utils/capacitor', () => ({
  getPlatformInfo: () => ({ platform: 'web', isNative: false }),
}));

describe('SettingsPage', () => {
  it('provides a direct About Agrowana link in settings', async () => {
    render(
      <MemoryRouter>
        <SettingsPage />
      </MemoryRouter>,
    );

    expect(screen.getByRole('link', { name: /Tentang Agrowana/i }).getAttribute('href')).toBe(
      '/settings/about',
    );
    await waitFor(() => expect(screen.getByText(/Status Layanan Kebun/i)).toBeTruthy());
  });
});

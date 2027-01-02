import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AndroidUpdatePrompt } from './AndroidUpdatePrompt';

const mocks = vi.hoisted(() => ({
  addListener: vi.fn(),
  getInfo: vi.fn(),
  browserOpen: vi.fn(),
  checkForAppUpdate: vi.fn(),
  getPlatform: vi.fn(),
  appStateListener: undefined as
    | ((state: { isActive: boolean }) => void)
    | undefined,
}));

vi.mock('@capacitor/app', () => ({
  App: {
    addListener: mocks.addListener,
    getInfo: mocks.getInfo,
  },
}));

vi.mock('@capacitor/browser', () => ({
  Browser: {
    open: mocks.browserOpen,
  },
}));

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    getPlatform: mocks.getPlatform,
  },
}));

vi.mock('../../services/appUpdate', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../services/appUpdate')>();
  return {
    ...actual,
    checkForAppUpdate: mocks.checkForAppUpdate,
  };
});

const availableUpdate = {
  currentVersion: '1.0.0',
  latestVersion: '1.1.0',
  releaseName: 'Agrowana Android v1.1.0',
  changelog: 'Peningkatan stabilitas aplikasi.',
  tagName: 'v1.1.0',
  downloadUrl:
    'https://github.com/fachyipratamaputra/TaniPilot-/releases/download/v1.1.0/Agrowana-v1.1.0.apk',
};

describe('AndroidUpdatePrompt', () => {
  beforeEach(() => {
    sessionStorage.clear();
    mocks.getPlatform.mockReturnValue('android');
    mocks.getInfo.mockResolvedValue({ version: '1.0.0' });
    mocks.addListener.mockImplementation((_event, listener) => {
      mocks.appStateListener = listener;
      return Promise.resolve({ remove: vi.fn() });
    });
    mocks.checkForAppUpdate.mockResolvedValue(availableUpdate);
    mocks.browserOpen.mockResolvedValue(undefined);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('checks on Android startup and offers the APK', async () => {
    render(<AndroidUpdatePrompt />);

    expect(await screen.findByRole('dialog', { name: 'Pembaruan Agrowana Tersedia' })).toBeTruthy();
    expect(mocks.checkForAppUpdate).toHaveBeenCalledWith('1.0.0');
    expect(screen.getByText(/Versi saat ini:/).textContent).toContain('1.0.0');
    expect(screen.getByText(/Versi terbaru:/).textContent).toContain('1.1.0');
  });

  it('does not check or show the prompt on web', async () => {
    mocks.getPlatform.mockReturnValue('web');
    render(<AndroidUpdatePrompt />);

    await waitFor(() => expect(mocks.checkForAppUpdate).not.toHaveBeenCalled());
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(mocks.getInfo).not.toHaveBeenCalled();
  });

  it('does not show a prompt when there is no newer APK release', async () => {
    mocks.checkForAppUpdate.mockResolvedValue(null);
    render(<AndroidUpdatePrompt />);

    await waitFor(() => expect(mocks.checkForAppUpdate).toHaveBeenCalled());
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('dismisses for the session and does not reopen on foreground', async () => {
    render(<AndroidUpdatePrompt />);
    fireEvent.click(await screen.findByRole('button', { name: 'Nanti' }));

    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect(mocks.appStateListener).toBeTypeOf('function'));
    mocks.appStateListener?.({ isActive: true });

    await waitFor(() => expect(mocks.checkForAppUpdate).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('opens the validated APK through the Capacitor browser', async () => {
    render(<AndroidUpdatePrompt />);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Update Sekarang' }),
    );

    await waitFor(() =>
      expect(mocks.browserOpen).toHaveBeenCalledWith({
        url: availableUpdate.downloadUrl,
      }),
    );
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('rejects an invalid APK URL before opening the browser', async () => {
    mocks.checkForAppUpdate.mockResolvedValue({
      ...availableUpdate,
      downloadUrl: 'https://downloads.example.invalid/app.apk',
    });
    render(<AndroidUpdatePrompt />);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Update Sekarang' }),
    );

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(mocks.browserOpen).not.toHaveBeenCalled();
  });

  it('keeps the app usable when the release check fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    mocks.checkForAppUpdate.mockRejectedValue(new Error('offline'));
    render(<AndroidUpdatePrompt />);

    await waitFor(() => expect(warn).toHaveBeenCalled());
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

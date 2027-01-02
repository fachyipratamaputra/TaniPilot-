import { afterEach, describe, expect, it, vi } from 'vitest';
import { Capacitor } from '@capacitor/core';
import { printCurrentPage } from './androidPrint';

const printPlugin = vi.hoisted(() => ({ print: vi.fn().mockResolvedValue({ started: true }) }));

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: vi.fn(),
    getPlatform: vi.fn(),
  },
  registerPlugin: () => printPlugin,
}));

describe('printCurrentPage', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('opens the Android Print Framework bridge on Android', async () => {
    vi.mocked(Capacitor.isNativePlatform).mockReturnValue(true);
    vi.mocked(Capacitor.getPlatform).mockReturnValue('android');

    await printCurrentPage('AGROWANA - Laporan');

    expect(printPlugin.print).toHaveBeenCalledWith({ jobName: 'AGROWANA - Laporan' });
  });

  it('uses the browser print dialog outside native Android', async () => {
    vi.mocked(Capacitor.isNativePlatform).mockReturnValue(false);
    vi.mocked(Capacitor.getPlatform).mockReturnValue('web');
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined);

    await printCurrentPage('AGROWANA - Laporan');

    expect(print).toHaveBeenCalledOnce();
    expect(printPlugin.print).not.toHaveBeenCalled();
  });
});

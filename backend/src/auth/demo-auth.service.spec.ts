import {
  ConflictException,
  ForbiddenException,
  HttpException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { FirestoreService } from '../database/firestore/firestore.service';
import type { UsersService } from '../users/users.service';
import { DemoAuthService } from './demo-auth.service';

function makeConfig(overrides: Record<string, string | undefined> = {}) {
  const values: Record<string, string | undefined> = {
    DEMO_MODE_ENABLED: 'false',
    DEMO_ACCOUNT_EMAIL: 'demo@agrowana.local',
    DEMO_ACCOUNT_PASSWORD: 'server-only-password',
    SUPABASE_URL: 'https://example.supabase.co',
    SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_example',
    ...overrides,
  };
  return {
    get: (key: string) => values[key],
  } as unknown as ConfigService;
}

describe('DemoAuthService (security & fail-closed)', () => {
  const mockFirestore = {
    isConnected: () => false,
    db: {},
  } as unknown as FirestoreService;
  const mockUsers = {
    ensureProfile: jest.fn(),
  } as unknown as UsersService;

  it('fails closed with 503 when DEMO_MODE_ENABLED is false or unset', async () => {
    const service = new DemoAuthService(makeConfig({ DEMO_MODE_ENABLED: 'false' }), mockFirestore, mockUsers);
    await expect(service.createDemoSession('127.0.0.1')).rejects.toThrow(ServiceUnavailableException);
    expect(service.isDemoUser({ email: 'demo@agrowana.local' })).toBe(false);
  });

  it('fails closed with 503 when required demo credentials are missing on the server', async () => {
    const service = new DemoAuthService(
      makeConfig({ DEMO_MODE_ENABLED: 'true', DEMO_ACCOUNT_PASSWORD: '' }),
      mockFirestore,
      mockUsers,
    );
    await expect(service.createDemoSession('127.0.0.1')).rejects.toThrow(ServiceUnavailableException);
  });

  it('identifies only the configured server-side demo email when enabled', () => {
    const service = new DemoAuthService(
      makeConfig({ DEMO_MODE_ENABLED: 'true', DEMO_ACCOUNT_EMAIL: 'demo@agrowana.local' }),
      mockFirestore,
      mockUsers,
    );
    expect(service.isDemoUser({ email: 'DEMO@agrowana.local' })).toBe(true);
    expect(service.isDemoUser({ email: 'owner@perkebunan.id' })).toBe(false);
    expect(service.isDemoUser(null)).toBe(false);
  });

  it('rejects resetDemoData with 403 for non-demo authenticated users', async () => {
    const service = new DemoAuthService(
      makeConfig({ DEMO_MODE_ENABLED: 'true' }),
      mockFirestore,
      mockUsers,
    );
    await expect(
      service.resetDemoData({
        id: 'real-user-id',
        email: 'owner@perkebunan.id',
        fullName: 'Pengelola Asli',
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('rate-limits repeated demo session requests from the same IP', async () => {
    const service = new DemoAuthService(
      makeConfig({ DEMO_MODE_ENABLED: 'false' }),
      mockFirestore,
      mockUsers,
    );
    for (let i = 0; i < 10; i += 1) {
      await expect(service.createDemoSession('10.0.0.1')).rejects.toThrow(
        ServiceUnavailableException,
      );
    }
    await expect(service.createDemoSession('10.0.0.1')).rejects.toThrow(HttpException);
    try {
      await service.createDemoSession('10.0.0.1');
    } catch (err) {
      expect((err as HttpException).getStatus()).toBe(429);
    }
  });

  it('returns non-secret demo status without exposing email or password', () => {
    const disabled = new DemoAuthService(makeConfig({ DEMO_MODE_ENABLED: 'false' }), mockFirestore, mockUsers);
    expect(disabled.getDemoStatus()).toEqual({ enabled: false, configured: true });

    const incomplete = new DemoAuthService(
      makeConfig({ DEMO_MODE_ENABLED: 'true', DEMO_ACCOUNT_PASSWORD: '' }),
      mockFirestore,
      mockUsers,
    );
    expect(incomplete.getDemoStatus()).toEqual({ enabled: true, configured: false });
    expect(JSON.stringify(incomplete.getDemoStatus())).not.toContain('demo@agrowana.local');
  });

  it('rejects concurrent resetDemoData calls for the same demo account with 409', async () => {
    const service = new DemoAuthService(
      makeConfig({ DEMO_MODE_ENABLED: 'true' }),
      { isConnected: () => true, db: {} } as unknown as FirestoreService,
      mockUsers,
    );
    // Simulasikan lock reset sedang aktif oleh sesi panitia lain
    (service as unknown as { resetLocks: Set<string> }).resetLocks.add('demo-user-id');
    await expect(
      service.resetDemoData({
        id: 'demo-user-id',
        email: 'demo@agrowana.local',
        fullName: 'Panitia Demo',
      }),
    ).rejects.toThrow(ConflictException);
  });
});

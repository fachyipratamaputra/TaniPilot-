import {
  ConflictException,
  ForbiddenException,
  HttpException,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { FirestoreService } from '../database/firestore/firestore.service';
import type { UsersService } from '../users/users.service';
import { DemoAuthService } from './demo-auth.service';
import * as demoSeed from './demo-seed';

const mockSignInWithPassword = jest.fn();
jest.mock('@supabase/supabase-js', () => ({
  createClient: jest.fn(() => ({
    auth: {
      signInWithPassword: mockSignInWithPassword,
    },
  })),
}));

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

  it('logs safe non-secret duration metrics without leaking email, password, or tokens', async () => {
    const secretEmail = 'demo@agrowana.local';
    const secretPassword = 'super-secret-password-123';
    const secretAccessToken = 'eyJ-secret-access-token';
    const secretRefreshToken = 'secret-refresh-token-xyz';

    mockSignInWithPassword.mockResolvedValueOnce({
      data: {
        session: {
          access_token: secretAccessToken,
          refresh_token: secretRefreshToken,
          expires_in: 3600,
          expires_at: 1999999999,
          token_type: 'bearer',
        },
        user: {
          id: 'demo-user-uuid',
          email: secretEmail,
          user_metadata: { full_name: 'Panitia Demo' },
        },
      },
      error: null,
    });

    const seedSpy = jest.spyOn(demoSeed, 'seedCompetitionDemoData').mockResolvedValueOnce({
      orchards: 3,
      blocks: 8,
      inventoryItems: 4,
      stockMovements: 5,
      doseRules: 2,
      careRules: 4,
      workSchedules: 5,
      approvals: 3,
      realizations: 1,
      recommendations: 3,
      conversations: 1,
      auditLogs: 8,
      created: 0,
      skipped: true,
      seedVersion: demoSeed.DEMO_SEED_VERSION,
      checkMs: 12,
      seedMs: 0,
    });
    const logSpy = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);

    const ensureProfile = jest.fn().mockResolvedValue(null);
    const service = new DemoAuthService(
      makeConfig({
        DEMO_MODE_ENABLED: 'true',
        DEMO_ACCOUNT_EMAIL: secretEmail,
        DEMO_ACCOUNT_PASSWORD: secretPassword,
      }),
      { isConnected: () => true, db: {} } as unknown as FirestoreService,
      { ensureProfile } as unknown as UsersService,
    );

    const res = await service.createDemoSession('10.0.0.2');
    expect(res.isDemo).toBe(true);
    expect(res.session.access_token).toBe(secretAccessToken);
    expect(ensureProfile).toHaveBeenCalledTimes(1);
    expect(seedSpy).toHaveBeenCalledTimes(1);

    const loggedText = logSpy.mock.calls.map((c) => String(c[0])).join('\n');
    expect(loggedText).toContain('authMs=');
    expect(loggedText).toContain('profileMs=');
    expect(loggedText).toContain('seedCheckMs=12');
    expect(loggedText).toContain('seedMs=0');
    expect(loggedText).toContain('seedSkipped=true');
    expect(loggedText).toContain('totalMs=');
    expect(loggedText).not.toContain(secretEmail);
    expect(loggedText).not.toContain(secretPassword);
    expect(loggedText).not.toContain(secretAccessToken);
    expect(loggedText).not.toContain(secretRefreshToken);

    seedSpy.mockRestore();
    logSpy.mockRestore();
  });
});

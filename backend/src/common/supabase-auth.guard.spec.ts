import {
  BadRequestException,
  ExecutionContext,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { signHs256Jwt } from './jwt.util';
import { AuthenticatedRequest, SupabaseAuthGuard } from './supabase-auth.guard';
import { SupabaseService } from './supabase.service';
import { UsersService } from '../users/users.service';

function createMockContext(authHeader?: string): {
  context: ExecutionContext;
  request: AuthenticatedRequest;
} {
  const request = {
    headers: authHeader ? { authorization: authHeader } : {},
  } as AuthenticatedRequest;

  const context = {
    switchToHttp: () => ({
      getRequest: () => request,
    }),
  } as unknown as ExecutionContext;

  return { context, request };
}

describe('SupabaseService & SupabaseAuthGuard (Hardened Fail-Closed)', () => {
  it('recognizes SUPABASE_PUBLISHABLE_KEY and SUPABASE_SECRET_KEY in SupabaseService', () => {
    const config = {
      get: (key: string) => {
        if (key === 'SUPABASE_URL') return 'https://vhverqyricxosoqxtcrz.supabase.co';
        if (key === 'SUPABASE_PUBLISHABLE_KEY') return 'sb_publishable_test';
        if (key === 'SUPABASE_SECRET_KEY') return 'sb_secret_test';
        return undefined;
      },
    } as unknown as ConfigService;

    const service = new SupabaseService(config);
    expect(service.getStatus()).toEqual({
      configured: true,
      hasServiceRole: true,
      storageBucket: 'plant-detections',
    });
  });

  it('verifies tokens via official getClaims, falls back to getUser only when email claim omitted, and rejects invalid/expired tokens', async () => {
    const config = {
      get: (key: string) => {
        if (key === 'SUPABASE_URL') return 'https://vhverqyricxosoqxtcrz.supabase.co';
        if (key === 'SUPABASE_PUBLISHABLE_KEY') return 'sb_publishable_test';
        return undefined;
      },
    } as unknown as ConfigService;

    const service = new SupabaseService(config);
    const getClaims = jest
      .fn()
      .mockResolvedValueOnce({
        data: {
          claims: {
            sub: 'supa-user-1',
            email: 'owner@tanipilot.id',
            user_metadata: { full_name: 'Owner Satu' },
          },
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: { claims: { sub: 'supa-user-2' } },
        error: null,
      })
      .mockResolvedValueOnce({
        data: null,
        error: new Error('JWT expired'),
      });
    const getUser = jest.fn().mockResolvedValue({
      data: {
        user: {
          id: 'supa-user-2',
          email: 'owner2@tanipilot.id',
          user_metadata: { full_name: 'Owner Dua' },
        },
      },
      error: null,
    });

    (service as unknown as { adminClient: unknown }).adminClient = {
      auth: { getClaims, getUser },
    };

    const valid = await service.verifyAccessToken('valid-token');
    expect(valid).toEqual({
      id: 'supa-user-1',
      email: 'owner@tanipilot.id',
      fullName: 'Owner Satu',
      verificationMethod: 'getClaims',
    });
    expect(getClaims).toHaveBeenCalledWith('valid-token', { allowExpired: false });

    const missingEmail = await service.verifyAccessToken('no-email-claim-token');
    expect(missingEmail).toEqual({
      id: 'supa-user-2',
      email: 'owner2@tanipilot.id',
      fullName: 'Owner Dua',
      verificationMethod: 'getUser',
    });
    expect(getUser).toHaveBeenCalledWith('no-email-claim-token');

    const expired = await service.verifyAccessToken('expired-token');
    expect(expired).toBeNull();
  });

  it('enforces private bucket creation, rejects public bucket, and blocks cross-owner/traversal storage paths', async () => {
    const config = {
      get: (key: string) => {
        if (key === 'SUPABASE_URL') return 'https://vhverqyricxosoqxtcrz.supabase.co';
        if (key === 'SUPABASE_SECRET_KEY') return 'sb_secret_test';
        return undefined;
      },
    } as unknown as ConfigService;

    const service = new SupabaseService(config);
    const getBucket = jest
      .fn()
      .mockResolvedValueOnce({ data: null, error: new Error('not found') })
      .mockResolvedValueOnce({ data: { id: 'plant-detections', public: true }, error: null });
    const createBucket = jest.fn().mockResolvedValue({ data: { name: 'plant-detections' }, error: null });
    const createSignedUrl = jest.fn().mockResolvedValue({
      data: { signedUrl: 'https://example.supabase.co/signed' },
      error: null,
    });
    const remove = jest.fn().mockResolvedValue({ data: [], error: null });

    (service as unknown as { adminClient: unknown }).adminClient = {
      storage: {
        getBucket,
        createBucket,
        from: () => ({ createSignedUrl, remove }),
      },
    };

    const created = await service.ensurePrivateBucket();
    expect(created).toEqual({ bucket: 'plant-detections', created: true, isPublic: false });
    expect(createBucket).toHaveBeenCalledWith('plant-detections', {
      public: false,
      fileSizeLimit: 4 * 1024 * 1024,
      allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
    });

    await expect(service.ensurePrivateBucket()).rejects.toThrow(ServiceUnavailableException);

    // Invalid UUIDs rejected for upload path binding
    await expect(
      service.uploadPrivateObject({
        ownerId: '../evil',
        blockId: '22222222-2222-4222-8222-222222222222',
        buffer: Buffer.from('img'),
        mimeType: 'image/jpeg',
      }),
    ).rejects.toThrow(BadRequestException);

    // Reject upload > 4 MB with clear error message
    const ownerA = '11111111-1111-4111-8111-111111111111';
    const ownerB = '99999999-9999-4999-8999-999999999999';
    await expect(
      service.uploadPrivateObject({
        ownerId: ownerA,
        blockId: '22222222-2222-4222-8222-222222222222',
        buffer: Buffer.alloc(4 * 1024 * 1024 + 1),
        mimeType: 'image/jpeg',
      }),
    ).rejects.toThrow(/4 MB/);

    // Traversal and cross-owner signed URL requests denied
    expect(await service.createSignedUrl(`${ownerA}/../${ownerB}/a.jpg`, 300, ownerA)).toBeNull();
    expect(await service.createSignedUrl(`${ownerB}/block/a.jpg`, 300, ownerA)).toBeNull();
    expect(createSignedUrl).not.toHaveBeenCalled();

    const okUrl = await service.createSignedUrl(`${ownerA}/block/a.jpg`, 99999, ownerA);
    expect(okUrl).toBe('https://example.supabase.co/signed');
    expect(createSignedUrl).toHaveBeenCalledWith(`${ownerA}/block/a.jpg`, 3600);

    // Cross-owner delete refused
    await service.deletePrivateObject(`${ownerB}/block/a.jpg`, ownerA);
    expect(remove).not.toHaveBeenCalled();
  });

  it('rejects requests without Bearer token or with empty token', async () => {
    const guard = new SupabaseAuthGuard(
      { getStatus: () => ({ configured: true, hasServiceRole: true, storageBucket: 'plant-detections' }) } as unknown as SupabaseService,
      { ensureProfile: jest.fn() } as unknown as UsersService,
    );

    await expect(guard.canActivate(createMockContext().context)).rejects.toThrow(
      UnauthorizedException,
    );
    await expect(guard.canActivate(createMockContext('Bearer   ').context)).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('verifies official Supabase access token and syncs UserProfile', async () => {
    const ensureProfile = jest.fn().mockResolvedValue({ id: 'user-1' });
    const verifyAccessToken = jest.fn().mockResolvedValue({
      id: 'user-1',
      email: 'pengelola@tanipilot.id',
      fullName: 'Budi Santoso',
      verificationMethod: 'getClaims',
    });

    const guard = new SupabaseAuthGuard(
      {
        getStatus: () => ({ configured: true, hasServiceRole: true, storageBucket: 'plant-detections' }),
        verifyAccessToken,
      } as unknown as SupabaseService,
      { ensureProfile } as unknown as UsersService,
    );

    const { context, request } = createMockContext('Bearer supabase-token-123');
    const allowed = await guard.canActivate(context);

    expect(allowed).toBe(true);
    expect(verifyAccessToken).toHaveBeenCalledWith('supabase-token-123');
    expect(ensureProfile).toHaveBeenCalledWith({
      id: 'user-1',
      email: 'pengelola@tanipilot.id',
      fullName: 'Budi Santoso',
    });
    expect(request.user?.id).toBe('user-1');
  });

  it('rejects invalid or expired Supabase token with 401 UnauthorizedException', async () => {
    const guard = new SupabaseAuthGuard(
      {
        getStatus: () => ({ configured: true, hasServiceRole: true, storageBucket: 'plant-detections' }),
        verifyAccessToken: jest.fn().mockResolvedValue(null),
      } as unknown as SupabaseService,
      { ensureProfile: jest.fn() } as unknown as UsersService,
    );

    await expect(guard.canActivate(createMockContext('Bearer expired-or-bad-token').context)).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('fails closed (503) when Supabase credentials are missing even if token was signed by local JWT_SECRET', async () => {
    const localToken = signHs256Jwt(
      { sub: 'local-user', email: 'local@tanipilot.id', fullName: 'Pengelola Lokal' },
      'local-secret-must-not-work',
    );
    const guard = new SupabaseAuthGuard(
      {
        getStatus: () => ({ configured: false, hasServiceRole: false, storageBucket: 'plant-detections' }),
        verifyAccessToken: jest.fn(),
      } as unknown as SupabaseService,
      { ensureProfile: jest.fn() } as unknown as UsersService,
    );

    await expect(guard.canActivate(createMockContext(`Bearer ${localToken}`).context)).rejects.toThrow(
      ServiceUnavailableException,
    );
  });
});

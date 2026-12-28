import {
  BadRequestException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { randomUUID } from 'crypto';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ALLOWED_UPLOAD_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
const MAX_UPLOAD_SIZE_BYTES = 4 * 1024 * 1024; // 4 MB (selaras batas request body Vercel 4.5 MB)
const MIN_SIGNED_URL_SECONDS = 60;
const MAX_SIGNED_URL_SECONDS = 3600;

export interface VerifiedSupabaseUser {
  id: string;
  email: string;
  fullName?: string;
  verificationMethod: 'getClaims' | 'getUser';
}

@Injectable()
export class SupabaseService {
  private readonly logger = new Logger(SupabaseService.name);
  private readonly adminClient: SupabaseClient | null = null;
  private readonly url: string;
  private readonly isConfigured: boolean;
  private readonly hasServiceRoleKey: boolean;
  private readonly storageBucket: string;

  constructor(private readonly configService: ConfigService) {
    this.url = this.configService.get<string>('SUPABASE_URL')?.trim() ?? '';
    const serviceKey =
      this.configService.get<string>('SUPABASE_SECRET_KEY')?.trim() ||
      this.configService.get<string>('SUPABASE_SERVICE_ROLE_KEY')?.trim() ||
      '';
    const anonKey =
      this.configService.get<string>('SUPABASE_PUBLISHABLE_KEY')?.trim() ||
      this.configService.get<string>('SUPABASE_ANON_KEY')?.trim() ||
      '';
    const keyToUse = serviceKey || anonKey;

    this.hasServiceRoleKey = Boolean(this.url && serviceKey);
    this.storageBucket =
      this.configService.get<string>('SUPABASE_STORAGE_BUCKET')?.trim() || 'plant-detections';
    this.isConfigured = Boolean(this.url && keyToUse);
    if (this.isConfigured) {
      this.adminClient = createClient(this.url, keyToUse, {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      });
    } else {
      this.logger.warn(
        'SUPABASE_URL atau key Supabase belum dikonfigurasi. Endpoint terproteksi akan fail closed (503) tanpa fallback JWT_SECRET lokal.',
      );
    }
  }

  getStatus(): { configured: boolean; hasServiceRole: boolean; storageBucket: string } {
    return {
      configured: this.isConfigured,
      hasServiceRole: this.hasServiceRoleKey,
      storageBucket: this.storageBucket,
    };
  }

  isStorageConfigured(): boolean {
    return Boolean(this.adminClient && this.hasServiceRoleKey);
  }

  private validateStoragePath(storagePath: string, ownerId?: string): boolean {
    if (!storagePath || storagePath.length > 512) {
      return false;
    }
    if (
      storagePath.startsWith('/') ||
      storagePath.includes('..') ||
      storagePath.includes('\\') ||
      storagePath.includes('\0')
    ) {
      return false;
    }
    if (ownerId && !storagePath.startsWith(`${ownerId}/`)) {
      return false;
    }
    return true;
  }

  /**
   * Verify Supabase access token using official SDK methods:
   * 1. auth.getClaims(token, { allowExpired: false }) — validates asymmetric JWT via JWKS & exp;
   *    @supabase/auth-js internally falls back to auth.getUser() for symmetric HS256 tokens.
   * 2. auth.getUser(token) — used if email claim is missing from JWT payload or if getClaims
   *    is unavailable.
   * Never uses local JWT_SECRET.
   */
  async verifyAccessToken(token: string): Promise<VerifiedSupabaseUser | null> {
    if (!this.adminClient || !token) {
      return null;
    }

    const authClient = this.adminClient.auth;

    if (typeof authClient.getClaims === 'function') {
      try {
        const { data, error } = await authClient.getClaims(token, { allowExpired: false });
        if (error || !data?.claims) {
          return null;
        }

        const claims = data.claims as Record<string, unknown>;
        const sub = typeof claims.sub === 'string' ? claims.sub.trim() : '';
        const claimEmail = typeof claims.email === 'string' ? claims.email.trim() : '';
        const userMeta =
          claims.user_metadata && typeof claims.user_metadata === 'object'
            ? (claims.user_metadata as Record<string, unknown>)
            : undefined;
        const claimFullName =
          typeof userMeta?.full_name === 'string' ? userMeta.full_name.trim() : undefined;

        if (!sub) {
          return null;
        }

        if (claimEmail) {
          return {
            id: sub,
            email: claimEmail,
            fullName: claimFullName,
            verificationMethod: 'getClaims',
          };
        }

        // If custom JWT omits email claim, fetch verified user directly from Supabase Auth
        const { data: userData, error: userError } = await authClient.getUser(token);
        if (userError || !userData.user?.email) {
          return null;
        }
        return {
          id: userData.user.id,
          email: userData.user.email,
          fullName:
            typeof userData.user.user_metadata?.full_name === 'string'
              ? userData.user.user_metadata.full_name
              : claimFullName,
          verificationMethod: 'getUser',
        };
      } catch {
        return null;
      }
    }

    try {
      const { data, error } = await authClient.getUser(token);
      if (error || !data.user?.email) {
        return null;
      }
      return {
        id: data.user.id,
        email: data.user.email,
        fullName:
          typeof data.user.user_metadata?.full_name === 'string'
            ? data.user.user_metadata.full_name
            : undefined,
        verificationMethod: 'getUser',
      };
    } catch {
      return null;
    }
  }

  /**
   * Ensure the private plant-detections bucket exists and is strictly non-public.
   * Requires SUPABASE_SECRET_KEY / SUPABASE_SERVICE_ROLE_KEY.
   */
  async ensurePrivateBucket(): Promise<{ bucket: string; created: boolean; isPublic: false }> {
    if (!this.adminClient || !this.hasServiceRoleKey) {
      throw new ServiceUnavailableException(
        'Supabase Storage belum dikonfigurasi. Lengkapi SUPABASE_URL dan SUPABASE_SECRET_KEY (atau SUPABASE_SERVICE_ROLE_KEY) di backend/.env.',
      );
    }

    const { data: existing, error: getError } = await this.adminClient.storage.getBucket(
      this.storageBucket,
    );

    if (!getError && existing) {
      if (existing.public) {
        throw new ServiceUnavailableException(
          `Keamanan gagal: bucket "${this.storageBucket}" terdeteksi PUBLIK. Ubah menjadi privat (public=false) di Supabase Dashboard sebelum digunakan.`,
        );
      }
      return { bucket: this.storageBucket, created: false, isPublic: false };
    }

    const { error: createError } = await this.adminClient.storage.createBucket(this.storageBucket, {
      public: false,
      fileSizeLimit: MAX_UPLOAD_SIZE_BYTES,
      allowedMimeTypes: [...ALLOWED_UPLOAD_MIME_TYPES],
    });

    if (createError) {
      throw new ServiceUnavailableException(
        `Gagal menyiapkan bucket privat "${this.storageBucket}": ${createError.message}`,
      );
    }

    return { bucket: this.storageBucket, created: true, isPublic: false };
  }

  async uploadPrivateObject(params: {
    ownerId: string;
    blockId?: string;
    buffer: Buffer;
    mimeType: string;
  }): Promise<{ storagePath: string; bucket: string }> {
    if (!this.adminClient || !this.hasServiceRoleKey) {
      throw new ServiceUnavailableException(
        'Supabase Storage belum dikonfigurasi. Lengkapi SUPABASE_URL dan SUPABASE_SECRET_KEY (atau SUPABASE_SERVICE_ROLE_KEY) di backend/.env untuk menyimpan foto tanaman secara aman.',
      );
    }

    if (!UUID_REGEX.test(params.ownerId)) {
      throw new BadRequestException('Identitas pengguna tidak valid untuk path storage.');
    }
    if (params.blockId && !UUID_REGEX.test(params.blockId)) {
      throw new BadRequestException('Identitas blok tidak valid untuk path storage.');
    }

    const normalizedMime = params.mimeType.toLowerCase() === 'image/jpg'
      ? 'image/jpeg'
      : params.mimeType.toLowerCase();
    if (!ALLOWED_UPLOAD_MIME_TYPES.includes(normalizedMime as (typeof ALLOWED_UPLOAD_MIME_TYPES)[number])) {
      throw new BadRequestException(
        'Format file tidak diizinkan untuk Supabase Storage. Gunakan JPEG, PNG, atau WEBP.',
      );
    }

    if (!params.buffer || params.buffer.length <= 0 || params.buffer.length > MAX_UPLOAD_SIZE_BYTES) {
      throw new BadRequestException('Ukuran file harus antara 1 byte hingga maksimal 4 MB.');
    }

    const extMap: Record<string, string> = {
      'image/jpeg': 'jpg',
      'image/png': 'png',
      'image/webp': 'webp',
    };
    const ext = extMap[normalizedMime];
    const folder = params.blockId ?? 'general';
    const storagePath = `${params.ownerId}/${folder}/${Date.now()}-${randomUUID()}.${ext}`;

    const { error } = await this.adminClient.storage
      .from(this.storageBucket)
      .upload(storagePath, params.buffer, {
        contentType: normalizedMime,
        upsert: false,
      });

    if (error) {
      throw new ServiceUnavailableException(
        `Gagal mengunggah foto ke Supabase Storage (bucket "${this.storageBucket}"): ${error.message}`,
      );
    }

    return {
      storagePath,
      bucket: this.storageBucket,
    };
  }

  async deletePrivateObject(storagePath: string, ownerId?: string): Promise<void> {
    if (!this.adminClient || !this.hasServiceRoleKey) {
      return;
    }

    if (!this.validateStoragePath(storagePath, ownerId)) {
      this.logger.warn(`Menolak penghapusan path storage tidak valid atau lintas pengguna.`);
      return;
    }

    const { error } = await this.adminClient.storage
      .from(this.storageBucket)
      .remove([storagePath]);

    if (error) {
      this.logger.warn(
        `Gagal membersihkan file sementara di Supabase Storage (${storagePath}): ${error.message}`,
      );
    }
  }

  /**
   * Mengunduh objek privat dari Supabase Storage setelah validasi kepemilikan ownerId ketat.
   * Dipakai oleh adapter PLANT_IMAGE_ANALYSIS_PORT tanpa membuka URL publik.
   */
  async downloadPrivateObject(
    storagePath: string,
    ownerId: string,
  ): Promise<{ buffer: Buffer; mimeType: string } | null> {
    if (!this.adminClient || !this.hasServiceRoleKey) {
      throw new ServiceUnavailableException(
        'Supabase Storage belum dikonfigurasi. Lengkapi SUPABASE_URL dan SUPABASE_SECRET_KEY (atau SUPABASE_SERVICE_ROLE_KEY) di backend/.env.',
      );
    }

    if (!this.validateStoragePath(storagePath, ownerId)) {
      throw new BadRequestException(
        'Path foto tanaman tidak valid atau bukan milik akun yang sedang login.',
      );
    }

    const { data, error } = await this.adminClient.storage
      .from(this.storageBucket)
      .download(storagePath);

    if (error || !data) {
      return null;
    }

    const arrayBuffer = await data.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    if (buffer.length <= 0 || buffer.length > MAX_UPLOAD_SIZE_BYTES) {
      throw new BadRequestException('Ukuran file gambar di penyimpanan tidak valid.');
    }

    const lowerPath = storagePath.toLowerCase();
    const inferredMime =
      data.type && ALLOWED_UPLOAD_MIME_TYPES.includes(data.type as (typeof ALLOWED_UPLOAD_MIME_TYPES)[number])
        ? data.type
        : lowerPath.endsWith('.png')
          ? 'image/png'
          : lowerPath.endsWith('.webp')
            ? 'image/webp'
            : 'image/jpeg';

    return { buffer, mimeType: inferredMime };
  }

  async createSignedUrl(
    storagePath: string,
    expiresInSeconds = 3600,
    ownerId?: string,
  ): Promise<string | null> {
    if (!this.adminClient || !this.hasServiceRoleKey) {
      return null;
    }

    if (!this.validateStoragePath(storagePath, ownerId)) {
      this.logger.warn(`Menolak pembuatan signed URL untuk path tidak valid atau lintas pengguna.`);
      return null;
    }

    const ttl = Math.min(
      MAX_SIGNED_URL_SECONDS,
      Math.max(MIN_SIGNED_URL_SECONDS, Math.floor(expiresInSeconds)),
    );

    const { data, error } = await this.adminClient.storage
      .from(this.storageBucket)
      .createSignedUrl(storagePath, ttl);

    if (error || !data?.signedUrl) {
      return null;
    }
    return data.signedUrl;
  }
}

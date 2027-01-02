import {
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient } from '@supabase/supabase-js';
import type { AuthenticatedUser } from '../common/supabase-auth.guard';
import { FirestoreService } from '../database/firestore/firestore.service';
import { UsersService } from '../users/users.service';
import {
  resetCompetitionDemoData,
  seedCompetitionDemoData,
  type DemoSeedSummary,
} from './demo-seed';

const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 10;

export interface DemoSessionResponse {
  isDemo: true;
  session: {
    access_token: string;
    refresh_token: string;
    expires_in: number;
    expires_at?: number;
    token_type: string;
  };
  user: {
    id: string;
    email: string;
    fullName: string;
  };
  demoSeeded: DemoSeedSummary | null;
}

@Injectable()
export class DemoAuthService {
  private readonly logger = new Logger(DemoAuthService.name);
  private readonly rateBuckets = new Map<string, { count: number; resetAt: number }>();
  private readonly resetLocks = new Set<string>();

  constructor(
    private readonly configService: ConfigService,
    private readonly firestore: FirestoreService,
    private readonly usersService: UsersService,
  ) {}

  private getDemoConfig() {
    const enabled = this.configService.get<string>('DEMO_MODE_ENABLED')?.trim().toLowerCase() === 'true';
    const email = this.configService.get<string>('DEMO_ACCOUNT_EMAIL')?.trim() ?? '';
    const password = this.configService.get<string>('DEMO_ACCOUNT_PASSWORD') ?? '';
    const supabaseUrl = this.configService.get<string>('SUPABASE_URL')?.trim() ?? '';
    const supabaseKey =
      this.configService.get<string>('SUPABASE_PUBLISHABLE_KEY')?.trim() ||
      this.configService.get<string>('SUPABASE_ANON_KEY')?.trim() ||
      this.configService.get<string>('SUPABASE_SECRET_KEY')?.trim() ||
      this.configService.get<string>('SUPABASE_SERVICE_ROLE_KEY')?.trim() ||
      '';

    return { enabled, email, password, supabaseUrl, supabaseKey };
  }

  /**
   * Status non-rahasia mode demo untuk pemeriksaan kesiapan deployment/monitoring.
   * Tidak pernah mengembalikan email, password, token, atau identitas akun.
   */
  getDemoStatus(): { enabled: boolean; configured: boolean } {
    const { enabled, email, password, supabaseUrl, supabaseKey } = this.getDemoConfig();
    return {
      enabled,
      configured: Boolean(supabaseUrl && supabaseKey && email && password),
    };
  }

  /**
   * Menentukan apakah pengguna terautentikasi adalah akun demo resmi yang dikonfigurasi di server.
   * Tidak pernah mempercayai flag, header, atau body dari client.
   */
  isDemoUser(user: { email?: string } | null | undefined): boolean {
    const { enabled, email } = this.getDemoConfig();
    if (!enabled || !email || !user?.email) {
      return false;
    }
    return user.email.trim().toLowerCase() === email.toLowerCase();
  }

  private enforceRateLimit(clientKey: string): void {
    const now = Date.now();
    // Bersihkan bucket kedaluwarsa agar penggunaan memori tetap terbatas
    if (this.rateBuckets.size > 500) {
      for (const [key, entry] of this.rateBuckets) {
        if (now >= entry.resetAt) {
          this.rateBuckets.delete(key);
        }
      }
    }
    const bucket = this.rateBuckets.get(clientKey);
    if (!bucket || now >= bucket.resetAt) {
      this.rateBuckets.set(clientKey, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
      return;
    }
    if (bucket.count >= RATE_LIMIT_MAX_REQUESTS) {
      throw new HttpException(
        'Terlalu banyak permintaan masuk mode demo. Tunggu sebentar lalu coba lagi.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    bucket.count += 1;
  }

  async createDemoSession(clientKey = 'unknown'): Promise<DemoSessionResponse> {
    const totalStart = Date.now();
    this.enforceRateLimit(clientKey);

    const { enabled, email, password, supabaseUrl, supabaseKey } = this.getDemoConfig();
    if (!enabled) {
      throw new ServiceUnavailableException(
        'Mode demo belum diaktifkan pada server. Hubungi pengelola aplikasi.',
      );
    }
    if (!supabaseUrl || !supabaseKey || !email || !password) {
      throw new ServiceUnavailableException(
        'Konfigurasi akun demo di server belum lengkap (DEMO_MODE_ENABLED, DEMO_ACCOUNT_EMAIL, DEMO_ACCOUNT_PASSWORD).',
      );
    }

    // Client sementara tanpa session persisten di server
    const ephemeralClient = createClient(supabaseUrl, supabaseKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });

    const authStart = Date.now();
    let authResult: Awaited<ReturnType<typeof ephemeralClient.auth.signInWithPassword>>;
    try {
      authResult = await ephemeralClient.auth.signInWithPassword({ email, password });
    } catch {
      const authMs = Date.now() - authStart;
      this.logger.warn(
        `Koneksi ke Supabase Auth gagal saat membuat sesi demo (authMs=${authMs}, totalMs=${Date.now() - totalStart}).`,
      );
      throw new ServiceUnavailableException(
        'Layanan autentikasi Supabase sedang tidak dapat dijangkau. Coba beberapa saat lagi.',
      );
    }
    const authMs = Date.now() - authStart;

    const { data, error } = authResult;
    if (error || !data.session || !data.user?.email) {
      // Log hanya kode/status/durasi non-rahasia; JANGAN pernah mencetak email, password, atau token.
      const errorStatus = (error as { status?: number } | null)?.status;
      const errorCode = (error as { code?: string } | null)?.code;
      this.logger.warn(
        `Gagal mengautentikasi akun demo ke Supabase Auth (status=${errorStatus ?? 'unknown'}, code=${errorCode ?? 'unknown'}, authMs=${authMs}, totalMs=${Date.now() - totalStart}).`,
      );
      if (errorStatus === 429 || errorCode === 'over_request_rate_limit') {
        throw new HttpException(
          'Batas permintaan autentikasi demo di Supabase tercapai. Tunggu sebentar lalu coba lagi.',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      if (errorStatus !== undefined && errorStatus >= 500) {
        throw new ServiceUnavailableException(
          'Layanan autentikasi Supabase sedang mengalami gangguan. Coba beberapa saat lagi.',
        );
      }
      throw new ServiceUnavailableException(
        'Sesi demo sedang tidak dapat dibuat. Pastikan akun demo sudah dibuat, terkonfirmasi, dan kredensial server benar di Supabase Auth.',
      );
    }

    const fullName =
      typeof data.user.user_metadata?.full_name === 'string' &&
      data.user.user_metadata.full_name.trim()
        ? data.user.user_metadata.full_name.trim()
        : 'Panitia Kompetisi (Mode Demo)';

    const profileStart = Date.now();
    await this.usersService.ensureProfile({
      id: data.user.id,
      email: data.user.email,
      fullName,
    });
    const profileMs = Date.now() - profileStart;

    let demoSeeded: DemoSeedSummary | null = null;
    let seedCheckMs = 0;
    let seedMs = 0;
    if (this.firestore.isConnected()) {
      demoSeeded = await seedCompetitionDemoData(this.firestore.db, data.user.id);
      seedCheckMs = demoSeeded.checkMs ?? 0;
      seedMs = demoSeeded.seedMs ?? 0;
    }

    const totalMs = Date.now() - totalStart;
    this.logger.log(
      `Sesi demo siap (authMs=${authMs}, profileMs=${profileMs}, seedCheckMs=${seedCheckMs}, seedMs=${seedMs}, seedSkipped=${demoSeeded?.skipped ?? true}, seedCreated=${demoSeeded?.created ?? 0}, totalMs=${totalMs}).`,
    );

    return {
      isDemo: true,
      session: {
        access_token: data.session.access_token,
        refresh_token: data.session.refresh_token,
        expires_in: data.session.expires_in,
        expires_at: data.session.expires_at,
        token_type: data.session.token_type,
      },
      user: {
        id: data.user.id,
        email: data.user.email,
        fullName,
      },
      demoSeeded,
    };
  }

  async resetDemoData(user: AuthenticatedUser) {
    if (!this.isDemoUser(user)) {
      throw new ForbiddenException(
        'Mulai ulang data demo hanya diizinkan pada akun Mode Demo.',
      );
    }
    if (!this.firestore.isConnected()) {
      throw new ServiceUnavailableException('Penyimpanan data kebun belum tersedia.');
    }
    if (this.resetLocks.has(user.id)) {
      throw new ConflictException(
        'Mulai ulang data demo sedang berlangsung oleh sesi panitia lain. Tunggu beberapa saat lalu muat ulang halaman.',
      );
    }
    this.resetLocks.add(user.id);
    try {
      const result = await resetCompetitionDemoData(this.firestore.db, user.id);
      return {
        reset: true,
        isDemo: true,
        ...result,
      };
    } finally {
      this.resetLocks.delete(user.id);
    }
  }
}

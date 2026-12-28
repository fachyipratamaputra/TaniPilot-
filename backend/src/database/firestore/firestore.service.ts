import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  App,
  Credential,
  applicationDefault,
  cert,
  deleteApp,
  getApps,
  initializeApp,
} from 'firebase-admin/app';
import { Firestore, getFirestore } from 'firebase-admin/firestore';

const APP_NAME = 'tanipilot';
const PING_TIMEOUT_MS = 10_000;

let activeInstances = 0;

export type FirebaseCredentialSource =
  | 'emulator'
  | 'service_account_json'
  | 'service_account_env'
  | 'application_default';

export interface ResolvedFirebaseCredential {
  mode: FirebaseCredentialSource;
  credential?: Credential;
}

export function normalizePrivateKey(raw: string): string {
  let normalized = raw.trim();
  if (
    (normalized.startsWith('"') && normalized.endsWith('"')) ||
    (normalized.startsWith("'") && normalized.endsWith("'"))
  ) {
    normalized = normalized.slice(1, -1).trim();
  }
  return normalized.replace(/\\n/g, '\n');
}

/**
 * Resolusi kredensial Firebase Admin SDK dengan urutan prioritas eksplisit:
 * 1. FIRESTORE_EMULATOR_HOST -> mode emulator tanpa kredensial.
 * 2. FIREBASE_SERVICE_ACCOUNT_JSON -> cert(...) dari JSON service account.
 * 3. FIREBASE_CLIENT_EMAIL + FIREBASE_PRIVATE_KEY -> cert(...).
 * 4. Fallback -> applicationDefault() (GOOGLE_APPLICATION_CREDENTIALS / ADC).
 *
 * Seluruh pesan error disanitasi agar tidak membocorkan isi credential.
 */
export function resolveFirebaseCredential(
  env: NodeJS.ProcessEnv,
  projectId: string,
): ResolvedFirebaseCredential {
  if (env.FIRESTORE_EMULATOR_HOST?.trim()) {
    return { mode: 'emulator' };
  }

  const rawJson = env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (rawJson) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawJson);
    } catch {
      throw new Error(
        'Konfigurasi FIREBASE_SERVICE_ACCOUNT_JSON tidak valid (format JSON gagal diparsing).',
      );
    }

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error(
        'Konfigurasi FIREBASE_SERVICE_ACCOUNT_JSON harus berupa objek JSON service account.',
      );
    }

    const record = parsed as Record<string, unknown>;
    const clientEmail =
      typeof record.client_email === 'string'
        ? record.client_email.trim()
        : typeof record.clientEmail === 'string'
          ? record.clientEmail.trim()
          : '';
    const rawPrivateKey =
      typeof record.private_key === 'string'
        ? record.private_key
        : typeof record.privateKey === 'string'
          ? record.privateKey
          : '';
    const saProjectId =
      typeof record.project_id === 'string' && record.project_id.trim()
        ? record.project_id.trim()
        : typeof record.projectId === 'string' && record.projectId.trim()
          ? record.projectId.trim()
          : projectId;

    if (!clientEmail || !rawPrivateKey.trim()) {
      throw new Error(
        'Konfigurasi FIREBASE_SERVICE_ACCOUNT_JSON tidak lengkap: wajib memuat client_email dan private_key.',
      );
    }

    return {
      mode: 'service_account_json',
      credential: cert({
        projectId: saProjectId,
        clientEmail,
        privateKey: normalizePrivateKey(rawPrivateKey),
      }),
    };
  }

  const clientEmail = env.FIREBASE_CLIENT_EMAIL?.trim() ?? '';
  const rawPrivateKey = env.FIREBASE_PRIVATE_KEY?.trim() ?? '';
  if (clientEmail || rawPrivateKey) {
    if (!clientEmail) {
      throw new Error(
        'Konfigurasi kredensial Firebase tidak lengkap: FIREBASE_CLIENT_EMAIL wajib diisi bersama FIREBASE_PRIVATE_KEY.',
      );
    }
    if (!rawPrivateKey) {
      throw new Error(
        'Konfigurasi kredensial Firebase tidak lengkap: FIREBASE_PRIVATE_KEY wajib diisi bersama FIREBASE_CLIENT_EMAIL.',
      );
    }

    return {
      mode: 'service_account_env',
      credential: cert({
        projectId,
        clientEmail,
        privateKey: normalizePrivateKey(rawPrivateKey),
      }),
    };
  }

  return {
    mode: 'application_default',
    credential: applicationDefault(),
  };
}

/**
 * Satu-satunya titik inisialisasi Firebase Admin SDK. Memakai database `(default)`.
 * Mendukung emulator lokal, service account dari environment variable (Vercel Serverless),
 * maupun Application Default Credentials (GOOGLE_APPLICATION_CREDENTIALS).
 */
@Injectable()
export class FirestoreService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(FirestoreService.name);
  private readonly app: App | null = null;
  private readonly firestore: Firestore | null = null;
  private connected = false;
  public readonly isConfigured: boolean;
  public readonly projectId: string;

  constructor() {
    this.projectId = process.env.FIREBASE_PROJECT_ID?.trim() ?? '';
    this.isConfigured = Boolean(this.projectId);
    if (!this.isConfigured) return;

    const existing = getApps().find((app) => app.name === APP_NAME);
    if (existing) {
      this.app = existing;
    } else {
      const resolved = resolveFirebaseCredential(process.env, this.projectId);
      this.app = initializeApp(
        {
          projectId: this.projectId,
          ...(resolved.credential ? { credential: resolved.credential } : {}),
        },
        APP_NAME,
      );
      this.logger.log(`Firebase Admin app "${APP_NAME}" diinisialisasi (mode=${resolved.mode}).`);
    }
    this.firestore = getFirestore(this.app);
    activeInstances += 1;
  }

  get db(): Firestore {
    if (!this.firestore) {
      throw new ServiceUnavailableException(
        'Firestore belum dikonfigurasi. Lengkapi FIREBASE_PROJECT_ID di backend/.env.',
      );
    }
    return this.firestore;
  }

  async onModuleInit(): Promise<void> {
    if (!this.isConfigured) {
      this.logger.warn(
        'FIREBASE_PROJECT_ID belum dikonfigurasi. Backend berjalan tanpa koneksi Firestore.',
      );
      return;
    }

    let timer: NodeJS.Timeout | undefined;
    try {
      await Promise.race([
        this.db.collection('_health').limit(1).get(),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error('timeout')), PING_TIMEOUT_MS);
        }),
      ]);
      this.connected = true;
      this.logger.log(`Terhubung ke Firestore (project ${this.projectId}).`);
    } catch (error) {
      this.logger.error(
        `Gagal terhubung ke Firestore saat startup: ${error instanceof Error ? error.message : String(error)}`,
      );
    } finally {
      clearTimeout(timer);
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (!this.app) return;
    activeInstances -= 1;
    if (activeInstances === 0) {
      await deleteApp(this.app);
    }
  }

  isConnected(): boolean {
    return this.connected;
  }
}

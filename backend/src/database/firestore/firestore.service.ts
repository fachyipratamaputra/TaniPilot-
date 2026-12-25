import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import { App, applicationDefault, deleteApp, getApps, initializeApp } from 'firebase-admin/app';
import { Firestore, getFirestore } from 'firebase-admin/firestore';

const APP_NAME = 'tanipilot';
const PING_TIMEOUT_MS = 10_000;

let activeInstances = 0;

/**
 * Satu-satunya titik inisialisasi Firebase Admin SDK. Memakai database `(default)`.
 * Kredensial diambil dari Application Default Credentials (GOOGLE_APPLICATION_CREDENTIALS),
 * atau tanpa kredensial bila FIRESTORE_EMULATOR_HOST di-set.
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

    const usingEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST?.trim());
    const existing = getApps().find((app) => app.name === APP_NAME);
    this.app =
      existing ??
      initializeApp(
        {
          projectId: this.projectId,
          ...(usingEmulator ? {} : { credential: applicationDefault() }),
        },
        APP_NAME,
      );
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

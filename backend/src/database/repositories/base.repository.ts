import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type {
  DocumentReference,
  DocumentSnapshot,
  Query,
  Transaction,
} from 'firebase-admin/firestore';
import { decodeDoc, normalizeId } from '../firestore/codec';
import { FirestoreService } from '../firestore/firestore.service';
import {
  decodeReportCursor,
  encodeReportCursor,
  type CursorPage,
} from '../../common/report-pagination';

export interface OwnedMessages {
  notFound: string;
  forbidden: string;
}

export abstract class BaseRepository {
  constructor(protected readonly firestore: FirestoreService) {}

  protected get db() {
    return this.firestore.db;
  }

  protected col(collection: string) {
    return this.db.collection(collection);
  }

  protected ref(collection: string, id: string): DocumentReference {
    return this.col(collection).doc(normalizeId(id));
  }

  /** ID yang tidak sah (kosong / mengandung '/') diperlakukan sebagai tidak ditemukan. */
  private isValidId(id: unknown): id is string {
    return typeof id === 'string' && id.trim() !== '' && !id.includes('/');
  }

  protected async findById<T>(collection: string, id: string, tx?: Transaction): Promise<T | null> {
    if (!this.isValidId(id)) return null;
    const ref = this.ref(collection, id);
    const snapshot = tx ? await tx.get(ref) : await ref.get();
    return snapshot.exists ? decodeDoc<T>(snapshot.data()!) : null;
  }

  /**
   * Admin SDK melewati Security Rules, jadi setiap akses lewat ID wajib melalui pemeriksaan ini.
   * 404 bila tidak ada, 403 bila milik pengguna lain (perilaku API lama).
   */
  protected async getOwned<T extends { ownerId: string }>(
    collection: string,
    ownerId: string,
    id: string,
    messages: OwnedMessages,
    tx?: Transaction,
  ): Promise<T> {
    this.requireOwnerId(ownerId);
    const entity = await this.findById<T>(collection, id, tx);
    if (!entity) throw new NotFoundException(messages.notFound);
    if (entity.ownerId !== ownerId) throw new ForbiddenException(messages.forbidden);
    return entity;
  }

  protected requireOwnerId(ownerId: string): void {
    if (!ownerId) throw new ForbiddenException('Identitas pengguna tidak tersedia.');
  }

  protected async list<T>(query: Query, tx?: Transaction): Promise<T[]> {
    const snapshot = tx ? await tx.get(query) : await query.get();
    return snapshot.docs.map((doc) => decodeDoc<T>(doc.data()));
  }

  private readonly pageLogger = new Logger('ReportPagination');

  protected async listCursorPage<T extends { ownerId: string }>(
    collection: string,
    query: Query,
    ownerId: string,
    options: {
      cursor?: string;
      limit: number;
      cursorScope: string;
      isValidCursor?: (snapshot: DocumentSnapshot) => boolean;
    },
  ): Promise<CursorPage<T>> {
    this.requireOwnerId(ownerId);
    let cursorId: string | null = null;
    if (options.cursor) {
      const decodedCursor = decodeReportCursor(options.cursor);
      if (!decodedCursor || decodedCursor.scope !== options.cursorScope) {
        throw new BadRequestException('Cursor halaman tidak sesuai dengan filter laporan.');
      }
      cursorId = decodedCursor.id;
    }

    try {
      if (cursorId) {
        const cursorSnapshot = await this.ref(collection, cursorId).get();
        if (
          !cursorSnapshot.exists ||
          cursorSnapshot.get('ownerId') !== ownerId ||
          (options.isValidCursor && !options.isValidCursor(cursorSnapshot))
        ) {
          throw new BadRequestException('Cursor halaman tidak valid atau sudah kedaluwarsa.');
        }
        query = query.startAfter(cursorSnapshot);
      }

      const snapshot = await query.limit(options.limit + 1).get();
      const hasMore = snapshot.docs.length > options.limit;
      const docs = snapshot.docs.slice(0, options.limit);
      const lastDocument = docs.at(-1);
      return {
        items: docs.map((doc) => decodeDoc<T>(doc.data())),
        nextCursor:
          hasMore && lastDocument
            ? encodeReportCursor(lastDocument.id, options.cursorScope)
            : null,
        hasMore,
      };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      const code = (error as { code?: unknown } | null)?.code;
      this.pageLogger.warn(`Query pagination gagal pada koleksi ${collection} (code=${String(code ?? 'unknown')}).`);
      if (code === 9 || code === 'failed-precondition') {
        throw new ServiceUnavailableException(
          'Indeks laporan belum siap di database. Silakan coba beberapa saat lagi.',
        );
      }
      throw new ServiceUnavailableException(
        'Gagal memuat halaman laporan dari database. Silakan coba beberapa saat lagi.',
      );
    }
  }

  protected ownedBy(collection: string, ownerId: string): Query {
    this.requireOwnerId(ownerId);
    return this.col(collection).where('ownerId', '==', ownerId);
  }

  protected async count(query: Query): Promise<number> {
    return (await query.count().get()).data().count;
  }

  /** Ambil banyak dokumen sekaligus, hanya yang dimiliki ownerId. */
  protected async getManyOwned<T extends { id: string; ownerId: string }>(
    collection: string,
    ownerId: string,
    ids: Array<string | null | undefined>,
  ): Promise<Map<string, T>> {
    const unique = [...new Set(ids.filter((id): id is string => this.isValidId(id)))];
    if (unique.length === 0) return new Map();
    const snapshots = await this.db.getAll(...unique.map((id) => this.ref(collection, id)));
    return new Map(
      snapshots
        .filter((s) => s.exists)
        .map((s) => decodeDoc<T>(s.data()!))
        .filter((entity) => entity.ownerId === ownerId)
        .map((entity) => [entity.id, entity]),
    );
  }
}

import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { DocumentReference, Query, Transaction } from 'firebase-admin/firestore';
import { decodeDoc, normalizeId } from '../firestore/codec';
import { FirestoreService } from '../firestore/firestore.service';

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

import { Injectable, NotFoundException } from '@nestjs/common';
import type { Query, Transaction } from 'firebase-admin/firestore';
import type { CropType } from '../../common/domain.enums';
import { COLLECTIONS } from '../firestore/collections';
import { definedOnly, newId, normalizeId, now, uniqueKeys } from '../firestore/codec';
import type {
  Approval,
  Block,
  Detection,
  Orchard,
  StockMovement,
  WorkRealization,
  WorkSchedule,
} from '../firestore/entities';
import { FirestoreService } from '../firestore/firestore.service';
import { BaseRepository } from './base.repository';

export const ORCHARD_MESSAGES = {
  notFound: 'Data kebun tidak ditemukan.',
  forbidden: 'Anda tidak memiliki akses ke kebun ini.',
};
export const PARENT_ORCHARD_MESSAGES = {
  notFound: 'Kebun induk tidak ditemukan.',
  forbidden: ORCHARD_MESSAGES.forbidden,
};
export const BLOCK_MESSAGES = {
  notFound: 'Data blok tidak ditemukan.',
  forbidden: 'Anda tidak memiliki akses ke blok ini.',
};

export type NewOrchard = Omit<Orchard, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>;
export type NewBlock = Omit<Block, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>;

/** Urutan nama mengikuti locale, mendekati collation PostgreSQL lama. */
export const compareText = (a: string, b: string): number => a.localeCompare(b, 'id');

export type OrchardRef = {
  id: string;
  name: string;
  location: string;
  primaryCrop: CropType;
};

export const orchardRef = (o: Orchard): OrchardRef => ({
  id: o.id,
  name: o.name,
  location: o.location,
  primaryCrop: o.primaryCrop,
});

@Injectable()
export class FarmRepository extends BaseRepository {
  constructor(firestore: FirestoreService) {
    super(firestore);
  }

  // ---------- Kebun ----------

  getOrchard(ownerId: string, id: string, messages = ORCHARD_MESSAGES): Promise<Orchard> {
    return this.getOwned<Orchard>(COLLECTIONS.orchards, ownerId, id, messages);
  }

  /** Semua kebun milik pengguna, terbaru dahulu. */
  async listOrchards(ownerId: string, options: { includeSimulation?: boolean } = {}) {
    const all = await this.list<Orchard>(this.ownedBy(COLLECTIONS.orchards, ownerId));
    return all
      .filter((o) => options.includeSimulation || !o.isSimulation)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  countOrchards(ownerId: string): Promise<number> {
    return this.count(
      this.ownedBy(COLLECTIONS.orchards, ownerId).where('isSimulation', '==', false),
    );
  }

  /** Jumlah seluruh blok (termasuk simulasi), setara `_count.blocks`. */
  countBlocksInOrchard(ownerId: string, orchardId: string): Promise<number> {
    return this.count(
      this.ownedBy(COLLECTIONS.blocks, ownerId).where('orchardId', '==', normalizeId(orchardId)),
    );
  }

  async createOrchard(ownerId: string, data: NewOrchard): Promise<Orchard> {
    this.requireOwnerId(ownerId);
    const timestamp = now();
    const orchard: Orchard = {
      ...data,
      id: newId(),
      ownerId,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    await this.ref(COLLECTIONS.orchards, orchard.id).create(orchard);
    return orchard;
  }

  updateOrchard(ownerId: string, id: string, patch: Partial<NewOrchard>): Promise<Orchard> {
    return this.db.runTransaction(async (tx) => {
      const existing = await this.getOwned<Orchard>(
        COLLECTIONS.orchards,
        ownerId,
        id,
        ORCHARD_MESSAGES,
        tx,
      );
      const changes = { ...definedOnly(patch), updatedAt: now() };
      tx.update(this.ref(COLLECTIONS.orchards, id), changes);
      return { ...existing, ...changes };
    });
  }

  /** Cascade atomik: blok, deteksi, jadwal, approval, realisasi ikut terhapus. */
  async deleteOrchard(ownerId: string, id: string): Promise<void> {
    await this.db.runTransaction(async (tx) => {
      await this.getOwned<Orchard>(COLLECTIONS.orchards, ownerId, id, ORCHARD_MESSAGES, tx);
      const blocks = await this.list<Block>(
        this.ownedBy(COLLECTIONS.blocks, ownerId).where('orchardId', '==', normalizeId(id)),
        tx,
      );
      const sessions = await this.list<{ id: string }>(
        this.ownedBy(COLLECTIONS.recommendationSessions, ownerId).where(
          'orchardId',
          '==',
          normalizeId(id),
        ),
        tx,
      );
      await this.cascadeBlocks(tx, ownerId, blocks.map((b) => b.id));
      for (const s of sessions) tx.delete(this.ref(COLLECTIONS.recommendationSessions, s.id));
      tx.delete(this.ref(COLLECTIONS.orchards, id));
    });
  }

  // ---------- Blok ----------

  getBlock(ownerId: string, id: string, messages = BLOCK_MESSAGES): Promise<Block> {
    return this.getOwned<Block>(COLLECTIONS.blocks, ownerId, id, messages);
  }

  /** Blok non-simulasi milik pengguna (tanpa urutan khusus). */
  async listBlocks(ownerId: string, orchardId?: string): Promise<Block[]> {
    let query: Query = this.ownedBy(COLLECTIONS.blocks, ownerId);
    if (orchardId) query = query.where('orchardId', '==', normalizeId(orchardId));
    const blocks = await this.list<Block>(query);
    return blocks.filter((b) => !b.isSimulation);
  }

  countBlocks(ownerId: string): Promise<number> {
    return this.count(this.ownedBy(COLLECTIONS.blocks, ownerId).where('isSimulation', '==', false));
  }

  getOrchardsByIds(ownerId: string, ids: string[]) {
    return this.getManyOwned<Orchard>(COLLECTIONS.orchards, ownerId, ids);
  }

  getBlocksByIds(ownerId: string, ids: string[]) {
    return this.getManyOwned<Block>(COLLECTIONS.blocks, ownerId, ids);
  }

  createBlock(ownerId: string, data: NewBlock): Promise<Block> {
    return this.db.runTransaction(async (tx) => {
      const orchard = await this.getOwned<Orchard>(
        COLLECTIONS.orchards,
        ownerId,
        data.orchardId,
        PARENT_ORCHARD_MESSAGES,
        tx,
      );
      const timestamp = now();
      const block: Block = {
        ...data,
        orchardId: orchard.id,
        id: newId(),
        ownerId,
        createdAt: timestamp,
        updatedAt: timestamp,
      };
      tx.create(this.ref(COLLECTIONS.blocks, block.id), block);
      return block;
    });
  }

  updateBlock(ownerId: string, id: string, patch: Partial<NewBlock>): Promise<Block> {
    return this.db.runTransaction(async (tx) => {
      const existing = await this.getOwned<Block>(
        COLLECTIONS.blocks,
        ownerId,
        id,
        BLOCK_MESSAGES,
        tx,
      );
      const changes = { ...definedOnly(patch), updatedAt: now() };
      if (changes.orchardId) {
        const target = await this.getOwned<Orchard>(
          COLLECTIONS.orchards,
          ownerId,
          changes.orchardId,
          PARENT_ORCHARD_MESSAGES,
          tx,
        );
        changes.orchardId = target.id;
      }
      tx.update(this.ref(COLLECTIONS.blocks, id), changes);
      return { ...existing, ...changes };
    });
  }

  async deleteBlock(ownerId: string, id: string): Promise<void> {
    await this.db.runTransaction(async (tx) => {
      const block = await this.getOwned<Block>(
        COLLECTIONS.blocks,
        ownerId,
        id,
        BLOCK_MESSAGES,
        tx,
      );
      await this.cascadeBlocks(tx, ownerId, [block.id]);
    });
  }

  /**
   * Setara ON DELETE CASCADE / SET NULL PostgreSQL. Semua pembacaan dilakukan sebelum penulisan.
   * Semua dalam satu transaksi, sehingga gagal utuh bila melampaui batas ukuran transaksi.
   */
  private async cascadeBlocks(tx: Transaction, ownerId: string, blockIds: string[]): Promise<void> {
    if (blockIds.length === 0) return;
    const childrenOf = async <T>(collection: string, field: string, ids: string[]) => {
      const results: T[] = [];
      for (let i = 0; i < ids.length; i += 30) {
        const query = this.ownedBy(collection, ownerId).where(field, 'in', ids.slice(i, i + 30));
        results.push(...(await this.list<T>(query, tx)));
      }
      return results;
    };

    const detections = await childrenOf<Detection>(COLLECTIONS.detections, 'blockId', blockIds);
    const schedules = await childrenOf<WorkSchedule>(COLLECTIONS.workSchedules, 'blockId', blockIds);
    const scheduleIds = schedules.map((s) => s.id);
    const approvals = await childrenOf<Approval>(
      COLLECTIONS.approvals,
      'workScheduleId',
      scheduleIds,
    );
    const realizations = await childrenOf<WorkRealization>(
      COLLECTIONS.workRealizations,
      'workScheduleId',
      scheduleIds,
    );
    const movements = await childrenOf<StockMovement>(
      COLLECTIONS.stockMovements,
      'realizationId',
      realizations.map((r) => r.id),
    );

    for (const m of movements) {
      tx.update(this.ref(COLLECTIONS.stockMovements, m.id), { realizationId: null });
    }
    for (const r of realizations) {
      tx.delete(this.ref(COLLECTIONS.workRealizations, r.id));
      for (const key of [
        uniqueKeys.realizationSchedule(r.workScheduleId),
        uniqueKeys.realizationIdempotency(r.idempotencyKey),
        uniqueKeys.movementRealization(r.id),
      ]) {
        tx.delete(this.ref(COLLECTIONS.uniqueKeys, key));
      }
    }
    for (const a of approvals) tx.delete(this.ref(COLLECTIONS.approvals, a.id));
    for (const s of schedules) tx.delete(this.ref(COLLECTIONS.workSchedules, s.id));
    for (const d of detections) tx.delete(this.ref(COLLECTIONS.detections, d.id));
    for (const id of blockIds) tx.delete(this.ref(COLLECTIONS.blocks, id));
  }

  /** Melempar 404 bila blok tidak ada; dipakai pemanggil yang punya pesan sendiri. */
  async requireBlockWithOrchard(ownerId: string, blockId: string, messages = BLOCK_MESSAGES) {
    const block = await this.getBlock(ownerId, blockId, messages);
    const orchard = await this.findById<Orchard>(COLLECTIONS.orchards, block.orchardId);
    if (!orchard) throw new NotFoundException(PARENT_ORCHARD_MESSAGES.notFound);
    return { ...block, orchard };
  }
}

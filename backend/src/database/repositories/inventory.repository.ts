import { BadRequestException, Injectable } from '@nestjs/common';
import type { InventoryCategory, MovementType } from '../../common/domain.enums';
import { COLLECTIONS } from '../firestore/collections';
import { definedOnly, newId, normalizeId, now } from '../firestore/codec';
import type { InventoryItem, StockMovement } from '../firestore/entities';
import { FirestoreService } from '../firestore/firestore.service';
import {
  reportPageScope,
  type CursorPage,
  type ReportPageQuery,
} from '../../common/report-pagination';
import { BaseRepository } from './base.repository';
import { compareText } from './farm.repository';

export const ITEM_MESSAGES = {
  notFound: 'Produk stok tidak ditemukan.',
  forbidden: 'Anda tidak memiliki akses ke data stok ini.',
};
const ITEM_MUTATION_MESSAGES = {
  notFound: ITEM_MESSAGES.notFound,
  forbidden: 'Anda tidak memiliki akses ke produk stok ini.',
};

export type NewInventoryItem = Omit<InventoryItem, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>;

@Injectable()
export class InventoryRepository extends BaseRepository {
  constructor(firestore: FirestoreService) {
    super(firestore);
  }

  getItem(ownerId: string, id: string, messages = ITEM_MESSAGES): Promise<InventoryItem> {
    return this.getOwned<InventoryItem>(COLLECTIONS.inventory, ownerId, id, messages);
  }

  /** Stok non-simulasi, urut nama produk. */
  async listItems(ownerId: string, category?: InventoryCategory): Promise<InventoryItem[]> {
    const items = await this.list<InventoryItem>(this.ownedBy(COLLECTIONS.inventory, ownerId));
    return items
      .filter((i) => !i.isSimulation && (!category || i.category === category))
      .sort((a, b) => compareText(a.productName, b.productName));
  }

  getItemsByIds(ownerId: string, ids: Array<string | null>) {
    return this.getManyOwned<InventoryItem>(COLLECTIONS.inventory, ownerId, ids);
  }

  /** Produk + mutasi stok awal ditulis atomik. */
  async createItem(ownerId: string, data: NewInventoryItem): Promise<InventoryItem> {
    this.requireOwnerId(ownerId);
    const timestamp = now();
    const item: InventoryItem = {
      ...data,
      id: newId(),
      ownerId,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    const batch = this.db.batch();
    batch.create(this.ref(COLLECTIONS.inventory, item.id), item);
    if (item.currentStock > 0) {
      const movement: StockMovement = {
        id: newId(),
        ownerId,
        itemId: item.id,
        realizationId: null,
        movementType: 'IN',
        quantityChange: item.currentStock,
        balanceAfter: item.currentStock,
        referenceNote: 'Stok awal saat pendaftaran produk',
        createdAt: timestamp,
      };
      batch.create(this.ref(COLLECTIONS.stockMovements, movement.id), movement);
    }
    await batch.commit();
    return item;
  }

  /** Metadata saja; currentStock hanya berubah lewat mutasi atau realisasi. */
  updateItem(
    ownerId: string,
    id: string,
    patch: Partial<Omit<NewInventoryItem, 'currentStock'>>,
  ): Promise<InventoryItem> {
    return this.db.runTransaction(async (tx) => {
      const existing = await this.getOwned<InventoryItem>(
        COLLECTIONS.inventory,
        ownerId,
        id,
        ITEM_MESSAGES,
        tx,
      );
      const changes = { ...definedOnly(patch), updatedAt: now() };
      tx.update(this.ref(COLLECTIONS.inventory, id), changes);
      return { ...existing, ...changes };
    });
  }

  listMovements(
    ownerId: string,
    options: { itemId?: string; limit: number },
  ): Promise<StockMovement[]> {
    let query = this.ownedBy(COLLECTIONS.stockMovements, ownerId);
    if (options.itemId) query = query.where('itemId', '==', normalizeId(options.itemId));
    return this.list<StockMovement>(query.orderBy('createdAt', 'desc').limit(options.limit));
  }

  listMovementsPage(
    ownerId: string,
    options: ReportPageQuery,
  ): Promise<CursorPage<StockMovement>> {
    let query = this.ownedBy(COLLECTIONS.stockMovements, ownerId);
    if (options.fromDate) query = query.where('createdAt', '>=', options.fromDate);
    if (options.toDate) query = query.where('createdAt', '<=', options.toDate);
    return this.listCursorPage(
      COLLECTIONS.stockMovements,
      query.orderBy('createdAt', 'desc'),
      ownerId,
      {
        ...options,
        cursorScope: reportPageScope(ownerId, COLLECTIONS.stockMovements, 'createdAt:desc', options),
      },
    );
  }

  async listMovementsSince(ownerId: string, since: Date, limit: number): Promise<StockMovement[]> {
    return this.list<StockMovement>(
      this.ownedBy(COLLECTIONS.stockMovements, ownerId)
        .where('createdAt', '>=', since)
        .orderBy('createdAt', 'desc')
        .limit(limit),
    );
  }

  applyMovement(
    ownerId: string,
    input: {
      itemId: string;
      movementType: Extract<MovementType, 'IN' | 'ADJUSTMENT'>;
      quantityChange: number;
      referenceNote: string | null;
    },
  ): Promise<{ item: InventoryItem; movement: StockMovement }> {
    if (!Number.isFinite(input.quantityChange) || input.quantityChange === 0) {
      throw new BadRequestException('Jumlah perubahan stok tidak boleh nol.');
    }
    return this.db.runTransaction(async (tx) => {
      const item = await this.getOwned<InventoryItem>(
        COLLECTIONS.inventory,
        ownerId,
        input.itemId,
        ITEM_MUTATION_MESSAGES,
        tx,
      );
      const balanceAfter = item.currentStock + input.quantityChange;
      if (balanceAfter < 0) {
        throw new BadRequestException(
          `Mutasi ditolak: stok aktual (${item.currentStock} ${item.unit}) tidak mencukupi untuk pengurangan (${Math.abs(input.quantityChange)} ${item.unit}).`,
        );
      }
      const timestamp = now();
      const movement: StockMovement = {
        id: newId(),
        ownerId,
        itemId: item.id,
        realizationId: null,
        movementType: input.movementType,
        quantityChange: input.quantityChange,
        balanceAfter,
        referenceNote: input.referenceNote,
        createdAt: timestamp,
      };
      tx.update(this.ref(COLLECTIONS.inventory, item.id), {
        currentStock: balanceAfter,
        updatedAt: timestamp,
      });
      tx.create(this.ref(COLLECTIONS.stockMovements, movement.id), movement);
      return { item: { ...item, currentStock: balanceAfter, updatedAt: timestamp }, movement };
    });
  }
}

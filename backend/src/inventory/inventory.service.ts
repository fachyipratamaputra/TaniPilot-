import { BadRequestException, Injectable } from '@nestjs/common';
import type { InventoryCategory } from '../common/domain.enums';
import type { ReportPageQuery } from '../common/report-pagination';
import { InventoryRepository } from '../database/repositories/inventory.repository';
import {
  CreateInventoryItemDto,
  CreateStockMovementDto,
  UpdateInventoryItemDto,
} from './dto/inventory.dto';

function enrichItem<T extends { currentStock: number; minimumStock: number }>(item: T) {
  return {
    ...item,
    isLowStock: item.currentStock <= item.minimumStock,
  };
}

@Injectable()
export class InventoryService {
  constructor(private readonly inventory: InventoryRepository) {}

  async findAllByOwner(ownerId: string, category?: InventoryCategory, lowStockOnly?: boolean) {
    const items = await this.inventory.listItems(ownerId, category);
    const enriched = items.map(enrichItem);
    return lowStockOnly ? enriched.filter((item) => item.isLowStock) : enriched;
  }

  async create(ownerId: string, dto: CreateInventoryItemDto) {
    const created = await this.inventory.createItem(ownerId, {
      productName: dto.productName.trim(),
      category: dto.category,
      activeIngredient: dto.activeIngredient?.trim() || null,
      currentStock: dto.initialStock ?? 0,
      unit: dto.unit.trim(),
      minimumStock: dto.minimumStock,
      notes: dto.notes?.trim() || null,
      isSimulation: false,
    });
    return enrichItem(created);
  }

  async findOneOwned(ownerId: string, id: string) {
    const item = await this.inventory.getItem(ownerId, id);
    const movements = await this.inventory.listMovements(ownerId, { itemId: item.id, limit: 50 });
    return enrichItem({ ...item, movements });
  }

  async update(ownerId: string, id: string, dto: UpdateInventoryItemDto) {
    const updated = await this.inventory.updateItem(ownerId, id, {
      productName: dto.productName?.trim(),
      category: dto.category,
      activeIngredient:
        dto.activeIngredient === undefined ? undefined : dto.activeIngredient.trim() || null,
      unit: dto.unit?.trim(),
      minimumStock: dto.minimumStock,
      notes: dto.notes === undefined ? undefined : dto.notes.trim() || null,
    });
    return enrichItem(updated);
  }

  async listMovements(ownerId: string, itemId?: string) {
    if (itemId) {
      await this.inventory.getItem(ownerId, itemId);
    }

    const movements = await this.inventory.listMovements(ownerId, { itemId, limit: 100 });
    return this.attachMovementItems(ownerId, movements);
  }

  async listMovementsPage(ownerId: string, options: ReportPageQuery) {
    const page = await this.inventory.listMovementsPage(ownerId, options);
    return {
      ...page,
      items: await this.attachMovementItems(ownerId, page.items),
    };
  }

  private async attachMovementItems<T extends { itemId: string }>(ownerId: string, movements: T[]) {
    const items = await this.inventory.getItemsByIds(
      ownerId,
      movements.map((movement) => movement.itemId),
    );
    return movements.map((movement) => {
      const item = items.get(movement.itemId);
      return {
        ...movement,
        item: item
          ? {
              id: item.id,
              productName: item.productName,
              unit: item.unit,
              category: item.category,
            }
          : null,
      };
    });
  }

  async recordMovement(ownerId: string, dto: CreateStockMovementDto) {
    if (dto.quantityChange === 0) {
      throw new BadRequestException('Jumlah perubahan stok tidak boleh nol.');
    }

    if (dto.movementType === 'IN' && dto.quantityChange <= 0) {
      throw new BadRequestException('Barang masuk (IN) harus bernilai lebih dari 0.');
    }

    const { item, movement } = await this.inventory.applyMovement(ownerId, {
      itemId: dto.itemId,
      movementType: dto.movementType,
      quantityChange: dto.quantityChange,
      referenceNote: dto.referenceNote?.trim() || null,
    });
    return { item: enrichItem(item), movement };
  }
}

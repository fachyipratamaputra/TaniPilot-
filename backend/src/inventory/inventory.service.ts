import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InventoryCategory } from '../generated/prisma/client';
import { PrismaService } from '../database/prisma.service';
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
  constructor(private readonly prisma: PrismaService) {}

  async findAllByOwner(ownerId: string, category?: InventoryCategory, lowStockOnly?: boolean) {
    const items = await this.prisma.inventoryItem.findMany({
      where: {
        ownerId,
        isSimulation: false,
        ...(category ? { category } : {}),
      },
      orderBy: [{ productName: 'asc' }],
    });

    const enriched = items.map(enrichItem);
    return lowStockOnly ? enriched.filter((item) => item.isLowStock) : enriched;
  }

  async create(ownerId: string, dto: CreateInventoryItemDto) {
    const initialStock = dto.initialStock ?? 0;

    return this.prisma.$transaction(async (tx) => {
      const created = await tx.inventoryItem.create({
        data: {
          ownerId,
          productName: dto.productName.trim(),
          category: dto.category,
          activeIngredient: dto.activeIngredient?.trim() || null,
          currentStock: initialStock,
          unit: dto.unit.trim(),
          minimumStock: dto.minimumStock,
          notes: dto.notes?.trim() || null,
          isSimulation: false,
        },
      });

      if (initialStock > 0) {
        await tx.stockMovement.create({
          data: {
            ownerId,
            itemId: created.id,
            movementType: 'IN',
            quantityChange: initialStock,
            balanceAfter: initialStock,
            referenceNote: 'Stok awal saat pendaftaran produk',
          },
        });
      }

      return enrichItem(created);
    });
  }

  async findOneOwned(ownerId: string, id: string) {
    const item = await this.prisma.inventoryItem.findUnique({
      where: { id },
      include: {
        movements: {
          orderBy: { createdAt: 'desc' },
          take: 50,
        },
      },
    });

    if (!item) {
      throw new NotFoundException('Produk stok tidak ditemukan.');
    }

    if (item.ownerId !== ownerId) {
      throw new ForbiddenException('Anda tidak memiliki akses ke data stok ini.');
    }

    return enrichItem(item);
  }

  async update(ownerId: string, id: string, dto: UpdateInventoryItemDto) {
    await this.findOneOwned(ownerId, id);

    const updated = await this.prisma.inventoryItem.update({
      where: { id },
      data: {
        ...(dto.productName !== undefined ? { productName: dto.productName.trim() } : {}),
        ...(dto.category !== undefined ? { category: dto.category } : {}),
        ...(dto.activeIngredient !== undefined
          ? { activeIngredient: dto.activeIngredient.trim() || null }
          : {}),
        ...(dto.unit !== undefined ? { unit: dto.unit.trim() } : {}),
        ...(dto.minimumStock !== undefined ? { minimumStock: dto.minimumStock } : {}),
        ...(dto.notes !== undefined ? { notes: dto.notes.trim() || null } : {}),
      },
    });

    return enrichItem(updated);
  }

  async listMovements(ownerId: string, itemId?: string) {
    if (itemId) {
      await this.findOneOwned(ownerId, itemId);
    }

    return this.prisma.stockMovement.findMany({
      where: {
        ownerId,
        ...(itemId ? { itemId } : {}),
      },
      include: {
        item: {
          select: { id: true, productName: true, unit: true, category: true },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  async recordMovement(ownerId: string, dto: CreateStockMovementDto) {
    if (dto.quantityChange === 0) {
      throw new BadRequestException('Jumlah perubahan stok tidak boleh nol.');
    }

    if (dto.movementType === 'IN' && dto.quantityChange <= 0) {
      throw new BadRequestException('Barang masuk (IN) harus bernilai lebih dari 0.');
    }

    return this.prisma.$transaction(async (tx) => {
      const item = await tx.inventoryItem.findUnique({ where: { id: dto.itemId } });
      if (!item) {
        throw new NotFoundException('Produk stok tidak ditemukan.');
      }
      if (item.ownerId !== ownerId) {
        throw new ForbiddenException('Anda tidak memiliki akses ke produk stok ini.');
      }

      const balanceAfter = item.currentStock + dto.quantityChange;
      if (balanceAfter < 0) {
        throw new BadRequestException(
          `Mutasi ditolak: stok aktual (${item.currentStock} ${item.unit}) tidak mencukupi untuk pengurangan (${Math.abs(dto.quantityChange)} ${item.unit}).`,
        );
      }

      const updatedItem = await tx.inventoryItem.update({
        where: { id: item.id },
        data: { currentStock: balanceAfter },
      });

      const movement = await tx.stockMovement.create({
        data: {
          ownerId,
          itemId: item.id,
          movementType: dto.movementType,
          quantityChange: dto.quantityChange,
          balanceAfter,
          referenceNote: dto.referenceNote?.trim() || null,
        },
      });

      return {
        item: enrichItem(updatedItem),
        movement,
      };
    });
  }
}

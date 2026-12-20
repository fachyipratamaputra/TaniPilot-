import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { VerificationStatus } from './generated/prisma/client';
import { BlocksService } from './blocks/blocks.service';
import { PrismaService } from './database/prisma.service';
import { DoseRulesService } from './dose-rules/dose-rules.service';
import { InventoryService } from './inventory/inventory.service';
import { OrchardsService } from './orchards/orchards.service';

describe('Tahap 2 Domain Services (Ownership, StockMovement & DoseRules)', () => {
  it('enforces orchard and block ownership', async () => {
    const prismaMock = {
      orchard: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'orchard-1',
          ownerId: 'owner-a',
          blocks: [],
          _count: { blocks: 0 },
        }),
      },
      block: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'block-1',
          orchardId: 'orchard-1',
          ownerId: 'owner-a',
        }),
      },
    } as unknown as PrismaService;

    const orchardsService = new OrchardsService(prismaMock);
    const blocksService = new BlocksService(prismaMock);

    await expect(orchardsService.findOneOwned('owner-b', 'orchard-1')).rejects.toThrow(
      ForbiddenException,
    );
    await expect(blocksService.findOneOwned('owner-b', 'block-1')).rejects.toThrow(
      ForbiddenException,
    );
    await expect(
      blocksService.create('owner-b', {
        orchardId: 'orchard-1',
        name: 'Blok Ilegal',
        areaHa: 1.2,
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('records StockMovement on creation/IN and prevents negative stock', async () => {
    const stockMovementCreate = jest.fn().mockResolvedValue({ id: 'mov-1', balanceAfter: 50 });
    const inventoryUpdate = jest.fn().mockResolvedValue({
      id: 'item-1',
      ownerId: 'owner-a',
      currentStock: 50,
      minimumStock: 25,
      unit: 'kg',
    });

    const prismaMock = {
      $transaction: jest.fn(async (cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          inventoryItem: {
            findUnique: jest.fn().mockResolvedValue({
              id: 'item-1',
              ownerId: 'owner-a',
              currentStock: 20,
              minimumStock: 25,
              unit: 'kg',
            }),
            update: inventoryUpdate,
          },
          stockMovement: {
            create: stockMovementCreate,
          },
        }),
      ),
    } as unknown as PrismaService;

    const inventoryService = new InventoryService(prismaMock);

    const moved = await inventoryService.recordMovement('owner-a', {
      itemId: 'item-1',
      movementType: 'IN',
      quantityChange: 30,
      referenceNote: 'Pembelian batch April',
    });

    expect(moved.item.currentStock).toBe(50);
    expect(moved.item.isLowStock).toBe(false);
    expect(stockMovementCreate).toHaveBeenCalledTimes(1);

    await expect(
      inventoryService.recordMovement('owner-a', {
        itemId: 'item-1',
        movementType: 'ADJUSTMENT',
        quantityChange: -25,
        referenceNote: 'Terlalu banyak',
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      inventoryService.recordMovement('owner-b', {
        itemId: 'item-1',
        movementType: 'IN',
        quantityChange: 10,
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('prevents simulation DoseRules from being marked VERIFIED on create or update', async () => {
    const prismaMock = {
      doseRule: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'rule-1',
          ownerId: 'owner-a',
          isSimulation: true,
          verificationStatus: VerificationStatus.SIMULATION_ONLY,
        }),
        create: jest.fn(),
        update: jest.fn(),
      },
    } as unknown as PrismaService;

    const doseRulesService = new DoseRulesService(prismaMock);

    await expect(
      doseRulesService.create('owner-a', {
        targetCrop: 'CITRUS',
        targetPestOrDisease: 'Kutu daun',
        productName: 'Simulasi',
        doseAmount: 1,
        doseUnit: 'ml/L',
        applicationMethod: 'Semprot',
        sourceReference: 'Data Simulasi',
        verificationStatus: VerificationStatus.VERIFIED,
        isSimulation: true,
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      doseRulesService.update('owner-a', 'rule-1', {
        verificationStatus: VerificationStatus.VERIFIED,
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      doseRulesService.update('owner-a', 'rule-1', {
        isSimulation: false,
        verificationStatus: VerificationStatus.SIMULATION_ONLY,
      }),
    ).rejects.toThrow(BadRequestException);
  });
});

import { BadRequestException, ConflictException, Injectable, Optional } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { BlocksService } from '../../blocks/blocks.service';
import {
  BlockActiveStatus,
  BlockGrowthStage,
  CropType,
  InventoryCategory,
  VerificationStatus,
} from '../../common/domain.enums';
import { ActivityRepository } from '../../database/repositories/activity.repository';
import { DoseRulesRepository } from '../../database/repositories/dose-rules.repository';
import { FarmRepository } from '../../database/repositories/farm.repository';
import { InventoryRepository } from '../../database/repositories/inventory.repository';
import { DoseRulesService } from '../../dose-rules/dose-rules.service';
import { InventoryService } from '../../inventory/inventory.service';
import { OrchardsService } from '../../orchards/orchards.service';
import type {
  MutatedDataRecordSummary,
  PendingActionConfirmation,
} from '../contracts/conversation-persistence.port';

export const AI_DATA_MUTATION_CONFIRMATION_REQUIRED_CODE = 'CONFIRMATION_REQUIRED';

export class ConfirmationRequiredError extends Error {
  readonly code = AI_DATA_MUTATION_CONFIRMATION_REQUIRED_CODE;
  constructor(public readonly confirmation: PendingActionConfirmation) {
    super(
      `Konfirmasi pengguna diperlukan sebelum menjalankan "${confirmation.label}": ${confirmation.summary}`,
    );
    this.name = 'ConfirmationRequiredError';
  }
}

const normalizeName = (value: string): string => value.trim().toLowerCase().replace(/\s+/g, ' ');

/**
 * Handler resmi operasi CREATE / UPDATE master data & ADJUST STOCK (terkonfirmasi)
 * melalui Service & Repository Firestore TaniPilot yang sudah ada.
 *
 * Keamanan:
 * - ownerId SELALU berasal dari identitas user terautentikasi, tidak pernah dari argumen AI.
 * - Tidak menyediakan operasi hapus permanen, approval otomatis, atau realisasi otomatis.
 * - Aturan dosis buatan AI selalu berstatus PENDING_REVIEW (tidak boleh VERIFIED otomatis).
 * - Penyesuaian stok (adjust_inventory_stock) wajib melewati konfirmasi eksplisit pengguna.
 */
@Injectable()
export class AiDataToolsService {
  constructor(
    private readonly orchardsService: OrchardsService,
    private readonly blocksService: BlocksService,
    private readonly inventoryService: InventoryService,
    private readonly doseRulesService: DoseRulesService,
    private readonly farm: FarmRepository,
    private readonly inventory: InventoryRepository,
    private readonly doseRules: DoseRulesRepository,
    @Optional() private readonly activity?: ActivityRepository,
  ) {}

  private async logAiAction(
    ownerId: string,
    actorType: 'AI_AGENT' | 'USER_CONFIRMED_AI',
    action: string,
    entityType: string,
    entityId: string,
    details: Record<string, unknown>,
  ): Promise<void> {
    if (!this.activity) return;
    await this.activity.appendAuditLog(ownerId, {
      actorType,
      action,
      entityType,
      entityId,
      details,
    });
  }

  /* ------------------------------------------------------------------------ */
  /*                                 ORCHARDS                                 */
  /* ------------------------------------------------------------------------ */

  async createOrchard(
    ownerId: string,
    args: {
      name: string;
      location?: string;
      primaryCrop?: CropType;
      totalAreaHa?: number;
      latitude?: number;
      longitude?: number;
      conditionNotes?: string;
    },
  ) {
    const cleanName = args.name.trim();
    const cleanLocation = (args.location?.trim() || '').slice(0, 250);
    if (cleanName.length < 2) {
      throw new BadRequestException('Nama kebun minimal 2 karakter.');
    }
    if (cleanLocation.length < 2) {
      throw new BadRequestException(
        'Lokasi kebun wajib diisi (minimal 2 karakter). Mohon tanyakan lokasi kebun kepada pengguna sebelum menyimpan.',
      );
    }

    const existing = await this.farm.listOrchards(ownerId);
    const duplicate = existing.find((o) => normalizeName(o.name) === normalizeName(cleanName));
    if (duplicate) {
      throw new ConflictException(
        `Kebun bernama "${duplicate.name}" sudah ada (ID: ${duplicate.id}). Gunakan update_orchard_data jika ingin mengubah data kebun tersebut.`,
      );
    }

    const created = await this.orchardsService.create(ownerId, {
      name: cleanName,
      location: cleanLocation,
      primaryCrop: args.primaryCrop ?? CropType.CITRUS,
      totalAreaHa: args.totalAreaHa,
      latitude: args.latitude,
      longitude: args.longitude,
      conditionNotes: args.conditionNotes?.trim() || undefined,
    });

    await this.logAiAction(ownerId, 'AI_AGENT', 'CREATE_ORCHARD', 'Orchard', created.id, {
      name: created.name,
      location: created.location,
      primaryCrop: created.primaryCrop,
    });

    const summary: MutatedDataRecordSummary = {
      entityType: 'Orchard',
      action: 'CREATED',
      id: created.id,
      label: created.name,
      details: `${created.location} • ${created.primaryCrop}${created.totalAreaHa ? ` • ${created.totalAreaHa} ha` : ''}`,
    };

    return {
      id: created.id,
      createdOrchard: created,
      mutatedRecord: summary,
      notice: `Kebun "${created.name}" berhasil disimpan ke Firestore (ID: ${created.id}).`,
    };
  }

  async updateOrchard(
    ownerId: string,
    args: {
      orchardId: string;
      name?: string;
      location?: string;
      primaryCrop?: CropType;
      totalAreaHa?: number;
      latitude?: number;
      longitude?: number;
      conditionNotes?: string;
    },
  ) {
    const hasChanges =
      args.name !== undefined ||
      args.location !== undefined ||
      args.primaryCrop !== undefined ||
      args.totalAreaHa !== undefined ||
      args.latitude !== undefined ||
      args.longitude !== undefined ||
      args.conditionNotes !== undefined;
    if (!hasChanges) {
      throw new BadRequestException('Minimal satu field perubahan kebun harus diisi.');
    }

    if (args.name !== undefined) {
      const targetName = normalizeName(args.name);
      const existing = await this.farm.listOrchards(ownerId);
      const dup = existing.find(
        (o) => o.id !== args.orchardId && normalizeName(o.name) === targetName,
      );
      if (dup) {
        throw new ConflictException(
          `Nama kebun "${dup.name}" sudah digunakan oleh kebun lain (ID: ${dup.id}).`,
        );
      }
    }

    const updated = await this.orchardsService.update(ownerId, args.orchardId, {
      name: args.name,
      location: args.location,
      primaryCrop: args.primaryCrop,
      totalAreaHa: args.totalAreaHa,
      latitude: args.latitude,
      longitude: args.longitude,
      conditionNotes: args.conditionNotes,
    });

    await this.logAiAction(ownerId, 'AI_AGENT', 'UPDATE_ORCHARD', 'Orchard', updated.id, {
      name: updated.name,
      location: updated.location,
      totalAreaHa: updated.totalAreaHa,
      primaryCrop: updated.primaryCrop,
    });

    const summary: MutatedDataRecordSummary = {
      entityType: 'Orchard',
      action: 'UPDATED',
      id: updated.id,
      label: updated.name,
      details: `${updated.location} • ${updated.primaryCrop}${updated.totalAreaHa ? ` • ${updated.totalAreaHa} ha` : ''}`,
    };

    return {
      id: updated.id,
      updatedOrchard: updated,
      mutatedRecord: summary,
      notice: `Data kebun "${updated.name}" berhasil diperbarui (ID: ${updated.id}).`,
    };
  }

  /* ------------------------------------------------------------------------ */
  /*                                  BLOCKS                                  */
  /* ------------------------------------------------------------------------ */

  async createBlock(
    ownerId: string,
    args: {
      orchardId: string;
      name: string;
      areaHa: number;
      cropType?: CropType;
      variety?: string;
      growthStage?: BlockGrowthStage;
      activeStatus?: BlockActiveStatus;
      soilCondition?: string;
      plantCount?: number;
      plantAgeMonths?: number;
      plantedAt?: string;
      latitude?: number;
      longitude?: number;
      conditionNotes?: string;
    },
  ) {
    const parentOrchard = await this.farm.getOrchard(ownerId, args.orchardId, {
      notFound: 'Kebun induk tidak ditemukan.',
      forbidden: 'Anda tidak memiliki akses ke kebun induk ini.',
    });

    const cleanName = args.name.trim();
    const existingBlocks = await this.farm.listBlocks(ownerId, parentOrchard.id);
    const duplicate = existingBlocks.find(
      (b) => normalizeName(b.name) === normalizeName(cleanName),
    );
    if (duplicate) {
      throw new ConflictException(
        `Blok bernama "${duplicate.name}" sudah ada di kebun "${parentOrchard.name}" (ID: ${duplicate.id}). Gunakan update_block_data jika ingin memperbaruinya.`,
      );
    }

    const created = await this.blocksService.create(ownerId, {
      orchardId: parentOrchard.id,
      name: cleanName,
      areaHa: args.areaHa,
      cropType: args.cropType ?? parentOrchard.primaryCrop ?? CropType.CITRUS,
      variety: args.variety,
      growthStage: args.growthStage,
      activeStatus: args.activeStatus,
      soilCondition: args.soilCondition,
      plantCount: args.plantCount,
      plantAgeMonths: args.plantAgeMonths,
      plantedAt: args.plantedAt,
      latitude: args.latitude,
      longitude: args.longitude,
      conditionNotes: args.conditionNotes?.trim() || undefined,
    });

    await this.logAiAction(ownerId, 'AI_AGENT', 'CREATE_BLOCK', 'Block', created.id, {
      orchardId: created.orchardId,
      name: created.name,
      areaHa: created.areaHa,
      cropType: created.cropType,
    });

    const summary: MutatedDataRecordSummary = {
      entityType: 'Block',
      action: 'CREATED',
      id: created.id,
      label: created.name,
      details: `${parentOrchard.name} • ${created.areaHa} ha • ${created.cropType}`,
    };

    return {
      id: created.id,
      orchardId: created.orchardId,
      createdBlock: created,
      mutatedRecord: summary,
      notice: `Blok "${created.name}" berhasil ditambahkan ke kebun "${parentOrchard.name}" (ID: ${created.id}).`,
    };
  }

  async updateBlock(
    ownerId: string,
    args: {
      blockId: string;
      orchardId?: string;
      name?: string;
      areaHa?: number;
      cropType?: CropType;
      variety?: string;
      growthStage?: BlockGrowthStage;
      activeStatus?: BlockActiveStatus;
      soilCondition?: string;
      plantCount?: number;
      plantAgeMonths?: number;
      plantedAt?: string;
      latitude?: number;
      longitude?: number;
      conditionNotes?: string;
    },
  ) {
    const hasChanges =
      args.orchardId !== undefined ||
      args.name !== undefined ||
      args.areaHa !== undefined ||
      args.cropType !== undefined ||
      args.variety !== undefined ||
      args.growthStage !== undefined ||
      args.activeStatus !== undefined ||
      args.soilCondition !== undefined ||
      args.plantCount !== undefined ||
      args.plantAgeMonths !== undefined ||
      args.plantedAt !== undefined ||
      args.latitude !== undefined ||
      args.longitude !== undefined ||
      args.conditionNotes !== undefined;
    if (!hasChanges) {
      throw new BadRequestException('Minimal satu field perubahan blok harus diisi.');
    }

    const current = await this.farm.getBlock(ownerId, args.blockId);
    const targetOrchardId = args.orchardId ?? current.orchardId;
    if (args.name !== undefined || args.orchardId !== undefined) {
      const targetName = normalizeName(args.name ?? current.name);
      const siblings = await this.farm.listBlocks(ownerId, targetOrchardId);
      const dup = siblings.find(
        (b) => b.id !== args.blockId && normalizeName(b.name) === targetName,
      );
      if (dup) {
        throw new ConflictException(
          `Blok bernama "${dup.name}" sudah ada pada kebun tujuan (ID: ${dup.id}).`,
        );
      }
    }

    const updated = await this.blocksService.update(ownerId, args.blockId, {
      orchardId: args.orchardId,
      name: args.name,
      areaHa: args.areaHa,
      cropType: args.cropType,
      variety: args.variety,
      growthStage: args.growthStage,
      activeStatus: args.activeStatus,
      soilCondition: args.soilCondition,
      plantCount: args.plantCount,
      plantAgeMonths: args.plantAgeMonths,
      plantedAt: args.plantedAt,
      latitude: args.latitude,
      longitude: args.longitude,
      conditionNotes: args.conditionNotes,
    });

    await this.logAiAction(ownerId, 'AI_AGENT', 'UPDATE_BLOCK', 'Block', updated.id, {
      orchardId: updated.orchardId,
      name: updated.name,
      areaHa: updated.areaHa,
      cropType: updated.cropType,
    });

    const summary: MutatedDataRecordSummary = {
      entityType: 'Block',
      action: 'UPDATED',
      id: updated.id,
      label: updated.name,
      details: `${updated.areaHa} ha • ${updated.cropType}`,
    };

    return {
      id: updated.id,
      orchardId: updated.orchardId,
      updatedBlock: updated,
      mutatedRecord: summary,
      notice: `Data blok "${updated.name}" berhasil diperbarui (ID: ${updated.id}).`,
    };
  }

  /* ------------------------------------------------------------------------ */
  /*                                INVENTORY                                 */
  /* ------------------------------------------------------------------------ */

  async createInventoryItem(
    ownerId: string,
    args: {
      productName: string;
      category: InventoryCategory;
      unit: string;
      initialStock?: number;
      minimumStock?: number;
      activeIngredient?: string;
      notes?: string;
    },
  ) {
    const cleanName = args.productName.trim();
    const cleanUnit = args.unit.trim();
    const existing = await this.inventory.listItems(ownerId);
    const duplicate = existing.find(
      (i) => normalizeName(i.productName) === normalizeName(cleanName),
    );
    if (duplicate) {
      throw new ConflictException(
        `Item inventaris "${duplicate.productName}" sudah terdaftar (ID: ${duplicate.id}, stok saat ini: ${duplicate.currentStock} ${duplicate.unit}). Gunakan adjust_inventory_stock (dengan konfirmasi pengguna) jika ingin menambah stok, atau update_inventory_item untuk mengubah metadata.`,
      );
    }

    const created = await this.inventoryService.create(ownerId, {
      productName: cleanName,
      category: args.category,
      unit: cleanUnit,
      initialStock: args.initialStock ?? 0,
      minimumStock: args.minimumStock ?? 0,
      activeIngredient: args.activeIngredient?.trim() || undefined,
      notes: args.notes?.trim() || undefined,
    });

    await this.logAiAction(
      ownerId,
      'AI_AGENT',
      'CREATE_INVENTORY_ITEM',
      'InventoryItem',
      created.id,
      {
        productName: created.productName,
        category: created.category,
        initialStock: created.currentStock,
        unit: created.unit,
      },
    );

    const summary: MutatedDataRecordSummary = {
      entityType: 'InventoryItem',
      action: 'CREATED',
      id: created.id,
      label: created.productName,
      details: `${created.currentStock} ${created.unit} • ${created.category}`,
    };

    return {
      id: created.id,
      createdItem: created,
      mutatedRecord: summary,
      notice: `Item inventaris "${created.productName}" (${created.currentStock} ${created.unit}) berhasil disimpan (ID: ${created.id}).`,
    };
  }

  async updateInventoryItem(
    ownerId: string,
    args: {
      itemId: string;
      productName?: string;
      category?: InventoryCategory;
      activeIngredient?: string;
      unit?: string;
      minimumStock?: number;
      notes?: string;
    },
  ) {
    const hasChanges =
      args.productName !== undefined ||
      args.category !== undefined ||
      args.activeIngredient !== undefined ||
      args.unit !== undefined ||
      args.minimumStock !== undefined ||
      args.notes !== undefined;
    if (!hasChanges) {
      throw new BadRequestException(
        'Minimal satu field metadata item inventaris harus diisi. Untuk perubahan stok, gunakan adjust_inventory_stock dengan konfirmasi pengguna.',
      );
    }

    if (args.productName !== undefined) {
      const targetName = normalizeName(args.productName);
      const existing = await this.inventory.listItems(ownerId);
      const dup = existing.find(
        (i) => i.id !== args.itemId && normalizeName(i.productName) === targetName,
      );
      if (dup) {
        throw new ConflictException(
          `Nama produk "${dup.productName}" sudah digunakan oleh item inventaris lain (ID: ${dup.id}).`,
        );
      }
    }

    const updated = await this.inventoryService.update(ownerId, args.itemId, {
      productName: args.productName,
      category: args.category,
      activeIngredient: args.activeIngredient,
      unit: args.unit,
      minimumStock: args.minimumStock,
      notes: args.notes,
    });

    await this.logAiAction(
      ownerId,
      'AI_AGENT',
      'UPDATE_INVENTORY_ITEM',
      'InventoryItem',
      updated.id,
      {
        productName: updated.productName,
        category: updated.category,
        unit: updated.unit,
        minimumStock: updated.minimumStock,
      },
    );

    const summary: MutatedDataRecordSummary = {
      entityType: 'InventoryItem',
      action: 'UPDATED',
      id: updated.id,
      label: updated.productName,
      details: `Metadata diperbarui • stok saat ini ${updated.currentStock} ${updated.unit}`,
    };

    return {
      id: updated.id,
      updatedItem: updated,
      mutatedRecord: summary,
      notice: `Metadata item "${updated.productName}" berhasil diperbarui (ID: ${updated.id}). Jumlah stok tidak diubah.`,
    };
  }

  /**
   * Penyesuaian stok (IN / ADJUSTMENT) melalui transaksi Firestore resmi InventoryService.recordMovement.
   * WAJIB dikonfirmasi eksplisit oleh pengguna (isConfirmedByServer === true).
   */
  async adjustInventoryStock(
    ownerId: string,
    args: {
      itemId: string;
      movementType: 'IN' | 'ADJUSTMENT';
      quantityChange: number;
      referenceNote?: string;
    },
    isConfirmedByServer: boolean,
  ) {
    if (!Number.isFinite(args.quantityChange) || args.quantityChange === 0) {
      throw new BadRequestException('quantityChange tidak boleh nol.');
    }
    if (args.movementType === 'IN' && args.quantityChange <= 0) {
      throw new BadRequestException('Barang masuk (IN) harus bernilai lebih dari 0.');
    }

    const item = await this.inventory.getItem(ownerId, args.itemId);
    const projectedBalance = item.currentStock + args.quantityChange;
    if (projectedBalance < 0) {
      throw new BadRequestException(
        `Mutasi ditolak: stok aktual (${item.currentStock} ${item.unit}) tidak mencukupi untuk pengurangan (${Math.abs(args.quantityChange)} ${item.unit}).`,
      );
    }

    const cleanNote = args.referenceNote?.trim() || 'Penyesuaian stok melalui TaniPilot AI';

    if (!isConfirmedByServer) {
      const sign = args.quantityChange > 0 ? `+${args.quantityChange}` : `${args.quantityChange}`;
      const label = args.movementType === 'IN' ? 'Tambah Stok Masuk' : 'Penyesuaian Stok';
      const confirmation: PendingActionConfirmation = {
        id: randomUUID(),
        toolName: 'adjust_inventory_stock',
        label,
        summary: `${label} "${item.productName}" sebesar ${sign} ${item.unit} (stok saat ini: ${item.currentStock} ${item.unit} → perkiraan: ${projectedBalance} ${item.unit}). Catatan: ${cleanNote}.`,
        args: {
          itemId: item.id,
          movementType: args.movementType,
          quantityChange: args.quantityChange,
          referenceNote: cleanNote,
        },
        createdAt: new Date().toISOString(),
      };
      throw new ConfirmationRequiredError(confirmation);
    }

    const result = await this.inventoryService.recordMovement(ownerId, {
      itemId: item.id,
      movementType: args.movementType,
      quantityChange: args.quantityChange,
      referenceNote: cleanNote,
    });

    await this.logAiAction(
      ownerId,
      'USER_CONFIRMED_AI',
      'ADJUST_INVENTORY_STOCK',
      'InventoryItem',
      item.id,
      {
        movementId: result.movement.id,
        movementType: args.movementType,
        quantityChange: args.quantityChange,
        balanceAfter: result.movement.balanceAfter,
        referenceNote: cleanNote,
      },
    );

    const sign = args.quantityChange > 0 ? `+${args.quantityChange}` : `${args.quantityChange}`;
    const summary: MutatedDataRecordSummary = {
      entityType: 'StockMovement',
      action: 'STOCK_ADJUSTED',
      id: result.movement.id,
      label: `${item.productName} (${sign} ${item.unit})`,
      details: `Saldo akhir: ${result.movement.balanceAfter} ${item.unit} • ${args.movementType}`,
    };

    return {
      id: result.movement.id,
      item: result.item,
      movement: result.movement,
      mutatedRecord: summary,
      notice: `Stok "${item.productName}" berhasil diperbarui (${sign} ${item.unit}). Saldo terbaru: ${result.movement.balanceAfter} ${item.unit} (ID mutasi: ${result.movement.id}).`,
    };
  }

  /* ------------------------------------------------------------------------ */
  /*                                DOSE RULES                                */
  /* ------------------------------------------------------------------------ */

  async createDoseRule(
    ownerId: string,
    args: {
      targetCrop: CropType;
      targetPestOrDisease: string;
      productName: string;
      activeIngredient?: string;
      doseAmount: number;
      doseUnit: string;
      applicationMethod: string;
      sourceReference: string;
      safetyNotes?: string;
    },
  ) {
    const existing = await this.doseRules.listRules(ownerId, { targetCrop: args.targetCrop });
    const dup = existing.find(
      (r) =>
        normalizeName(r.productName) === normalizeName(args.productName) &&
        normalizeName(r.targetPestOrDisease) === normalizeName(args.targetPestOrDisease),
    );
    if (dup) {
      throw new ConflictException(
        `Aturan dosis "${dup.productName}" untuk "${dup.targetPestOrDisease}" pada ${dup.targetCrop} sudah ada (ID: ${dup.id}, status: ${dup.verificationStatus}).`,
      );
    }

    // KEAMANAN HITL: Aturan dosis buatan AI SELALU PENDING_REVIEW dan non-simulasi.
    const created = await this.doseRulesService.create(ownerId, {
      targetCrop: args.targetCrop,
      targetPestOrDisease: args.targetPestOrDisease.trim(),
      productName: args.productName.trim(),
      activeIngredient: args.activeIngredient?.trim() || undefined,
      doseAmount: args.doseAmount,
      doseUnit: args.doseUnit.trim(),
      applicationMethod: args.applicationMethod.trim(),
      sourceReference: args.sourceReference.trim(),
      safetyNotes: args.safetyNotes?.trim() || undefined,
      verificationStatus: VerificationStatus.PENDING_REVIEW,
      isSimulation: false,
    });

    await this.logAiAction(ownerId, 'AI_AGENT', 'CREATE_DOSE_RULE', 'DoseRule', created.id, {
      targetCrop: created.targetCrop,
      productName: created.productName,
      targetPestOrDisease: created.targetPestOrDisease,
      verificationStatus: created.verificationStatus,
    });

    const summary: MutatedDataRecordSummary = {
      entityType: 'DoseRule',
      action: 'CREATED',
      id: created.id,
      label: created.productName,
      details: `${created.doseAmount} ${created.doseUnit} • ${created.targetCrop} • PENDING_REVIEW`,
    };

    return {
      id: created.id,
      createdDoseRule: created,
      mutatedRecord: summary,
      notice: `Aturan dosis "${created.productName}" berhasil disimpan dengan status PENDING_REVIEW (ID: ${created.id}). Menunggu verifikasi pengelola sebelum dipakai AI untuk rekomendasi dosis resmi.`,
    };
  }
}

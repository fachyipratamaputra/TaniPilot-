import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import type { ApprovalDecision, WorkScheduleStatus } from '../../common/domain.enums';
import {
  reportPageScope,
  type CursorPage,
  type ReportPageQuery,
} from '../../common/report-pagination';
import { COLLECTIONS } from '../firestore/collections';
import { encodeJson, newId, normalizeId, now, uniqueKeys } from '../firestore/codec';
import type {
  Approval,
  Block,
  DoseRule,
  InventoryItem,
  StockMovement,
  WorkRealization,
  WorkSchedule,
} from '../firestore/entities';
import { FirestoreService } from '../firestore/firestore.service';
import { ActivityRepository } from './activity.repository';
import { BaseRepository } from './base.repository';

export const SCHEDULE_MESSAGES = {
  notFound: 'Jadwal pekerjaan tidak ditemukan.',
  forbidden: 'Anda tidak memiliki akses ke jadwal pekerjaan ini.',
};
const DRAFT_BLOCK_MESSAGES = {
  notFound: 'Blok kebun sasaran tidak ditemukan.',
  forbidden: 'Anda tidak memiliki akses ke blok kebun ini.',
};
const DRAFT_ITEM_MESSAGES = {
  notFound: 'Produk stok yang dirujuk tidak ditemukan.',
  forbidden: 'Anda tidak memiliki akses ke produk stok ini.',
};
const DRAFT_RULE_MESSAGES = {
  notFound: 'Aturan dosis yang dirujuk tidak ditemukan.',
  forbidden: 'Anda tidak memiliki akses ke aturan dosis ini.',
};

export type NewDraft = Pick<WorkSchedule, 'blockId' | 'title' | 'workType' | 'scheduledAt'> &
  Partial<
    Pick<
      WorkSchedule,
      | 'inventoryItemId'
      | 'doseRuleId'
      | 'plannedQuantity'
      | 'plannedUnit'
      | 'recommendationReason'
      | 'weatherContext'
      | 'limitations'
      | 'generatedByAi'
    >
  >;

export interface NewApproval {
  workScheduleId: string;
  decision: ApprovalDecision;
  decisionNotes?: string | null;
  snapshotPlan?: unknown;
  /** Bila diisi, status jadwal diubah atomik bersama approval. */
  nextStatus?: Extract<WorkScheduleStatus, 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED'>;
}

export interface RealizationInput {
  workScheduleId: string;
  idempotencyKey: string;
  actualDate: Date;
  actualQuantityUsed: number;
  quantityUnit?: string | null;
  observations?: string | null;
  notes?: string | null;
  photoStoragePath?: string | null;
}

export interface RealizationResult {
  realization: WorkRealization;
  /** null bila pekerjaan tidak memakai stok. */
  stockMovement: StockMovement | null;
  /** true bila ini pengulangan permintaan yang sudah tercatat (stok tidak diubah lagi). */
  replayed: boolean;
}

export interface ScheduleFilter {
  blockId?: string;
  status?: WorkScheduleStatus;
  createdSince?: Date;
  orderBy: 'createdAt_desc' | 'scheduledAt_asc' | 'scheduledAt_desc';
  limit: number;
}

/** Jadwal kerja, approval, dan realisasi. */
@Injectable()
export class WorkRepository extends BaseRepository {
  constructor(
    firestore: FirestoreService,
    private readonly activity: ActivityRepository,
  ) {
    super(firestore);
  }

  getSchedule(ownerId: string, id: string): Promise<WorkSchedule> {
    return this.getOwned<WorkSchedule>(COLLECTIONS.workSchedules, ownerId, id, SCHEDULE_MESSAGES);
  }

  /** Jadwal non-simulasi. */
  listSchedules(ownerId: string, filter: ScheduleFilter): Promise<WorkSchedule[]> {
    let query = this.ownedBy(COLLECTIONS.workSchedules, ownerId).where('isSimulation', '==', false);
    if (filter.blockId) query = query.where('blockId', '==', normalizeId(filter.blockId));
    if (filter.status) query = query.where('status', '==', filter.status);

    const [field, direction] = filter.orderBy.split('_') as [
      'createdAt' | 'scheduledAt',
      'asc' | 'desc',
    ];
    if (filter.createdSince) {
      // Rentang createdAt + urutan field lain: saring di memori.
      return this.list<WorkSchedule>(query).then((all) =>
        all
          .filter((s) => s.createdAt >= filter.createdSince!)
          .sort(
            (a, b) => (a[field].getTime() - b[field].getTime()) * (direction === 'asc' ? 1 : -1),
          )
          .slice(0, filter.limit),
      );
    }
    return this.list<WorkSchedule>(query.orderBy(field, direction).limit(filter.limit));
  }

  listSchedulesPage(
    ownerId: string,
    options: ReportPageQuery,
  ): Promise<CursorPage<WorkSchedule>> {
    let query = this.ownedBy(COLLECTIONS.workSchedules, ownerId).where('isSimulation', '==', false);
    if (options.fromDate) query = query.where('scheduledAt', '>=', options.fromDate);
    if (options.toDate) query = query.where('scheduledAt', '<=', options.toDate);
    return this.listCursorPage(
      COLLECTIONS.workSchedules,
      query.orderBy('scheduledAt', 'asc'),
      ownerId,
      {
        ...options,
        cursorScope: reportPageScope(ownerId, COLLECTIONS.workSchedules, 'scheduledAt:asc', options),
        isValidCursor: (snapshot) => snapshot.get('isSimulation') === false,
      },
    );
  }

  listRealizationsPage(
    ownerId: string,
    options: ReportPageQuery,
  ): Promise<CursorPage<WorkRealization>> {
    let query = this.ownedBy(COLLECTIONS.workRealizations, ownerId);
    if (options.fromDate) query = query.where('actualDate', '>=', options.fromDate);
    if (options.toDate) query = query.where('actualDate', '<=', options.toDate);
    return this.listCursorPage(
      COLLECTIONS.workRealizations,
      query.orderBy('actualDate', 'asc'),
      ownerId,
      {
        ...options,
        cursorScope: reportPageScope(
          ownerId,
          COLLECTIONS.workRealizations,
          'actualDate:asc',
          options,
        ),
      },
    );
  }

  getSchedulesByIds(ownerId: string, ids: string[]): Promise<Map<string, WorkSchedule>> {
    return this.getManyOwned<WorkSchedule>(COLLECTIONS.workSchedules, ownerId, ids);
  }

  countSchedules(ownerId: string, statuses: WorkScheduleStatus[]): Promise<number> {
    return this.count(
      this.ownedBy(COLLECTIONS.workSchedules, ownerId)
        .where('isSimulation', '==', false)
        .where('status', 'in', statuses),
    );
  }

  /**
   * Simpan draft (selalu status DRAFT, tidak menyentuh stok) beserta audit log, atomik.
   * Semua referensi divalidasi milik pengguna di dalam transaksi.
   */
  saveDraft(ownerId: string, draft: NewDraft, actorType = 'USER'): Promise<WorkSchedule> {
    return this.db.runTransaction(async (tx) => {
      const block = await this.getOwned<Block>(
        COLLECTIONS.blocks,
        ownerId,
        draft.blockId,
        DRAFT_BLOCK_MESSAGES,
        tx,
      );
      const item = draft.inventoryItemId
        ? await this.getOwned<InventoryItem>(
            COLLECTIONS.inventory,
            ownerId,
            draft.inventoryItemId,
            DRAFT_ITEM_MESSAGES,
            tx,
          )
        : null;
      const rule = draft.doseRuleId
        ? await this.getOwned<DoseRule>(
            COLLECTIONS.doseRules,
            ownerId,
            draft.doseRuleId,
            DRAFT_RULE_MESSAGES,
            tx,
          )
        : null;
      if (rule && (rule.isSimulation || rule.verificationStatus !== 'VERIFIED')) {
        throw new BadRequestException(
          'Draft rencana kerja tidak boleh memakai aturan dosis simulasi atau yang belum terverifikasi.',
        );
      }

      const timestamp = now();
      const schedule: WorkSchedule = {
        id: newId(),
        ownerId,
        blockId: block.id,
        inventoryItemId: item?.id ?? null,
        doseRuleId: rule?.id ?? null,
        title: draft.title,
        workType: draft.workType,
        scheduledAt: draft.scheduledAt,
        plannedQuantity: draft.plannedQuantity ?? null,
        plannedUnit: draft.plannedUnit ?? null,
        recommendationReason: draft.recommendationReason ?? null,
        weatherContext: draft.weatherContext ?? null,
        limitations: draft.limitations ?? null,
        generatedByAi: draft.generatedByAi ?? false,
        status: 'DRAFT',
        isSimulation: false,
        createdAt: timestamp,
        updatedAt: timestamp,
      };
      tx.create(this.ref(COLLECTIONS.workSchedules, schedule.id), {
        ...schedule,
        weatherContext: encodeJson(schedule.weatherContext),
      });
      await this.activity.appendAuditLog(
        ownerId,
        {
          actorType,
          action: 'CREATE_DRAFT_WORK_PLAN',
          entityType: 'WorkSchedule',
          entityId: schedule.id,
          details: {
            status: schedule.status,
            blockId: schedule.blockId,
            workType: schedule.workType,
            note: `Dibuat sebagai DRAFT${actorType === 'AI_AGENT' ? ' oleh AI Agent' : ''}; stok belum dikurangi dan jadwal belum aktif.`,
          },
        },
        tx,
      );
      return schedule;
    });
  }

  /** Simpan keputusan approval. TIDAK pernah mengubah stok. */
  saveApproval(ownerId: string, input: NewApproval): Promise<Approval> {
    if (input.nextStatus === 'APPROVED' && input.decision === 'REJECTED') {
      throw new BadRequestException('Keputusan REJECTED tidak boleh mengubah jadwal menjadi APPROVED.');
    }
    return this.db.runTransaction(async (tx) => {
      const schedule = await this.getOwned<WorkSchedule>(
        COLLECTIONS.workSchedules,
        ownerId,
        input.workScheduleId,
        SCHEDULE_MESSAGES,
        tx,
      );
      if (schedule.status === 'COMPLETED' || schedule.status === 'CANCELLED') {
        throw new ConflictException(
          `Approval ditolak: jadwal sudah berstatus ${schedule.status}.`,
        );
      }
      if (
        schedule.status === 'APPROVED' &&
        (input.decision === 'APPROVED' || input.decision === 'REJECTED')
      ) {
        throw new ConflictException(
          input.decision === 'APPROVED'
            ? 'Jadwal ini sudah disetujui (APPROVED). Keputusan tidak dicatat ulang.'
            : 'Jadwal ini sudah disetujui (APPROVED) dan tidak dapat langsung ditolak tanpa revisi.',
        );
      }
      if (
        schedule.status === 'REJECTED' &&
        (input.decision === 'REJECTED' || input.decision === 'APPROVED')
      ) {
        throw new ConflictException(
          'Jadwal ini sudah ditolak (REJECTED). Keputusan tidak dapat dicatat ulang atau diubah menjadi APPROVED.',
        );
      }
      const timestamp = now();
      // Bangun / segarkan snapshotPlan dari dokumen schedule aktual di dalam transaksi
      // agar tidak menyimpan snapshot usang bila terjadi editPlan paralel sebelum commit.
      const transactionalSnapshotBase = {
        workScheduleId: schedule.id,
        blockId: schedule.blockId,
        inventoryItemId: schedule.inventoryItemId,
        doseRuleId: schedule.doseRuleId,
        title: schedule.title,
        workType: schedule.workType,
        scheduledAt:
          schedule.scheduledAt instanceof Date
            ? schedule.scheduledAt.toISOString()
            : schedule.scheduledAt,
        plannedQuantity: schedule.plannedQuantity,
        plannedUnit: schedule.plannedUnit,
        recommendationReason: schedule.recommendationReason,
        previousStatus: schedule.status,
        nextStatus: input.nextStatus ?? schedule.status,
      };
      const mergedSnapshot =
        input.snapshotPlan &&
        typeof input.snapshotPlan === 'object' &&
        !Array.isArray(input.snapshotPlan)
          ? {
              ...(input.snapshotPlan as Record<string, unknown>),
              ...transactionalSnapshotBase,
            }
          : transactionalSnapshotBase;
      const approval: Approval = {
        id: newId(),
        ownerId,
        workScheduleId: schedule.id,
        decision: input.decision,
        decisionNotes: input.decisionNotes ?? null,
        snapshotPlan: mergedSnapshot,
        decidedAt: timestamp,
      };
      tx.create(this.ref(COLLECTIONS.approvals, approval.id), {
        ...approval,
        snapshotPlan: encodeJson(approval.snapshotPlan),
      });
      if (input.nextStatus) {
        tx.update(this.ref(COLLECTIONS.workSchedules, schedule.id), {
          status: input.nextStatus,
          updatedAt: timestamp,
        });
      }
      await this.activity.appendAuditLog(
        ownerId,
        {
          actorType: 'USER',
          action: 'RECORD_APPROVAL',
          entityType: 'WorkSchedule',
          entityId: schedule.id,
          details: {
            approvalId: approval.id,
            decision: approval.decision,
            previousStatus: schedule.status,
            status: input.nextStatus ?? schedule.status,
          },
        },
        tx,
      );
      return approval;
    });
  }

  /** Riwayat approval sebuah jadwal, terbaru dahulu. */
  async listApprovals(ownerId: string, workScheduleId: string): Promise<Approval[]> {
    const schedule = await this.getSchedule(ownerId, workScheduleId);
    const approvals = await this.list<Approval>(
      this.ownedBy(COLLECTIONS.approvals, ownerId).where('workScheduleId', '==', schedule.id),
    );
    return approvals.sort((a, b) => b.decidedAt.getTime() - a.decidedAt.getTime());
  }

  /**
   * Konfirmasi realisasi dalam satu transaksi: validasi status, cegah stok negatif, lalu tulis
   * realisasi, inventaris, stock movement, status jadwal, dan audit log secara atomik.
   * Aman diulang dan aman terhadap request bersamaan: stok berkurang paling banyak satu kali.
   */
  async confirmRealization(ownerId: string, input: RealizationInput): Promise<RealizationResult> {
    this.requireOwnerId(ownerId);
    const idempotencyKey = input.idempotencyKey?.trim();
    if (!idempotencyKey) {
      throw new BadRequestException('idempotencyKey wajib diisi.');
    }
    const quantity = input.actualQuantityUsed;
    if (!Number.isFinite(quantity) || quantity < 0) {
      throw new BadRequestException('Jumlah realisasi harus angka 0 atau lebih.');
    }
    if (!(input.actualDate instanceof Date) || Number.isNaN(input.actualDate.getTime())) {
      throw new BadRequestException('Tanggal realisasi tidak valid.');
    }

    return this.db.runTransaction(async (tx) => {
      const idempotencyRef = this.ref(
        COLLECTIONS.uniqueKeys,
        uniqueKeys.realizationIdempotency(idempotencyKey),
      );
      const usedKey = await tx.get(idempotencyRef);
      if (usedKey.exists) {
        const realization = await this.findById<WorkRealization>(
          COLLECTIONS.workRealizations,
          usedKey.data()!.refId as string,
          tx,
        );
        if (
          !realization ||
          realization.ownerId !== ownerId ||
          realization.workScheduleId !== normalizeId(input.workScheduleId) ||
          realization.actualQuantityUsed !== quantity
        ) {
          throw new ConflictException('idempotencyKey sudah dipakai untuk permintaan lain.');
        }
        const movements = await this.list<StockMovement>(
          this.ownedBy(COLLECTIONS.stockMovements, ownerId).where(
            'realizationId',
            '==',
            realization.id,
          ),
          tx,
        );
        return { realization, stockMovement: movements[0] ?? null, replayed: true };
      }

      const schedule = await this.getOwned<WorkSchedule>(
        COLLECTIONS.workSchedules,
        ownerId,
        input.workScheduleId,
        SCHEDULE_MESSAGES,
        tx,
      );
      const scheduleRef = this.ref(
        COLLECTIONS.uniqueKeys,
        uniqueKeys.realizationSchedule(schedule.id),
      );
      if ((await tx.get(scheduleRef)).exists) {
        throw new ConflictException('Jadwal ini sudah memiliki realisasi.');
      }
      if (schedule.status !== 'APPROVED') {
        throw new ConflictException(
          `Realisasi hanya dapat dikonfirmasi untuk jadwal APPROVED (status saat ini ${schedule.status}).`,
        );
      }

      let item: InventoryItem | null = null;
      if (quantity > 0 && schedule.inventoryItemId) {
        item = await this.getOwned<InventoryItem>(
          COLLECTIONS.inventory,
          ownerId,
          schedule.inventoryItemId,
          DRAFT_ITEM_MESSAGES,
          tx,
        );
        const unit = input.quantityUnit?.trim();
        if (unit && unit.toLowerCase() !== item.unit.toLowerCase()) {
          throw new BadRequestException(
            `Satuan realisasi (${unit}) harus sama dengan satuan stok (${item.unit}).`,
          );
        }
        if (item.currentStock - quantity < 0) {
          throw new BadRequestException(
            `Realisasi ditolak: stok aktual (${item.currentStock} ${item.unit}) tidak mencukupi untuk pemakaian (${quantity} ${item.unit}).`,
          );
        }
      }

      const timestamp = now();
      const realization: WorkRealization = {
        id: newId(),
        ownerId,
        workScheduleId: schedule.id,
        idempotencyKey,
        actualDate: input.actualDate,
        actualQuantityUsed: quantity,
        quantityUnit: input.quantityUnit?.trim() || item?.unit || null,
        observations: input.observations ?? null,
        notes: input.notes ?? null,
        photoStoragePath: input.photoStoragePath ?? null,
        createdAt: timestamp,
      };

      let movement: StockMovement | null = null;
      if (item) {
        const balanceAfter = item.currentStock - quantity;
        movement = {
          id: newId(),
          ownerId,
          itemId: item.id,
          realizationId: realization.id,
          movementType: 'OUT_REALIZATION',
          quantityChange: -quantity,
          balanceAfter,
          referenceNote: `Realisasi: ${schedule.title}`,
          createdAt: timestamp,
        };
        tx.update(this.ref(COLLECTIONS.inventory, item.id), {
          currentStock: balanceAfter,
          updatedAt: timestamp,
        });
        tx.create(this.ref(COLLECTIONS.stockMovements, movement.id), movement);
        tx.create(
          this.ref(COLLECTIONS.uniqueKeys, uniqueKeys.movementRealization(realization.id)),
          { refId: movement.id },
        );
      }

      tx.create(this.ref(COLLECTIONS.workRealizations, realization.id), realization);
      tx.create(idempotencyRef, { refId: realization.id });
      tx.create(scheduleRef, { refId: realization.id });
      tx.update(this.ref(COLLECTIONS.workSchedules, schedule.id), {
        status: 'COMPLETED',
        updatedAt: timestamp,
      });
      await this.activity.appendAuditLog(
        ownerId,
        {
          actorType: 'USER',
          action: 'CONFIRM_REALIZATION',
          entityType: 'WorkSchedule',
          entityId: schedule.id,
          details: {
            realizationId: realization.id,
            actualQuantityUsed: quantity,
            stockMovementId: movement?.id ?? null,
            balanceAfter: movement?.balanceAfter ?? null,
          },
        },
        tx,
      );
      return { realization, stockMovement: movement, replayed: false };
    });
  }

  /** null bila jadwal belum punya realisasi. */
  async getRealization(ownerId: string, workScheduleId: string): Promise<WorkRealization | null> {
    const schedule = await this.getSchedule(ownerId, workScheduleId);
    const found = await this.list<WorkRealization>(
      this.ownedBy(COLLECTIONS.workRealizations, ownerId).where(
        'workScheduleId',
        '==',
        schedule.id,
      ),
    );
    return found[0] ?? null;
  }
}

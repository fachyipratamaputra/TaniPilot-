import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { WorkScheduleStatus } from '../common/domain.enums';
import { COLLECTIONS } from '../database/firestore/collections';
import { encodeJson, newId, now } from '../database/firestore/codec';
import { FirestoreService } from '../database/firestore/firestore.service';
import { ActivityRepository } from '../database/repositories/activity.repository';
import { BaseRepository } from '../database/repositories/base.repository';
import type { WorkSchedule } from '../database/firestore/entities';

const SCHEDULE_MESSAGES = {
  notFound: 'Rencana pekerjaan tidak ditemukan.',
  forbidden: 'Anda tidak memiliki akses ke rencana pekerjaan ini.',
};

/** Perpindahan status persetujuan. Terpisah dari WorkRepository agar kode lama tidak diubah. */
@Injectable()
export class ApprovalWorkflowRepository extends BaseRepository {
  constructor(
    firestore: FirestoreService,
    private readonly activity: ActivityRepository,
  ) {
    super(firestore);
  }

  /** DRAFT -> PENDING_APPROVAL. Aman diulang. Tidak menyentuh stok. */
  submitForApproval(
    ownerId: string,
    scheduleId: string,
    actorType = 'USER',
  ): Promise<WorkSchedule> {
    return this.db.runTransaction(async (tx) => {
      const schedule = await this.getOwned<WorkSchedule>(
        COLLECTIONS.workSchedules,
        ownerId,
        scheduleId,
        SCHEDULE_MESSAGES,
        tx,
      );
      if (schedule.status === 'PENDING_APPROVAL') return schedule;
      this.requireStatus(schedule, ['DRAFT']);
      const updatedAt = now();
      tx.update(this.ref(COLLECTIONS.workSchedules, schedule.id), {
        status: 'PENDING_APPROVAL',
        updatedAt,
      });
      await this.activity.appendAuditLog(
        ownerId,
        {
          actorType,
          action: 'SUBMIT_FOR_APPROVAL',
          entityType: 'WorkSchedule',
          entityId: schedule.id,
        },
        tx,
      );
      return { ...schedule, status: 'PENDING_APPROVAL', updatedAt };
    });
  }

  /** Keputusan pengelola, hanya dari PENDING_APPROVAL. Jangan dijadikan tool AI. */
  decide(
    ownerId: string,
    scheduleId: string,
    decision: 'APPROVED' | 'REJECTED',
    notes?: string | null,
  ): Promise<WorkSchedule> {
    return this.db.runTransaction(async (tx) => {
      const schedule = await this.getOwned<WorkSchedule>(
        COLLECTIONS.workSchedules,
        ownerId,
        scheduleId,
        SCHEDULE_MESSAGES,
        tx,
      );
      this.requireStatus(schedule, ['PENDING_APPROVAL']);
      const updatedAt = now();
      const approvalId = newId();
      tx.create(this.ref(COLLECTIONS.approvals, approvalId), {
        id: approvalId,
        ownerId,
        workScheduleId: schedule.id,
        decision,
        decisionNotes: notes ?? null,
        snapshotPlan: encodeJson(JSON.parse(JSON.stringify(schedule))),
        decidedAt: updatedAt,
      });
      tx.update(this.ref(COLLECTIONS.workSchedules, schedule.id), {
        status: decision,
        updatedAt,
      });
      await this.activity.appendAuditLog(
        ownerId,
        {
          actorType: 'USER',
          action: 'RECORD_APPROVAL',
          entityType: 'WorkSchedule',
          entityId: schedule.id,
          details: { approvalId, decision },
        },
        tx,
      );
      return { ...schedule, status: decision, updatedAt };
    });
  }

  /** Ubah isi rencana. Status kembali DRAFT sehingga wajib diajukan ulang. */
  editPlan(
    ownerId: string,
    scheduleId: string,
    changes: Partial<Pick<WorkSchedule, 'title' | 'scheduledAt' | 'plannedQuantity'>>,
  ): Promise<WorkSchedule> {
    const patch = Object.fromEntries(Object.entries(changes).filter(([, v]) => v !== undefined));
    if (Object.keys(patch).length === 0) {
      throw new BadRequestException('Tidak ada perubahan yang dikirim.');
    }
    return this.db.runTransaction(async (tx) => {
      const schedule = await this.getOwned<WorkSchedule>(
        COLLECTIONS.workSchedules,
        ownerId,
        scheduleId,
        SCHEDULE_MESSAGES,
        tx,
      );
      this.requireStatus(schedule, ['DRAFT', 'PENDING_APPROVAL', 'APPROVED']);
      const updatedAt = now();
      tx.update(this.ref(COLLECTIONS.workSchedules, schedule.id), {
        ...patch,
        status: 'DRAFT',
        updatedAt,
      });
      await this.activity.appendAuditLog(
        ownerId,
        {
          actorType: 'USER',
          action: 'EDIT_WORK_PLAN',
          entityType: 'WorkSchedule',
          entityId: schedule.id,
          details: {
            previousStatus: schedule.status,
            changedFields: Object.keys(patch),
          },
        },
        tx,
      );
      return { ...schedule, ...patch, status: 'DRAFT', updatedAt };
    });
  }

  private requireStatus(schedule: WorkSchedule, allowed: WorkScheduleStatus[]): void {
    if (!allowed.includes(schedule.status)) {
      throw new ConflictException(
        `Aksi tidak diizinkan untuk jadwal berstatus ${schedule.status}.`,
      );
    }
  }
}

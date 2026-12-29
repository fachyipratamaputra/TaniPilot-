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

const AI_EDITABLE_STATUSES: WorkScheduleStatus[] = ['DRAFT', 'PENDING_APPROVAL'];
const DEFAULT_HUMAN_EDITABLE_STATUSES: WorkScheduleStatus[] = [
  'DRAFT',
  'PENDING_APPROVAL',
  'APPROVED',
];
const ALLOWED_ACTOR_TYPES = new Set<WorkPlanActorType>(['USER', 'AI_AGENT']);

export type WorkPlanActorType = 'USER' | 'AI_AGENT';

function normalizeActorType(raw: unknown): WorkPlanActorType {
  if (raw === undefined || raw === null) {
    return 'USER';
  }
  if (typeof raw !== 'string' || !ALLOWED_ACTOR_TYPES.has(raw as WorkPlanActorType)) {
    throw new BadRequestException('actorType tidak valid. Gunakan USER atau AI_AGENT.');
  }
  return raw as WorkPlanActorType;
}

export interface EditWorkPlanOptions {
  /** Daftar status yang diizinkan untuk diedit. Default manusia: DRAFT/PENDING_APPROVAL/APPROVED. */
  allowedStatuses?: WorkScheduleStatus[];
  /** Identitas pelaku perubahan pada audit log transaksi. Default: 'USER'. */
  actorType?: WorkPlanActorType;
  /** Alasan revisi opsional untuk audit trail (maks. 500 karakter). */
  revisionReason?: string | null;
}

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
  async submitForApproval(
    ownerId: string,
    scheduleId: string,
    actorType: WorkPlanActorType = 'USER',
  ): Promise<WorkSchedule> {
    const validatedActorType = normalizeActorType(actorType);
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
          actorType: validatedActorType,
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
  async decide(
    ownerId: string,
    scheduleId: string,
    decision: 'APPROVED' | 'REJECTED',
    notes?: string | null,
  ): Promise<WorkSchedule> {
    if (decision !== 'APPROVED' && decision !== 'REJECTED') {
      throw new BadRequestException('Keputusan harus APPROVED atau REJECTED.');
    }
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
  async editPlan(
    ownerId: string,
    scheduleId: string,
    changes: Partial<Pick<WorkSchedule, 'title' | 'scheduledAt' | 'plannedQuantity'>>,
    options?: EditWorkPlanOptions,
  ): Promise<WorkSchedule> {
    const actorType = normalizeActorType(options?.actorType);
    const patch = Object.fromEntries(Object.entries(changes).filter(([, v]) => v !== undefined));
    if (Object.keys(patch).length === 0) {
      throw new BadRequestException('Tidak ada perubahan yang dikirim.');
    }
    if ('title' in patch) {
      if (typeof patch.title !== 'string') {
        throw new BadRequestException('Judul rencana pekerjaan harus berupa teks.');
      }
      const trimmedTitle = patch.title.trim();
      if (!trimmedTitle || trimmedTitle.length > 200) {
        throw new BadRequestException('Judul rencana pekerjaan harus antara 1 hingga 200 karakter.');
      }
      patch.title = trimmedTitle;
    }
    if ('scheduledAt' in patch) {
      if (!(patch.scheduledAt instanceof Date) || Number.isNaN(patch.scheduledAt.getTime())) {
        throw new BadRequestException('Tanggal jadwal rencana pekerjaan tidak valid.');
      }
    }
    if ('plannedQuantity' in patch && patch.plannedQuantity !== null) {
      if (
        typeof patch.plannedQuantity !== 'number' ||
        !Number.isFinite(patch.plannedQuantity) ||
        patch.plannedQuantity <= 0
      ) {
        throw new BadRequestException('Jumlah rencana pekerjaan harus berupa angka lebih besar dari 0.');
      }
    }
    const requestedStatuses = options?.allowedStatuses?.length
      ? options.allowedStatuses
      : actorType === 'AI_AGENT'
        ? AI_EDITABLE_STATUSES
        : DEFAULT_HUMAN_EDITABLE_STATUSES;
    // Defense-in-depth di level transaksi: AI_AGENT tidak pernah diizinkan mengedit
    // status APPROVED/REJECTED/COMPLETED/CANCELLED meskipun pemanggil salah mengirim opsi.
    const allowedStatuses =
      actorType === 'AI_AGENT'
        ? requestedStatuses.filter((status) => AI_EDITABLE_STATUSES.includes(status))
        : requestedStatuses;
    const revisionReason = options?.revisionReason?.trim().slice(0, 500) || null;
    return this.db.runTransaction(async (tx) => {
      const schedule = await this.getOwned<WorkSchedule>(
        COLLECTIONS.workSchedules,
        ownerId,
        scheduleId,
        SCHEDULE_MESSAGES,
        tx,
      );
      this.requireStatus(schedule, allowedStatuses);
      const updatedAt = now();
      tx.update(this.ref(COLLECTIONS.workSchedules, schedule.id), {
        ...patch,
        status: 'DRAFT',
        updatedAt,
      });
      await this.activity.appendAuditLog(
        ownerId,
        {
          actorType,
          action: 'EDIT_WORK_PLAN',
          entityType: 'WorkSchedule',
          entityId: schedule.id,
          details: {
            previousStatus: schedule.status,
            changedFields: Object.keys(patch),
            revisionReason,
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

import { BadRequestException, ConflictException, ForbiddenException, Logger } from '@nestjs/common';
import type { WorkSchedule } from '../../database/firestore/entities';

export const AI_EDITABLE_DRAFT_STATUSES = new Set<WorkSchedule['status']>([
  'DRAFT',
  'PENDING_APPROVAL',
]);

/**
 * Serialisasi in-process per scheduleId untuk mencegah race condition antar dua
 * panggilan update_draft_work_plan bersamaan pada instance yang sama.
 *
 * Proteksi atomik penuh (AI-vs-AI & AI-vs-Manusia) telah aktif di
 * ApprovalWorkflowRepository.editPlan melalui satu transaksi Firestore dengan
 * opsi `allowedStatuses`, validasi runtime `actorType` ('USER' | 'AI_AGENT'),
 * dan `revisionReason` (`usesAtomicEditPlan: true` di `ai.module.ts`).
 * Detail kontrak: docs/KONTRAK_ATOMIK_EDIT_PLAN_YOSEF.md.
 */
export class DraftRevisionLockManager {
  private readonly locks = new Map<string, Promise<unknown>>();

  async runExclusive<T>(scheduleId: string, fn: () => Promise<T>): Promise<T> {
    const key = scheduleId.trim().toLowerCase();
    const previous = this.locks.get(key) ?? Promise.resolve();

    let releaseCurrent!: () => void;
    const current = new Promise<void>((resolve) => {
      releaseCurrent = resolve;
    });
    const tail = previous.then(() => current, () => current);
    this.locks.set(key, tail);

    await previous.catch(() => undefined);
    try {
      return await fn();
    } finally {
      releaseCurrent();
      if (this.locks.get(key) === tail) {
        this.locks.delete(key);
      }
    }
  }
}

export interface EditWorkPlanAtomicOptions {
  allowedStatuses?: WorkSchedule['status'][];
  actorType?: 'USER' | 'AI_AGENT';
  revisionReason?: string | null;
}

export interface UpdateDraftWorkPlanExecutorDeps {
  getSchedule: (ownerId: string, scheduleId: string) => Promise<WorkSchedule>;
  editPlan: (
    ownerId: string,
    scheduleId: string,
    changes: { title?: string; scheduledAt?: Date; plannedQuantity?: number },
    options?: EditWorkPlanAtomicOptions,
  ) => Promise<WorkSchedule>;
  appendAuditLog: (
    ownerId: string,
    entry: {
      actorType: string;
      action: string;
      entityType: string;
      entityId?: string | null;
      details?: unknown;
    },
  ) => Promise<unknown>;
  /**
   * Set true hanya SETELAH ApprovalWorkflowRepository.editPlan milik Yosef
   * menerapkan validasi `allowedStatuses` & penulisan audit log `actorType`
   * secara atomik di dalam satu transaksi Firestore.
   */
  usesAtomicEditPlan?: boolean;
  lockManager?: DraftRevisionLockManager;
  logger?: Logger;
}

export async function executeGuardedDraftRevision(
  deps: UpdateDraftWorkPlanExecutorDeps,
  input: {
    ownerId: string;
    scheduleId: string;
    title?: string;
    scheduledAt?: string;
    plannedQuantity?: number;
    revisionReason?: string;
  },
  validateDate: (raw: string) => Date,
): Promise<{
  updatedDraft: WorkSchedule;
  notice: string;
}> {
  const lock = deps.lockManager ?? new DraftRevisionLockManager();

  return lock.runExclusive(input.scheduleId, async () => {
    const existing = await deps.getSchedule(input.ownerId, input.scheduleId);
    if (existing.ownerId !== input.ownerId) {
      throw new ForbiddenException('Anda tidak memiliki akses ke rencana pekerjaan ini.');
    }
    if (!AI_EDITABLE_DRAFT_STATUSES.has(existing.status)) {
      throw new ConflictException(
        `Rencana berstatus ${existing.status} tidak dapat direvisi oleh AI. Hanya rencana berstatus DRAFT atau PENDING_APPROVAL yang dapat diperbarui.`,
      );
    }

    const changes: {
      title?: string;
      scheduledAt?: Date;
      plannedQuantity?: number;
    } = {};
    if (input.title !== undefined) {
      changes.title = input.title.trim();
    }
    if (input.scheduledAt !== undefined) {
      changes.scheduledAt = validateDate(input.scheduledAt);
    }
    if (input.plannedQuantity !== undefined) {
      changes.plannedQuantity = input.plannedQuantity;
    }
    if (Object.keys(changes).length === 0) {
      throw new BadRequestException('Tidak ada perubahan yang dikirim untuk revisi draft.');
    }

    const atomicOptions: EditWorkPlanAtomicOptions = {
      allowedStatuses: Array.from(AI_EDITABLE_DRAFT_STATUSES),
      actorType: 'AI_AGENT',
      revisionReason: input.revisionReason?.trim().slice(0, 500) || null,
    };

    // Eksekusi update transaksional melalui repository Yosef (status kembali DRAFT).
    // Saat `usesAtomicEditPlan` true, `allowedStatuses`, `actorType: 'AI_AGENT'`, dan
    // `revisionReason` diteruskan ke transaksi Firestore yang sama.
    const updated = deps.usesAtomicEditPlan
      ? await deps.editPlan(input.ownerId, input.scheduleId, changes, atomicOptions)
      : await deps.editPlan(input.ownerId, input.scheduleId, changes);

    if (updated.status !== 'DRAFT') {
      throw new ConflictException(
        `Pelanggaran workflow: hasil revisi draft harus berstatus DRAFT, diterima ${updated.status}.`,
      );
    }

    // Audit log sekunder untuk mencatat actorType AI_AGENT & alasan revisi
    // sampai kontrak atomik Yosef aktif (`usesAtomicEditPlan: true`).
    // editPlan milik Yosef sudah mencatat EDIT_WORK_PLAN secara atomik di dalam transaksi,
    // sehingga kegagalan audit sekunder tidak boleh membatalkan hasil revisi atau memicu retry duplikat.
    if (!deps.usesAtomicEditPlan) {
      try {
        await deps.appendAuditLog(input.ownerId, {
          actorType: 'AI_AGENT',
          action: 'REVISE_DRAFT_WORK_PLAN',
          entityType: 'WorkSchedule',
          entityId: updated.id,
          details: {
            previousStatus: existing.status,
            newStatus: updated.status,
            changedFields: Object.keys(changes),
            revisionReason: atomicOptions.revisionReason,
          },
        });
      } catch (error) {
        deps.logger?.warn(
          `[DRAFT-REVISION-AUDIT] Gagal mencatat audit sekunder REVISE_DRAFT_WORK_PLAN untuk ${updated.id}: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    }

    return {
      updatedDraft: { ...updated },
      notice: `Draft "${updated.title}" berhasil diperbarui (status dikembalikan ke DRAFT) dan tercatat di audit log. Menunggu peninjauan dan persetujuan pengelola kebun.`,
    };
  });
}

import { BadRequestException, Injectable } from '@nestjs/common';
import type {
  GetApprovalStatusInput,
  GetApprovalStatusOutput,
} from '../ai/contracts/external-modules.contracts';
import { FarmRepository } from '../database/repositories/farm.repository';
import { WorkRepository } from '../database/repositories/work.repository';
import { ApprovalNextStatus, CreateApprovalDto } from './dto/approval.dto';

@Injectable()
export class ApprovalsService {
  constructor(
    private readonly work: WorkRepository,
    private readonly farm: FarmRepository,
  ) {}

  private resolveNextStatus(
    decision: CreateApprovalDto['decision'],
    requested?: ApprovalNextStatus,
  ): ApprovalNextStatus {
    if (decision === 'APPROVED') {
      if (requested && requested !== 'APPROVED') {
        throw new BadRequestException(
          'Keputusan APPROVED hanya dapat mengubah status jadwal menjadi APPROVED.',
        );
      }
      return 'APPROVED';
    }

    if (decision === 'REJECTED') {
      if (requested && requested !== 'REJECTED') {
        throw new BadRequestException(
          'Keputusan REJECTED hanya dapat mengubah status jadwal menjadi REJECTED.',
        );
      }
      return 'REJECTED';
    }

    // decision === 'MODIFIED'
    if (requested === 'REJECTED') {
      throw new BadRequestException(
        'Keputusan MODIFIED tidak dapat mengubah status jadwal menjadi REJECTED. Gunakan keputusan REJECTED.',
      );
    }
    return requested ?? 'PENDING_APPROVAL';
  }

  /**
   * Mencatat keputusan persetujuan/modifikasi/penolakan manusia secara atomik.
   * TIDAK pernah mengubah stok inventaris.
   */
  async recordDecision(ownerId: string, dto: CreateApprovalDto) {
    const nextStatus = this.resolveNextStatus(dto.decision, dto.nextStatus);
    const schedule = await this.work.getSchedule(ownerId, dto.workScheduleId);

    const snapshotPlan = {
      workScheduleId: schedule.id,
      blockId: schedule.blockId,
      inventoryItemId: schedule.inventoryItemId,
      doseRuleId: schedule.doseRuleId,
      title: schedule.title,
      workType: schedule.workType,
      scheduledAt: schedule.scheduledAt.toISOString(),
      plannedQuantity: schedule.plannedQuantity,
      plannedUnit: schedule.plannedUnit,
      recommendationReason: schedule.recommendationReason,
      previousStatus: schedule.status,
      nextStatus,
    };

    const approval = await this.work.saveApproval(ownerId, {
      workScheduleId: schedule.id,
      decision: dto.decision,
      decisionNotes: dto.decisionNotes?.trim() || null,
      snapshotPlan,
      nextStatus,
    });

    const updatedSchedule = await this.work.getSchedule(ownerId, schedule.id);
    return {
      approval,
      workSchedule: updatedSchedule,
    };
  }

  listBySchedule(ownerId: string, workScheduleId: string) {
    return this.work.listApprovals(ownerId, workScheduleId);
  }

  /**
   * Ringkasan status persetujuan READ-ONLY milik pengguna (digunakan endpoint HTTP dan tool AI get_approval_status).
   */
  async getApprovalStatusForAi(input: GetApprovalStatusInput): Promise<GetApprovalStatusOutput> {
    const limit =
      typeof input.limit === 'number' && Number.isInteger(input.limit)
        ? Math.min(Math.max(input.limit, 1), 20)
        : 10;

    if (input.blockId) {
      await this.farm.getBlock(input.ownerId, input.blockId, {
        notFound: 'Blok kebun tidak ditemukan.',
        forbidden: 'Anda tidak memiliki akses ke blok kebun ini.',
      });
    }

    const schedules = input.workScheduleId
      ? [await this.work.getSchedule(input.ownerId, input.workScheduleId)]
      : await this.work.listSchedules(input.ownerId, {
          blockId: input.blockId,
          orderBy: 'createdAt_desc',
          limit,
        });

    const filteredSchedules =
      input.blockId && input.workScheduleId
        ? schedules.filter((s) => s.blockId === input.blockId)
        : schedules;

    const blocks = await this.farm.getBlocksByIds(
      input.ownerId,
      filteredSchedules.map((s) => s.blockId),
    );

    const items = await Promise.all(
      filteredSchedules.map(async (schedule) => {
        const approvals = await this.work.listApprovals(input.ownerId, schedule.id);
        const latest = approvals[0] ?? null;
        const block = blocks.get(schedule.blockId);
        return {
          workScheduleId: schedule.id,
          title: schedule.title,
          scheduleStatus: schedule.status,
          latestDecision: latest?.decision ?? null,
          decisionNotes: latest?.decisionNotes ?? null,
          decidedAt: latest?.decidedAt ? latest.decidedAt.toISOString() : null,
          blockName: block?.name,
          scheduledAt: schedule.scheduledAt.toISOString(),
        };
      }),
    );

    return {
      count: items.length,
      items,
      note: 'Status persetujuan bersifat read-only. Keputusan menyetujui/mengubah/menolak hanya dapat dilakukan langsung oleh pengelola kebun.',
    };
  }
}

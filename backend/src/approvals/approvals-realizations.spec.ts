import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { ApprovalsService } from './approvals.service';
import { RealizationsService } from '../realizations/realizations.service';
import { FarmRepository } from '../database/repositories/farm.repository';
import { WorkRepository } from '../database/repositories/work.repository';
import type { WorkSchedule } from '../database/firestore/entities';

const OWNER_A = '11111111-1111-4111-8111-111111111111';
const OWNER_B = '22222222-2222-4222-8222-222222222222';
const BLOCK_A = '33333333-3333-4333-8333-333333333333';
const SCHEDULE_A = '44444444-4444-4444-8444-444444444444';
const ITEM_A = '55555555-5555-4555-8555-555555555555';

const makeSchedule = (overrides: Partial<WorkSchedule> = {}): WorkSchedule => ({
  id: SCHEDULE_A,
  ownerId: OWNER_A,
  blockId: BLOCK_A,
  inventoryItemId: ITEM_A,
  doseRuleId: null,
  title: 'Pemupukan Blok A1',
  workType: 'FERTILIZATION',
  scheduledAt: new Date('2026-12-26T08:00:00.000Z'),
  plannedQuantity: 15,
  plannedUnit: 'kg',
  recommendationReason: 'Uji persetujuan manusia.',
  weatherContext: null,
  limitations: null,
  generatedByAi: true,
  status: 'DRAFT',
  isSimulation: false,
  createdAt: new Date('2026-12-25T08:00:00.000Z'),
  updatedAt: new Date('2026-12-25T08:00:00.000Z'),
  ...overrides,
});

describe('ApprovalsService & RealizationsService (Unit)', () => {
  describe('ApprovalsService', () => {
    it('maps APPROVED/REJECTED/MODIFIED decisions safely and snapshots plan', async () => {
      const currentSchedule = makeSchedule();
      const saveApproval = jest.fn(async (_ownerId, input) => ({
        id: 'app-1',
        ownerId: OWNER_A,
        workScheduleId: input.workScheduleId,
        decision: input.decision,
        decisionNotes: input.decisionNotes ?? null,
        snapshotPlan: input.snapshotPlan ?? null,
        decidedAt: new Date('2026-12-25T10:00:00.000Z'),
      }));
      const workMock = {
        getSchedule: jest.fn(async (ownerId: string) => {
          if (ownerId !== OWNER_A) throw new ForbiddenException('forbidden');
          return currentSchedule;
        }),
        saveApproval,
        listApprovals: jest.fn().mockResolvedValue([]),
        listSchedules: jest.fn().mockResolvedValue([currentSchedule]),
      } as unknown as WorkRepository;
      const farmMock = {
        getBlock: jest.fn(),
        getBlocksByIds: jest.fn().mockResolvedValue(new Map([[BLOCK_A, { id: BLOCK_A, name: 'Blok A1' }]])),
      } as unknown as FarmRepository;

      const service = new ApprovalsService(workMock, farmMock);

      // APPROVED decision
      await service.recordDecision(OWNER_A, {
        workScheduleId: SCHEDULE_A,
        decision: 'APPROVED',
        decisionNotes: 'Setuju dijalankan.',
      });
      expect(saveApproval).toHaveBeenLastCalledWith(
        OWNER_A,
        expect.objectContaining({
          workScheduleId: SCHEDULE_A,
          decision: 'APPROVED',
          nextStatus: 'APPROVED',
          snapshotPlan: expect.objectContaining({
            previousStatus: 'DRAFT',
            nextStatus: 'APPROVED',
            title: 'Pemupukan Blok A1',
          }),
        }),
      );

      // REJECTED decision
      await service.recordDecision(OWNER_A, {
        workScheduleId: SCHEDULE_A,
        decision: 'REJECTED',
        decisionNotes: 'Tunda karena hujan.',
      });
      expect(saveApproval).toHaveBeenLastCalledWith(
        OWNER_A,
        expect.objectContaining({ decision: 'REJECTED', nextStatus: 'REJECTED' }),
      );

      // MODIFIED defaults to PENDING_APPROVAL
      await service.recordDecision(OWNER_A, {
        workScheduleId: SCHEDULE_A,
        decision: 'MODIFIED',
        decisionNotes: 'Ubah takaran jadi 10 kg.',
      });
      expect(saveApproval).toHaveBeenLastCalledWith(
        OWNER_A,
        expect.objectContaining({ decision: 'MODIFIED', nextStatus: 'PENDING_APPROVAL' }),
      );

      // Contradictory transitions rejected
      await expect(
        service.recordDecision(OWNER_A, {
          workScheduleId: SCHEDULE_A,
          decision: 'APPROVED',
          nextStatus: 'REJECTED',
        }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.recordDecision(OWNER_A, {
          workScheduleId: SCHEDULE_A,
          decision: 'REJECTED',
          nextStatus: 'APPROVED',
        }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.recordDecision(OWNER_A, {
          workScheduleId: SCHEDULE_A,
          decision: 'MODIFIED',
          nextStatus: 'REJECTED',
        }),
      ).rejects.toThrow(BadRequestException);

      // Cross-owner denied
      await expect(
        service.recordDecision(OWNER_B, {
          workScheduleId: SCHEDULE_A,
          decision: 'APPROVED',
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('returns read-only approval status summary for AI ToolRegistry', async () => {
      const schedule = makeSchedule({ status: 'APPROVED' });
      const workMock = {
        getSchedule: jest.fn().mockResolvedValue(schedule),
        listSchedules: jest.fn().mockResolvedValue([schedule]),
        listApprovals: jest.fn().mockResolvedValue([
          {
            id: 'app-1',
            ownerId: OWNER_A,
            workScheduleId: SCHEDULE_A,
            decision: 'APPROVED',
            decisionNotes: 'Oke',
            snapshotPlan: null,
            decidedAt: new Date('2026-12-25T10:00:00.000Z'),
          },
        ]),
      } as unknown as WorkRepository;
      const farmMock = {
        getBlock: jest.fn().mockResolvedValue({ id: BLOCK_A, name: 'Blok A1' }),
        getBlocksByIds: jest
          .fn()
          .mockResolvedValue(new Map([[BLOCK_A, { id: BLOCK_A, name: 'Blok A1' }]])),
      } as unknown as FarmRepository;

      const service = new ApprovalsService(workMock, farmMock);
      const output = await service.getApprovalStatusForAi({ ownerId: OWNER_A, limit: 5 });

      expect(output.count).toBe(1);
      expect(output.items[0]).toMatchObject({
        workScheduleId: SCHEDULE_A,
        scheduleStatus: 'APPROVED',
        latestDecision: 'APPROVED',
        blockName: 'Blok A1',
      });
      expect(output.note.toLowerCase()).toContain('read-only');
    });
  });

  describe('RealizationsService', () => {
    it('rejects cross-owner or traversal photoStoragePath and delegates valid requests', async () => {
      const confirmRealization = jest.fn().mockResolvedValue({
        realization: { id: 'real-1', workScheduleId: SCHEDULE_A, actualQuantityUsed: 12 },
        stockMovement: { id: 'mov-1', quantityChange: -12, balanceAfter: 88 },
        replayed: false,
      });
      const workMock = {
        confirmRealization,
        getSchedule: jest.fn().mockResolvedValue(makeSchedule({ status: 'COMPLETED' })),
        getRealization: jest.fn().mockResolvedValue(null),
      } as unknown as WorkRepository;

      const service = new RealizationsService(workMock);

      await expect(
        service.confirm(OWNER_A, {
          workScheduleId: SCHEDULE_A,
          idempotencyKey: 'key-traversal',
          actualDate: '2026-12-26T08:00:00.000Z',
          actualQuantityUsed: 12,
          photoStoragePath: `${OWNER_B}/block/foto.jpg`,
        }),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        service.confirm(OWNER_A, {
          workScheduleId: SCHEDULE_A,
          idempotencyKey: 'key-dotdot',
          actualDate: '2026-12-26T08:00:00.000Z',
          actualQuantityUsed: 12,
          photoStoragePath: `${OWNER_A}/../${OWNER_B}/foto.jpg`,
        }),
      ).rejects.toThrow(ForbiddenException);

      expect(confirmRealization).not.toHaveBeenCalled();

      const ok = await service.confirm(OWNER_A, {
        workScheduleId: SCHEDULE_A,
        idempotencyKey: 'key-valid-1',
        actualDate: '2026-12-26T08:00:00.000Z',
        actualQuantityUsed: 12,
        quantityUnit: 'kg',
        observations: 'Berjalan baik',
        photoStoragePath: `${OWNER_A}/${BLOCK_A}/realisasi.jpg`,
      });

      expect(ok.replayed).toBe(false);
      expect(ok.workSchedule.status).toBe('COMPLETED');
      expect(confirmRealization).toHaveBeenCalledWith(
        OWNER_A,
        expect.objectContaining({
          workScheduleId: SCHEDULE_A,
          idempotencyKey: 'key-valid-1',
          actualQuantityUsed: 12,
          quantityUnit: 'kg',
          photoStoragePath: `${OWNER_A}/${BLOCK_A}/realisasi.jpg`,
        }),
      );
    });
  });
});

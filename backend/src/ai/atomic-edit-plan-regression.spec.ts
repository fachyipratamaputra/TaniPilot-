import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import type { Transaction } from 'firebase-admin/firestore';
import { ApprovalWorkflowRepository } from '../approvals/approval-workflow.repository';
import { COLLECTIONS } from '../database/firestore/collections';
import type { AuditLog, WorkSchedule } from '../database/firestore/entities';
import { FirestoreService } from '../database/firestore/firestore.service';
import { ActivityRepository } from '../database/repositories/activity.repository';
import {
  DraftRevisionLockManager,
  type EditWorkPlanAtomicOptions,
  executeGuardedDraftRevision,
} from './tools/draft-revision-guard';

const OWNER_A = '11111111-1111-4111-8111-111111111111';
const OWNER_B = '22222222-2222-4222-8222-222222222222';
const SCHEDULE_ID = '44444444-4444-4444-8444-444444444444';
const BLOCK_ID = '33333333-3333-4333-8333-333333333333';

function makeSchedule(overrides: Partial<WorkSchedule> = {}): WorkSchedule {
  return {
    id: SCHEDULE_ID,
    ownerId: OWNER_A,
    blockId: BLOCK_ID,
    inventoryItemId: null,
    doseRuleId: null,
    title: 'Penyiraman Pagi Blok A1',
    workType: 'OTHER_CARE',
    scheduledAt: new Date('2026-12-30T01:00:00.000Z'),
    plannedQuantity: 10,
    plannedUnit: 'L',
    recommendationReason: 'Pemeriksaan kelembapan awal.',
    limitations: null,
    weatherContext: null,
    generatedByAi: true,
    status: 'PENDING_APPROVAL',
    isSimulation: false,
    createdAt: new Date('2026-12-29T07:00:00.000Z'),
    updatedAt: new Date('2026-12-29T07:00:00.000Z'),
    ...overrides,
  };
}

/**
 * Simulasi in-memory Firestore dengan optimistic concurrency control (version check & retry)
 * untuk membuktikan semantik atomik lintas instance serverless secara deterministik.
 */
class InMemoryTransactionalStore {
  schedules = new Map<string, { data: WorkSchedule; version: number }>();
  auditLogs: AuditLog[] = [];
  approvals = new Map<string, Record<string, unknown>>();
  transactionCalls = 0;
  transactionRetries = 0;

  seedSchedule(schedule: WorkSchedule): void {
    this.schedules.set(schedule.id, { data: { ...schedule }, version: 1 });
  }

  getSchedule(id: string): WorkSchedule {
    const entry = this.schedules.get(id);
    if (!entry) throw new Error(`Schedule ${id} tidak ditemukan.`);
    return { ...entry.data };
  }

  async runTransaction<T>(
    fn: (ctx: {
      readSchedule: (id: string) => Promise<WorkSchedule | null>;
      stageUpdateSchedule: (id: string, patch: Partial<WorkSchedule>) => void;
      stageAuditLog: (log: AuditLog) => void;
      stageApproval: (id: string, doc: Record<string, unknown>) => void;
    }) => Promise<T>,
    options?: { beforeCommit?: (attempt: number) => Promise<void> },
  ): Promise<T> {
    this.transactionCalls += 1;
    const maxAttempts = 5;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      const readVersions = new Map<string, number>();
      const pendingUpdates = new Map<string, Partial<WorkSchedule>>();
      const pendingAudits: AuditLog[] = [];
      const pendingApprovals = new Map<string, Record<string, unknown>>();

      const result = await fn({
        readSchedule: async (id) => {
          const entry = this.schedules.get(id);
          readVersions.set(id, entry?.version ?? 0);
          return entry ? { ...entry.data } : null;
        },
        stageUpdateSchedule: (id, patch) => {
          pendingUpdates.set(id, patch);
        },
        stageAuditLog: (log) => {
          pendingAudits.push(log);
        },
        stageApproval: (id, doc) => {
          pendingApprovals.set(id, doc);
        },
      });

      if (options?.beforeCommit) {
        await options.beforeCommit(attempt);
      }

      // Verifikasi optimistik: jika ada versi yang berubah sejak dibaca, retry seluruh transaksi.
      let conflict = false;
      for (const [id, expectedVersion] of readVersions.entries()) {
        const currentVersion = this.schedules.get(id)?.version ?? 0;
        if (currentVersion !== expectedVersion) {
          conflict = true;
          break;
        }
      }

      if (conflict) {
        this.transactionRetries += 1;
        if (attempt === maxAttempts) {
          throw new Error('Transaksi gagal karena konflik konkurensi berulang.');
        }
        continue;
      }

      // Commit atomik seluruh operasi tulis & audit log.
      for (const [id, patch] of pendingUpdates.entries()) {
        const entry = this.schedules.get(id)!;
        this.schedules.set(id, {
          data: { ...entry.data, ...patch },
          version: entry.version + 1,
        });
      }
      for (const [id, doc] of pendingApprovals.entries()) {
        this.approvals.set(id, doc);
      }
      this.auditLogs.push(...pendingAudits);
      return result;
    }

    throw new Error('Unreachable transaction loop exit.');
  }
}

/**
 * Implementasi referensi sesuai kontrak docs/KONTRAK_ATOMIK_EDIT_PLAN_YOSEF.md
 * di atas store transaksional optimistik.
 */
function makeContractEditPlan(
  store: InMemoryTransactionalStore,
  hooks?: { beforeCommit?: (attempt: number) => Promise<void> },
) {
  return (
    ownerId: string,
    scheduleId: string,
    changes: Partial<Pick<WorkSchedule, 'title' | 'scheduledAt' | 'plannedQuantity'>>,
    options?: EditWorkPlanAtomicOptions,
  ): Promise<WorkSchedule> => {
    const patch = Object.fromEntries(Object.entries(changes).filter(([, v]) => v !== undefined));
    if (Object.keys(patch).length === 0) {
      throw new BadRequestException('Tidak ada perubahan yang dikirim.');
    }
    const allowedStatuses: WorkSchedule['status'][] = options?.allowedStatuses?.length
      ? options.allowedStatuses
      : ['DRAFT', 'PENDING_APPROVAL', 'APPROVED'];
    const actorType = options?.actorType ?? 'USER';
    const revisionReason = options?.revisionReason?.trim().slice(0, 500) || null;

    return store.runTransaction(
      async (tx) => {
        const schedule = await tx.readSchedule(scheduleId);
        if (!schedule) throw new ConflictException('Rencana pekerjaan tidak ditemukan.');
        if (schedule.ownerId !== ownerId) {
          throw new ForbiddenException('Anda tidak memiliki akses ke rencana pekerjaan ini.');
        }
        if (!allowedStatuses.includes(schedule.status)) {
          throw new ConflictException(
            `Aksi tidak diizinkan untuk jadwal berstatus ${schedule.status}.`,
          );
        }
        const updatedAt = new Date();
        tx.stageUpdateSchedule(schedule.id, {
          ...patch,
          status: 'DRAFT',
          updatedAt,
        });
        tx.stageAuditLog({
          id: `audit-${Math.random().toString(36).slice(2, 10)}`,
          ownerId,
          actorType,
          action: 'EDIT_WORK_PLAN',
          entityType: 'WorkSchedule',
          entityId: schedule.id,
          details: {
            previousStatus: schedule.status,
            changedFields: Object.keys(patch),
            revisionReason,
          },
          createdAt: updatedAt,
        });
        return { ...schedule, ...patch, status: 'DRAFT', updatedAt };
      },
      hooks,
    );
  };
}

function makeContractDecide(
  store: InMemoryTransactionalStore,
  hooks?: { beforeCommit?: (attempt: number) => Promise<void> },
) {
  return (
    ownerId: string,
    scheduleId: string,
    decision: 'APPROVED' | 'REJECTED',
  ): Promise<WorkSchedule> =>
    store.runTransaction(
      async (tx) => {
        const schedule = await tx.readSchedule(scheduleId);
        if (!schedule) throw new ConflictException('Rencana pekerjaan tidak ditemukan.');
        if (schedule.ownerId !== ownerId) {
          throw new ForbiddenException('Anda tidak memiliki akses ke rencana pekerjaan ini.');
        }
        if (schedule.status !== 'PENDING_APPROVAL') {
          throw new ConflictException(
            `Aksi tidak diizinkan untuk jadwal berstatus ${schedule.status}.`,
          );
        }
        const updatedAt = new Date();
        tx.stageApproval(`app-${Date.now()}`, { workScheduleId: scheduleId, decision });
        tx.stageUpdateSchedule(schedule.id, { status: decision, updatedAt });
        tx.stageAuditLog({
          id: `audit-${Math.random().toString(36).slice(2, 10)}`,
          ownerId,
          actorType: 'USER',
          action: 'RECORD_APPROVAL',
          entityType: 'WorkSchedule',
          entityId: schedule.id,
          details: { decision },
          createdAt: updatedAt,
        });
        return { ...schedule, status: decision, updatedAt };
      },
      hooks,
    );
}

describe('Atomic Edit Plan Regression Suite (Putra Scope)', () => {
  describe('Target Atomic Contract Semantics (usesAtomicEditPlan: true)', () => {
    it('records actorType AI_AGENT and truncated revisionReason in atomic EDIT_WORK_PLAN audit event', async () => {
      const store = new InMemoryTransactionalStore();
      store.seedSchedule(makeSchedule({ status: 'DRAFT' }));
      const appendAuditLog = jest.fn();
      const longReason = `R-${'a'.repeat(560)}`;

      const res = await executeGuardedDraftRevision(
        {
          getSchedule: async () => store.getSchedule(SCHEDULE_ID),
          editPlan: makeContractEditPlan(store),
          appendAuditLog,
          usesAtomicEditPlan: true,
        },
        {
          ownerId: OWNER_A,
          scheduleId: SCHEDULE_ID,
          title: 'Penyiraman Revisi AI',
          revisionReason: longReason,
        },
        (raw) => new Date(raw),
      );

      expect(res.updatedDraft.status).toBe('DRAFT');
      expect(store.auditLogs).toHaveLength(1);
      expect(store.auditLogs[0]).toMatchObject({
        ownerId: OWNER_A,
        actorType: 'AI_AGENT',
        action: 'EDIT_WORK_PLAN',
        entityType: 'WorkSchedule',
        entityId: SCHEDULE_ID,
        details: {
          previousStatus: 'DRAFT',
          changedFields: ['title'],
          revisionReason: longReason.slice(0, 500),
        },
      });
      // Tidak boleh ada duplikasi audit sekunder saat mode atomik aktif.
      expect(appendAuditLog).not.toHaveBeenCalled();
    });

    it('preserves default actorType USER and APPROVED editability for human callers without options', async () => {
      const store = new InMemoryTransactionalStore();
      store.seedSchedule(makeSchedule({ status: 'APPROVED' }));
      const atomicEdit = makeContractEditPlan(store);

      const updated = await atomicEdit(OWNER_A, SCHEDULE_ID, { title: 'Revisi Pengelola' });

      expect(updated.status).toBe('DRAFT');
      expect(store.auditLogs).toHaveLength(1);
      expect(store.auditLogs[0]).toMatchObject({
        actorType: 'USER',
        action: 'EDIT_WORK_PLAN',
        details: {
          previousStatus: 'APPROVED',
          changedFields: ['title'],
          revisionReason: null,
        },
      });
    });

    it('blocks another owner from editing draft in both pre-check and atomic transaction', async () => {
      const store = new InMemoryTransactionalStore();
      store.seedSchedule(makeSchedule({ ownerId: OWNER_A, status: 'DRAFT' }));
      const atomicEdit = makeContractEditPlan(store);
      const appendAuditLog = jest.fn();

      // 1. Pre-check menolak owner lain.
      await expect(
        executeGuardedDraftRevision(
          {
            getSchedule: async () => store.getSchedule(SCHEDULE_ID),
            editPlan: atomicEdit,
            appendAuditLog,
            usesAtomicEditPlan: true,
          },
          { ownerId: OWNER_B, scheduleId: SCHEDULE_ID, title: 'Bajakan' },
          (raw) => new Date(raw),
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);

      // 2. Jika pre-check terlewati (mis. lintas instance), transaksi atomik tetap menolak owner lain.
      await expect(
        atomicEdit(
          OWNER_B,
          SCHEDULE_ID,
          { title: 'Bajakan Langsung' },
          { allowedStatuses: ['DRAFT', 'PENDING_APPROVAL'], actorType: 'AI_AGENT' },
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);

      expect(store.getSchedule(SCHEDULE_ID).title).toBe('Penyiraman Pagi Blok A1');
      expect(store.auditLogs).toHaveLength(0);
      expect(appendAuditLog).not.toHaveBeenCalled();
    });

    it.each(['DRAFT', 'PENDING_APPROVAL'] as const)(
      'allows AI revision on %s schedule and resets status to DRAFT with accurate previousStatus',
      async (initialStatus) => {
        const store = new InMemoryTransactionalStore();
        store.seedSchedule(makeSchedule({ status: initialStatus }));
        const appendAuditLog = jest.fn();

        const res = await executeGuardedDraftRevision(
          {
            getSchedule: async () => store.getSchedule(SCHEDULE_ID),
            editPlan: makeContractEditPlan(store),
            appendAuditLog,
            usesAtomicEditPlan: true,
          },
          {
            ownerId: OWNER_A,
            scheduleId: SCHEDULE_ID,
            plannedQuantity: 15,
            revisionReason: 'Penyesuaian lapangan',
          },
          (raw) => new Date(raw),
        );

        expect(res.updatedDraft.status).toBe('DRAFT');
        expect(res.updatedDraft.plannedQuantity).toBe(15);
        expect(store.auditLogs).toHaveLength(1);
        expect(store.auditLogs[0].actorType).toBe('AI_AGENT');
        expect(store.auditLogs[0].details).toMatchObject({
          previousStatus: initialStatus,
          changedFields: ['plannedQuantity'],
          revisionReason: 'Penyesuaian lapangan',
        });
        expect(appendAuditLog).not.toHaveBeenCalled();
      },
    );

    it.each(['APPROVED', 'REJECTED', 'COMPLETED', 'CANCELLED'] as const)(
      'rejects AI revision when status becomes %s after pre-check (TOCTOU protection inside transaction)',
      async (concurrentStatus) => {
        const store = new InMemoryTransactionalStore();
        store.seedSchedule(makeSchedule({ status: 'PENDING_APPROVAL' }));
        const appendAuditLog = jest.fn();

        await expect(
          executeGuardedDraftRevision(
            {
              // Pre-check melihat status lama PENDING_APPROVAL.
              getSchedule: async () => makeSchedule({ status: 'PENDING_APPROVAL' }),
              editPlan: (ownerId, scheduleId, changes, options) => {
                // Simulasi manusia mengubah status tepat sebelum transaksi AI berjalan.
                store.seedSchedule(makeSchedule({ status: concurrentStatus }));
                return makeContractEditPlan(store)(ownerId, scheduleId, changes, options);
              },
              appendAuditLog,
              usesAtomicEditPlan: true,
            },
            { ownerId: OWNER_A, scheduleId: SCHEDULE_ID, title: 'Revisi Terlambat' },
            (raw) => new Date(raw),
          ),
        ).rejects.toBeInstanceOf(ConflictException);

        expect(store.getSchedule(SCHEDULE_ID).status).toBe(concurrentStatus);
        expect(store.getSchedule(SCHEDULE_ID).title).toBe('Penyiraman Pagi Blok A1');
        expect(store.auditLogs).toHaveLength(0);
        expect(appendAuditLog).not.toHaveBeenCalled();
      },
    );

    it('prevents concurrent AI revision and human APPROVED decision from overwriting based on stale status', async () => {
      const store = new InMemoryTransactionalStore();
      store.seedSchedule(makeSchedule({ status: 'PENDING_APPROVAL' }));
      const decide = makeContractDecide(store);

      // Koordinasi agar AI membaca PENDING_APPROVAL dahulu, lalu manusia menyetujui
      // SEBELUM AI sempat commit (simulasi dua instance serverless berbeda tanpa lock bersama).
      let humanApproved = false;
      const aiEditWithRace = makeContractEditPlan(store, {
        beforeCommit: async (attempt) => {
          if (attempt === 1 && !humanApproved) {
            humanApproved = true;
            await decide(OWNER_A, SCHEDULE_ID, 'APPROVED');
          }
        },
      });

      const aiCall = executeGuardedDraftRevision(
        {
          getSchedule: async () => makeSchedule({ status: 'PENDING_APPROVAL' }),
          editPlan: aiEditWithRace,
          appendAuditLog: jest.fn(),
          usesAtomicEditPlan: true,
          lockManager: new DraftRevisionLockManager(), // instance terpisah
        },
        {
          ownerId: OWNER_A,
          scheduleId: SCHEDULE_ID,
          title: 'Revisi AI Bersamaan Approval',
          revisionReason: 'Race test AI vs Human',
        },
        (raw) => new Date(raw),
      );

      // Saat AI retry transaksi, AI wajib membaca status terbaru APPROVED dan abort ConflictException.
      await expect(aiCall).rejects.toBeInstanceOf(ConflictException);
      expect(store.transactionRetries).toBeGreaterThanOrEqual(1);
      expect(store.getSchedule(SCHEDULE_ID).status).toBe('APPROVED');
      expect(store.getSchedule(SCHEDULE_ID).title).toBe('Penyiraman Pagi Blok A1');
      // Hanya RECORD_APPROVAL manusia yang tercatat; tidak ada EDIT_WORK_PLAN palsu.
      expect(store.auditLogs).toHaveLength(1);
      expect(store.auditLogs[0]).toMatchObject({
        actorType: 'USER',
        action: 'RECORD_APPROVAL',
      });
    });

    it('ensures two concurrent cross-instance AI revisions do not both record stale previousStatus', async () => {
      const store = new InMemoryTransactionalStore();
      store.seedSchedule(makeSchedule({ status: 'PENDING_APPROVAL' }));

      let secondExecuted = false;
      const firstEdit = makeContractEditPlan(store, {
        beforeCommit: async (attempt) => {
          if (attempt === 1 && !secondExecuted) {
            secondExecuted = true;
            // Instance AI #2 commit lebih dulu dari status PENDING_APPROVAL -> DRAFT.
            await executeGuardedDraftRevision(
              {
                getSchedule: async () => store.getSchedule(SCHEDULE_ID),
                editPlan: makeContractEditPlan(store),
                appendAuditLog: jest.fn(),
                usesAtomicEditPlan: true,
                lockManager: new DraftRevisionLockManager(),
              },
              {
                ownerId: OWNER_A,
                scheduleId: SCHEDULE_ID,
                title: 'Revisi AI Instance 2',
                revisionReason: 'Instance 2',
              },
              (raw) => new Date(raw),
            );
          }
        },
      });

      // Instance AI #1 membaca PENDING_APPROVAL, konflik saat commit, lalu retry dan membaca DRAFT.
      await executeGuardedDraftRevision(
        {
          getSchedule: async () => makeSchedule({ status: 'PENDING_APPROVAL' }),
          editPlan: firstEdit,
          appendAuditLog: jest.fn(),
          usesAtomicEditPlan: true,
          lockManager: new DraftRevisionLockManager(),
        },
        {
          ownerId: OWNER_A,
          scheduleId: SCHEDULE_ID,
          title: 'Revisi AI Instance 1',
          revisionReason: 'Instance 1',
        },
        (raw) => new Date(raw),
      );

      expect(store.transactionRetries).toBe(1);
      expect(store.getSchedule(SCHEDULE_ID).status).toBe('DRAFT');
      expect(store.getSchedule(SCHEDULE_ID).title).toBe('Revisi AI Instance 1');
      expect(store.auditLogs).toHaveLength(2);
      expect(store.auditLogs[0].details).toMatchObject({
        previousStatus: 'PENDING_APPROVAL',
        revisionReason: 'Instance 2',
      });
      expect(store.auditLogs[1].details).toMatchObject({
        previousStatus: 'DRAFT',
        revisionReason: 'Instance 1',
      });
      expect(store.auditLogs.every((l) => l.actorType === 'AI_AGENT')).toBe(true);
    });

    it('does not duplicate audit events when secondary audit fails in legacy compatibility mode', async () => {
      const store = new InMemoryTransactionalStore();
      store.seedSchedule(makeSchedule({ status: 'PENDING_APPROVAL' }));
      const legacyEditSpy = jest.fn(makeContractEditPlan(store));
      const appendAuditLog = jest.fn().mockRejectedValueOnce(new Error('audit write timeout'));

      const res = await executeGuardedDraftRevision(
        {
          getSchedule: async () => store.getSchedule(SCHEDULE_ID),
          editPlan: (ownerId, scheduleId, changes) => legacyEditSpy(ownerId, scheduleId, changes),
          appendAuditLog,
          usesAtomicEditPlan: false,
        },
        {
          ownerId: OWNER_A,
          scheduleId: SCHEDULE_ID,
          title: 'Revisi Legacy',
        },
        (raw) => new Date(raw),
      );

      expect(res.updatedDraft.status).toBe('DRAFT');
      expect(legacyEditSpy).toHaveBeenCalledTimes(1);
      expect(appendAuditLog).toHaveBeenCalledTimes(1);
      expect(store.auditLogs).toHaveLength(1);
      expect(store.auditLogs[0].action).toBe('EDIT_WORK_PLAN');
    });
  });

  describe('Actual ApprovalWorkflowRepository.editPlan Characterization (Read-Only Audit)', () => {
    const createRepoHarness = (initialSchedule: WorkSchedule) => {
      let currentDoc = { ...initialSchedule };
      const txUpdates: Array<Record<string, unknown>> = [];
      const appendCalls: Array<{ ownerId: string; entry: Record<string, unknown>; tx?: unknown }> =
        [];
      const fakeTx = {
        get: jest.fn(async () => ({
          exists: true,
          data: () => ({ ...currentDoc }),
        })),
        update: jest.fn((_ref: unknown, patch: Record<string, unknown>) => {
          txUpdates.push(patch);
          currentDoc = { ...currentDoc, ...patch } as WorkSchedule;
          return txRef;
        }),
      };
      const txRef = fakeTx as unknown as Transaction;

      const firestore = {
        db: {
          collection: jest.fn((name: string) => ({
            doc: jest.fn((id: string) => ({ path: `${name}/${id}` })),
          })),
          runTransaction: jest.fn(async (fn: (tx: Transaction) => Promise<unknown>) => fn(txRef)),
        },
      } as unknown as FirestoreService;

      const activity = {
        appendAuditLog: jest.fn(
          async (ownerId: string, entry: Record<string, unknown>, tx?: Transaction) => {
            appendCalls.push({ ownerId, entry, tx });
            return { id: 'log-1' };
          },
        ),
      } as unknown as ActivityRepository;

      const repo = new ApprovalWorkflowRepository(firestore, activity);
      return { repo, firestore, txRef, txUpdates, appendCalls, collections: COLLECTIONS };
    };

    it('runs ownership check, status check, update, and audit log inside one Firestore transaction', async () => {
      const harness = createRepoHarness(makeSchedule({ status: 'DRAFT' }));

      await harness.repo.editPlan(OWNER_A, SCHEDULE_ID, { title: 'Cek Transaksi' });

      expect(harness.firestore.db.runTransaction).toHaveBeenCalledTimes(1);
      expect(harness.txUpdates).toHaveLength(1);
      expect(harness.appendCalls).toHaveLength(1);
      expect(harness.appendCalls[0].tx).toBe(harness.txRef);
    });

    it('rejects cross-owner access inside transaction without updating or writing audit log', async () => {
      const harness = createRepoHarness(makeSchedule({ ownerId: OWNER_A, status: 'DRAFT' }));

      await expect(
        harness.repo.editPlan(OWNER_B, SCHEDULE_ID, { title: 'Akses Salah' }),
      ).rejects.toBeInstanceOf(ForbiddenException);

      expect(harness.txUpdates).toHaveLength(0);
      expect(harness.appendCalls).toHaveLength(0);
    });

    it('enforces atomic contract: records actorType AI_AGENT and revisionReason, allows human default, and blocks APPROVED for AI', async () => {
      // 1. Pemanggil manusia lama (3 argumen) tetap mengizinkan APPROVED dan mencatat actorType USER.
      const humanHarness = createRepoHarness(makeSchedule({ status: 'APPROVED' }));
      const humanResult = await humanHarness.repo.editPlan(OWNER_A, SCHEDULE_ID, {
        title: 'Revisi Pengelola',
      });
      expect(humanResult.status).toBe('DRAFT');
      expect(humanHarness.appendCalls[0].entry).toMatchObject({
        actorType: 'USER',
        action: 'EDIT_WORK_PLAN',
        details: {
          previousStatus: 'APPROVED',
          changedFields: ['title'],
          revisionReason: null,
        },
      });

      // 2. Pemanggil AI_AGENT menolak status APPROVED di dalam transaksi bahkan bila opsi mencoba meloloskan APPROVED.
      const aiBlockedHarness = createRepoHarness(makeSchedule({ status: 'APPROVED' }));
      await expect(
        aiBlockedHarness.repo.editPlan(
          OWNER_A,
          SCHEDULE_ID,
          { title: 'Coba Ubah Approved' },
          {
            allowedStatuses: ['DRAFT', 'PENDING_APPROVAL', 'APPROVED'],
            actorType: 'AI_AGENT',
            revisionReason: 'Percobaan ilegal',
          },
        ),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(aiBlockedHarness.txUpdates).toHaveLength(0);
      expect(aiBlockedHarness.appendCalls).toHaveLength(0);

      // 3. Pemanggil AI_AGENT pada PENDING_APPROVAL berhasil, status kembali DRAFT, audit mencatat AI_AGENT & revisionReason.
      const longReason = `Alasan-${'x'.repeat(550)}`;
      const aiAllowedHarness = createRepoHarness(makeSchedule({ status: 'PENDING_APPROVAL' }));
      const aiResult = await aiAllowedHarness.repo.editPlan(
        OWNER_A,
        SCHEDULE_ID,
        { title: 'Revisi AI Atomik' },
        {
          allowedStatuses: ['DRAFT', 'PENDING_APPROVAL'],
          actorType: 'AI_AGENT',
          revisionReason: longReason,
        },
      );
      expect(aiResult.status).toBe('DRAFT');
      expect(aiAllowedHarness.appendCalls).toHaveLength(1);
      expect(aiAllowedHarness.appendCalls[0].tx).toBe(aiAllowedHarness.txRef);
      expect(aiAllowedHarness.appendCalls[0].entry).toMatchObject({
        actorType: 'AI_AGENT',
        action: 'EDIT_WORK_PLAN',
        details: {
          previousStatus: 'PENDING_APPROVAL',
          changedFields: ['title'],
          revisionReason: longReason.slice(0, 500),
        },
      });
    });
  });
});

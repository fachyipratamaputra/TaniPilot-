import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { randomUUID } from 'crypto';
import { DatabaseModule } from '../src/database/database.module';
import { SupabaseAuthGuard } from '../src/common/supabase-auth.guard';
import { ActivityRepository } from '../src/database/repositories/activity.repository';
import { FarmRepository } from '../src/database/repositories/farm.repository';
import { WorkRepository } from '../src/database/repositories/work.repository';
import { clearFirestore } from './emulator';
import {
  ApprovalWorkflowRepository,
  type WorkPlanActorType,
} from '../src/approvals/approval-workflow.repository';
import { ApprovalsModule } from '../src/approvals/approvals.module';

describe('Alur persetujuan', () => {
  let moduleRef: TestingModule;
  let farm: FarmRepository;
  let work: WorkRepository;
  let activity: ActivityRepository;
  let flow: ApprovalWorkflowRepository;
  const owner = randomUUID();

  beforeAll(async () => {
    await clearFirestore();
    moduleRef = await Test.createTestingModule({
      imports: [DatabaseModule, ApprovalsModule],
    })
      .overrideGuard(SupabaseAuthGuard)
      .useValue({ canActivate: () => true })
      .compile();
    await moduleRef.init();
    farm = moduleRef.get(FarmRepository);
    work = moduleRef.get(WorkRepository);
    activity = moduleRef.get(ActivityRepository);
    flow = moduleRef.get(ApprovalWorkflowRepository);
  });

  afterAll(async () => {
    await moduleRef?.close();
  });

  async function draft() {
    const orchard = await farm.createOrchard(owner, {
      name: 'Kebun',
      location: 'Batu',
      latitude: null,
      longitude: null,
      totalAreaHa: 1,
      primaryCrop: 'CITRUS',
      conditionNotes: null,
      isSimulation: false,
    });
    const block = await farm.createBlock(owner, {
      orchardId: orchard.id,
      name: 'Blok',
      areaHa: 0.5,
      cropType: 'CITRUS',
      plantCount: 10,
      plantAgeMonths: null,
      plantedAt: null,
      latitude: null,
      longitude: null,
      conditionNotes: null,
      isSimulation: false,
    });
    return work.saveDraft(owner, {
      blockId: block.id,
      title: 'Inspeksi',
      workType: 'INSPECTION',
      scheduledAt: new Date(),
    });
  }

  it('draft tidak bisa langsung disetujui atau direalisasikan', async () => {
    const { id } = await draft();
    await expect(flow.decide(owner, id, 'APPROVED')).rejects.toBeInstanceOf(ConflictException);
    await expect(
      work.confirmRealization(owner, {
        workScheduleId: id,
        idempotencyKey: randomUUID(),
        actualDate: new Date(),
        actualQuantityUsed: 0,
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('ajukan, setujui, edit, lalu wajib diajukan ulang', async () => {
    const { id } = await draft();
    await flow.submitForApproval(owner, id);
    expect((await flow.decide(owner, id, 'APPROVED')).status).toBe('APPROVED');
    expect((await flow.editPlan(owner, id, { title: 'Inspeksi ulang' })).status).toBe('DRAFT');
    await expect(flow.decide(owner, id, 'APPROVED')).rejects.toBeInstanceOf(ConflictException);
  });

  it('yang ditolak tidak bisa disetujui, dan pemilik lain ditolak', async () => {
    const { id } = await draft();
    await expect(flow.submitForApproval(randomUUID(), id)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await flow.submitForApproval(owner, id);
    await flow.decide(owner, id, 'REJECTED', 'Tidak perlu');
    await expect(flow.decide(owner, id, 'APPROVED')).rejects.toBeInstanceOf(ConflictException);
  });

  it('validasi runtime actorType, decision, dan field editPlan (fail-closed) + idempotency submit', async () => {
    const { id } = await draft();

    // actorType tidak valid wajib ditolak fail-closed di submitForApproval dan editPlan
    await expect(
      flow.submitForApproval(owner, id, 'ADMIN' as unknown as WorkPlanActorType),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      flow.editPlan(
        owner,
        id,
        { title: 'Coba bypass' },
        { actorType: 'ai_agent' as unknown as WorkPlanActorType },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      flow.editPlan(
        owner,
        id,
        { title: 'Coba bypass' },
        { actorType: 'SYSTEM' as unknown as WorkPlanActorType },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    // Validasi isi changes di editPlan
    await expect(
      flow.editPlan(owner, id, { title: '   ' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      flow.editPlan(owner, id, { plannedQuantity: 0 }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      flow.editPlan(owner, id, { plannedQuantity: -5 }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      flow.editPlan(owner, id, { scheduledAt: new Date('invalid') }),
    ).rejects.toBeInstanceOf(BadRequestException);

    // decision tidak valid wajib ditolak
    await expect(
      flow.decide(owner, id, 'AUTO_APPROVED' as unknown as 'APPROVED'),
    ).rejects.toBeInstanceOf(BadRequestException);

    // submitForApproval idempoten: panggilan kedua tidak menambah audit log duplikat
    await flow.submitForApproval(owner, id, 'AI_AGENT');
    await flow.submitForApproval(owner, id, 'AI_AGENT');
    const logs = await activity.listAuditLogsForEntity(owner, 'WorkSchedule', id);
    expect(logs.filter((l) => l.action === 'SUBMIT_FOR_APPROVAL')).toHaveLength(1);

    // AI_AGENT tetap tidak boleh mengedit APPROVED walau allowedStatuses disusupkan
    await flow.decide(owner, id, 'APPROVED', 'Sah oleh manusia');
    await expect(
      flow.editPlan(
        owner,
        id,
        { title: 'AI coba ubah APPROVED' },
        { actorType: 'AI_AGENT', allowedStatuses: ['APPROVED'] },
      ),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('saveApproval selalu menyegarkan snapshotPlan dari dokumen schedule di dalam transaksi', async () => {
    const { id } = await draft();
    await flow.editPlan(owner, id, { title: 'Judul Terbaru Di DB' });

    const approval = await work.saveApproval(owner, {
      workScheduleId: id,
      decision: 'APPROVED',
      decisionNotes: 'Disetujui sesuai data terbaru',
      nextStatus: 'APPROVED',
      snapshotPlan: {
        title: 'Judul Lama Stale',
        previousStatus: 'PENDING_APPROVAL',
        customMeta: 'tetap-terbawa',
      },
    });

    const snap = approval.snapshotPlan as Record<string, unknown>;
    expect(snap.title).toBe('Judul Terbaru Di DB');
    expect(snap.previousStatus).toBe('DRAFT');
    expect(snap.nextStatus).toBe('APPROVED');
    expect(snap.customMeta).toBe('tetap-terbawa');
  });
});

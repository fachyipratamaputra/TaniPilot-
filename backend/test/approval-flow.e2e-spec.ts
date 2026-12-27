import { ConflictException, ForbiddenException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { randomUUID } from 'crypto';
import { DatabaseModule } from '../src/database/database.module';
import { SupabaseAuthGuard } from '../src/common/supabase-auth.guard';
import { FarmRepository } from '../src/database/repositories/farm.repository';
import { WorkRepository } from '../src/database/repositories/work.repository';
import { clearFirestore } from './emulator';
import { ApprovalWorkflowRepository } from '../src/approvals/approval-workflow.repository';
import { ApprovalsModule } from '../src/approvals/approvals.module';

describe('Alur persetujuan', () => {
  let moduleRef: TestingModule;
  let farm: FarmRepository;
  let work: WorkRepository;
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
});

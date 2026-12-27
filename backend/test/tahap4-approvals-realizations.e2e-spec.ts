import 'dotenv/config';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { randomUUID } from 'crypto';
import * as request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { ToolRegistryService } from '../src/ai/tools/tool-registry.service';
import {
  ApprovalDecision,
  WorkScheduleStatus,
  WorkType,
} from '../src/common/domain.enums';
import { SupabaseService, VerifiedSupabaseUser } from '../src/common/supabase.service';
import { ActivityRepository } from '../src/database/repositories/activity.repository';
import { WorkRepository } from '../src/database/repositories/work.repository';
import { clearFirestore } from './emulator';

describe('Tahap 4 Approvals, Realizations & AI Tool Status (Firestore Emulator)', () => {
  let app: INestApplication<App>;
  let work: WorkRepository;
  let activity: ActivityRepository;
  let toolRegistry: ToolRegistryService;

  const userAId = randomUUID();
  const userBId = randomUUID();
  const tokenA = `test-supabase-tahap4-a-${userAId}`;
  const tokenB = `test-supabase-tahap4-b-${userBId}`;

  let blockAId: string;
  let itemAId: string;

  beforeAll(async () => {
    const testSupabaseUsers: Record<string, VerifiedSupabaseUser> = {
      [tokenA]: {
        id: userAId,
        email: `t4-a-${userAId.slice(0, 8)}@test.local`,
        fullName: 'Pengelola A',
        verificationMethod: 'getClaims',
      },
      [tokenB]: {
        id: userBId,
        email: `t4-b-${userBId.slice(0, 8)}@test.local`,
        fullName: 'Pengelola B',
        verificationMethod: 'getClaims',
      },
    };

    const supabaseTestStub = {
      getStatus: () => ({
        configured: true,
        hasServiceRole: false,
        storageBucket: 'plant-detections',
      }),
      isStorageConfigured: () => false,
      verifyAccessToken: async (token: string) => testSupabaseUsers[token] ?? null,
      uploadPrivateObject: async () => {
        throw new Error('Supabase Storage test stub.');
      },
      deletePrivateObject: async () => undefined,
      createSignedUrl: async () => null,
    };

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(SupabaseService)
      .useValue(supabaseTestStub)
      .compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );

    await clearFirestore();
    await app.init();

    work = app.get(WorkRepository);
    activity = app.get(ActivityRepository);
    toolRegistry = app.get(ToolRegistryService);

    // Seed orchard, block, and inventory for User A
    const orchard = await request(app.getHttpServer())
      .post('/api/v1/orchards')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        name: 'Kebun Jeruk Tahap 4',
        location: 'Batu',
        primaryCrop: 'CITRUS',
      })
      .expect(201);

    const block = await request(app.getHttpServer())
      .post('/api/v1/blocks')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        orchardId: orchard.body.id,
        name: 'Blok A1',
        areaHa: 1.5,
        cropType: 'CITRUS',
      })
      .expect(201);
    blockAId = block.body.id;

    const item = await request(app.getHttpServer())
      .post('/api/v1/inventory')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        productName: 'NPK 16-16-16',
        category: 'FERTILIZER',
        initialStock: 100,
        unit: 'kg',
        minimumStock: 10,
      })
      .expect(201);
    itemAId = item.body.id;
  });

  afterAll(async () => {
    await app?.close();
  });

  const stockOfA = async (): Promise<number> => {
    const res = await request(app.getHttpServer())
      .get(`/api/v1/inventory/${itemAId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    return res.body.currentStock;
  };

  it('requires authentication and enforces owner isolation for approvals and realizations', async () => {
    const draft = await work.saveDraft(
      userAId,
      {
        blockId: blockAId,
        inventoryItemId: itemAId,
        title: 'Draft Uji Isolasi',
        workType: WorkType.FERTILIZATION,
        scheduledAt: new Date('2026-12-27T08:00:00.000Z'),
        plannedQuantity: 10,
        plannedUnit: 'kg',
        generatedByAi: true,
      },
      'AI_AGENT',
    );

    // Unauthenticated rejected
    await request(app.getHttpServer())
      .post('/api/v1/approvals')
      .send({ workScheduleId: draft.id, decision: ApprovalDecision.APPROVED })
      .expect(401);

    await request(app.getHttpServer())
      .post('/api/v1/realizations')
      .send({
        workScheduleId: draft.id,
        idempotencyKey: 'unauth-key',
        actualDate: '2026-12-27T09:00:00.000Z',
        actualQuantityUsed: 5,
      })
      .expect(401);

    // User B cannot inspect, approve, reject, or realize User A's schedule
    await request(app.getHttpServer())
      .get(`/api/v1/work-schedules/${draft.id}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/v1/approvals')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ workScheduleId: draft.id, decision: ApprovalDecision.APPROVED })
      .expect(403);

    await request(app.getHttpServer())
      .get(`/api/v1/approvals/schedule/${draft.id}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/v1/realizations')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({
        workScheduleId: draft.id,
        idempotencyKey: `key-b-${randomUUID()}`,
        actualDate: '2026-12-27T09:00:00.000Z',
        actualQuantityUsed: 5,
      })
      .expect(403);

    await request(app.getHttpServer())
      .get(`/api/v1/realizations/schedule/${draft.id}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(403);
  });

  it('handles rejection without touching stock and blocks realization on REJECTED/DRAFT schedules', async () => {
    const stockBefore = await stockOfA();
    const draft = await work.saveDraft(userAId, {
      blockId: blockAId,
      inventoryItemId: itemAId,
      title: 'Draft Akan Ditolak',
      workType: WorkType.FERTILIZATION,
      scheduledAt: new Date('2026-12-27T08:00:00.000Z'),
      plannedQuantity: 10,
      plannedUnit: 'kg',
      generatedByAi: true,
    });

    // Cannot realize DRAFT directly
    await request(app.getHttpServer())
      .post('/api/v1/realizations')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        workScheduleId: draft.id,
        idempotencyKey: `draft-real-${randomUUID()}`,
        actualDate: '2026-12-27T09:00:00.000Z',
        actualQuantityUsed: 10,
        quantityUnit: 'kg',
      })
      .expect(409);

    // Reject via HTTP
    const rejected = await request(app.getHttpServer())
      .post('/api/v1/approvals')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        workScheduleId: draft.id,
        decision: ApprovalDecision.REJECTED,
        decisionNotes: 'Hujan lebat diperkirakan terjadi.',
      })
      .expect(201);

    expect(rejected.body.workSchedule.status).toBe(WorkScheduleStatus.REJECTED);
    expect(rejected.body.approval.decision).toBe(ApprovalDecision.REJECTED);
    expect(await stockOfA()).toBe(stockBefore);

    // Cannot realize REJECTED schedule
    await request(app.getHttpServer())
      .post('/api/v1/realizations')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        workScheduleId: draft.id,
        idempotencyKey: `rej-real-${randomUUID()}`,
        actualDate: '2026-12-27T09:00:00.000Z',
        actualQuantityUsed: 10,
        quantityUnit: 'kg',
      })
      .expect(409);

    expect(await stockOfA()).toBe(stockBefore);
  });

  it('runs full DRAFT -> MODIFIED -> APPROVED -> REALIZATION flow with idempotency, negative-stock guard, audit logs, and AI get_approval_status', async () => {
    const stockBefore = await stockOfA();
    const draft = await work.saveDraft(
      userAId,
      {
        blockId: blockAId,
        inventoryItemId: itemAId,
        title: 'Pemupukan Utama E2E Tahap 4',
        workType: WorkType.FERTILIZATION,
        scheduledAt: new Date('2026-12-28T08:00:00.000Z'),
        plannedQuantity: 20,
        plannedUnit: 'kg',
        generatedByAi: true,
      },
      'AI_AGENT',
    );

    // 1. Modify -> PENDING_APPROVAL (stock untouched)
    const mod = await request(app.getHttpServer())
      .post('/api/v1/approvals')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        workScheduleId: draft.id,
        decision: ApprovalDecision.MODIFIED,
        decisionNotes: 'Sesuaikan dosis jadi 15 kg setelah cek lapangan.',
      })
      .expect(201);
    expect(mod.body.workSchedule.status).toBe(WorkScheduleStatus.PENDING_APPROVAL);
    expect(await stockOfA()).toBe(stockBefore);

    // Contradictory decision rejected
    await request(app.getHttpServer())
      .post('/api/v1/approvals')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        workScheduleId: draft.id,
        decision: ApprovalDecision.APPROVED,
        nextStatus: WorkScheduleStatus.REJECTED,
      })
      .expect(400);

    // 2. Approve -> APPROVED (stock STILL untouched!)
    const approved = await request(app.getHttpServer())
      .post('/api/v1/approvals')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        workScheduleId: draft.id,
        decision: ApprovalDecision.APPROVED,
        decisionNotes: 'Disetujui oleh pengelola kebun.',
      })
      .expect(201);
    expect(approved.body.workSchedule.status).toBe(WorkScheduleStatus.APPROVED);
    expect(await stockOfA()).toBe(stockBefore);

    // Approval history & HTTP status endpoint
    const history = await request(app.getHttpServer())
      .get(`/api/v1/approvals/schedule/${draft.id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(history.body).toHaveLength(2);

    const statusHttp = await request(app.getHttpServer())
      .get(`/api/v1/approvals/status?workScheduleId=${draft.id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(statusHttp.body.items[0].scheduleStatus).toBe('APPROVED');
    expect(statusHttp.body.items[0].latestDecision).toBe('APPROVED');

    // AI tool get_approval_status is now INTEGRATED and read-only
    const aiStatus = await toolRegistry.executeTool(userAId, 'get_approval_status', {
      workScheduleId: draft.id,
    });
    expect(aiStatus.ok).toBe(true);
    expect(aiStatus.integrationStatus).toBe('INTEGRATED');
    expect((aiStatus.data as { items: Array<{ scheduleStatus: string }> }).items[0].scheduleStatus).toBe('APPROVED');

    // 3. Reject cross-owner photo path and excessive quantity (negative stock protection)
    await request(app.getHttpServer())
      .post('/api/v1/realizations')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        workScheduleId: draft.id,
        idempotencyKey: `bad-photo-${randomUUID()}`,
        actualDate: '2026-12-28T09:00:00.000Z',
        actualQuantityUsed: 15,
        quantityUnit: 'kg',
        photoStoragePath: `${userBId}/other/photo.jpg`,
      })
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/v1/realizations')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        workScheduleId: draft.id,
        idempotencyKey: `over-stock-${randomUUID()}`,
        actualDate: '2026-12-28T09:00:00.000Z',
        actualQuantityUsed: stockBefore + 50,
        quantityUnit: 'kg',
      })
      .expect(400);
    expect(await stockOfA()).toBe(stockBefore);

    // 4. Confirm realization with idempotency key (stock deducted ONCE!)
    const idempKey = `realize-ok-${randomUUID()}`;
    const first = await request(app.getHttpServer())
      .post('/api/v1/realizations')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        workScheduleId: draft.id,
        idempotencyKey: idempKey,
        actualDate: '2026-12-28T09:30:00.000Z',
        actualQuantityUsed: 15,
        quantityUnit: 'kg',
        observations: 'Pemupukan selesai merata.',
      })
      .expect(201);

    expect(first.body.replayed).toBe(false);
    expect(first.body.workSchedule.status).toBe(WorkScheduleStatus.COMPLETED);
    expect(first.body.stockMovement.movementType).toBe('OUT_REALIZATION');
    expect(first.body.stockMovement.quantityChange).toBe(-15);
    expect(await stockOfA()).toBe(stockBefore - 15);

    // Retry with same idempotencyKey -> replayed, stock unchanged
    const replay = await request(app.getHttpServer())
      .post('/api/v1/realizations')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        workScheduleId: draft.id,
        idempotencyKey: idempKey,
        actualDate: '2026-12-28T09:30:00.000Z',
        actualQuantityUsed: 15,
        quantityUnit: 'kg',
      })
      .expect(201);

    expect(replay.body.replayed).toBe(true);
    expect(replay.body.realization.id).toBe(first.body.realization.id);
    expect(await stockOfA()).toBe(stockBefore - 15);

    // Subsequent approval on COMPLETED schedule rejected
    await request(app.getHttpServer())
      .post('/api/v1/approvals')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        workScheduleId: draft.id,
        decision: ApprovalDecision.REJECTED,
      })
      .expect(409);

    // Read realization detail endpoint
    const realDetail = await request(app.getHttpServer())
      .get(`/api/v1/realizations/schedule/${draft.id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(realDetail.body.id).toBe(first.body.realization.id);

    // Audit trail contains CREATE_DRAFT_WORK_PLAN, RECORD_APPROVAL (x2), and CONFIRM_REALIZATION
    const logs = await activity.listAuditLogsForEntity(userAId, 'WorkSchedule', draft.id);
    const actions = logs.map((l) => l.action);
    expect(actions).toContain('CREATE_DRAFT_WORK_PLAN');
    expect(actions.filter((a) => a === 'RECORD_APPROVAL')).toHaveLength(2);
    expect(actions.filter((a) => a === 'CONFIRM_REALIZATION')).toHaveLength(1);
  });
});

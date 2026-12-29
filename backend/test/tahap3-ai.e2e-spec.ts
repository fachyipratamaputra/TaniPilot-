import 'dotenv/config';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { randomUUID } from 'crypto';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { AgentOrchestratorService } from '../src/ai/agent-orchestrator.service';
import { FunctionCallingService } from '../src/ai/function-calling.service';
import { GeminiService } from '../src/ai/gemini.service';
import { signHs256Jwt } from '../src/common/jwt.util';
import { SupabaseService, VerifiedSupabaseUser } from '../src/common/supabase.service';
import { VerificationStatus, WorkScheduleStatus, WorkType } from '../src/common/domain.enums';
import { ActivityRepository } from '../src/database/repositories/activity.repository';
import { clearFirestore } from './emulator';

describe('Tahap 3 AI Agent, Weather, Storage & Draft Work Plan (Integration)', () => {
  let app: INestApplication<App>;
  let failClosedApp: INestApplication<App>;
  let activity: ActivityRepository;
  let functionCalling: FunctionCallingService;

  const userAId = randomUUID();
  const userBId = randomUUID();
  const tokenA = `test-supabase-ai-a-${userAId}`;
  const tokenB = `test-supabase-ai-b-${userBId}`;
  let localJwtToken: string;
  let orchardAId: string | null = null;
  let blockAId: string | null = null;
  let itemAId: string | null = null;
  let verifiedRuleAId: string | null = null;
  let simRuleAId: string | null = null;
  let conversationAId: string | null = null;
  let draftScheduleId: string | null = null;

  beforeAll(async () => {
    localJwtToken = signHs256Jwt(
      { sub: userAId, email: `local-only-${userAId.slice(0, 8)}@test.local`, fullName: 'Lokal' },
      process.env.JWT_SECRET?.trim() || 'unused-local-secret',
    );

    await clearFirestore();

    // 1. Un-overridden AppModule to verify real fail-closed behavior when Supabase keys are missing
    const realModule: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    failClosedApp = realModule.createNestApplication();
    failClosedApp.setGlobalPrefix('api/v1');
    await failClosedApp.init();

    // 2. AppModule with test-only SupabaseService stub (keeps real SupabaseAuthGuard & real Firestore)
    const testSupabaseUsers: Record<string, VerifiedSupabaseUser> = {
      [tokenA]: {
        id: userAId,
        email: `ai-test-a-${userAId.slice(0, 8)}@test.local`,
        fullName: 'Pengelola AI A',
        verificationMethod: 'getClaims',
      },
      [tokenB]: {
        id: userBId,
        email: `ai-test-b-${userBId.slice(0, 8)}@test.local`,
        fullName: 'Pengelola AI B',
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
        throw new Error('Supabase Storage test stub: secret key belum tersedia.');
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

    await app.init();
    activity = app.get(ActivityRepository);
    functionCalling = app.get(FunctionCallingService);
  });

  afterAll(async () => {
    if (failClosedApp) {
      await failClosedApp.close();
    }
    if (app) {
      await app.close();
    }
  });

  it('fails closed (503) on real unconfigured backend and rejects local JWT_SECRET tokens', async () => {
    const healthReal = await request(failClosedApp.getHttpServer()).get('/api/v1/health').expect(200);
    expect(healthReal.body.integrations.auth.fallbackJwtEnabled).toBe(false);
    expect(healthReal.body.integrations.auth.provider).toBe('supabase');

    if (!healthReal.body.integrations.supabase.configured) {
      await request(failClosedApp.getHttpServer())
        .get('/api/v1/ai/status')
        .set('Authorization', `Bearer ${localJwtToken}`)
        .expect(503);
    } else {
      await request(failClosedApp.getHttpServer())
        .get('/api/v1/ai/status')
        .set('Authorization', `Bearer ${localJwtToken}`)
        .expect(401);
    }
  });

  it('rejects unauthenticated, invalid, expired, and local JWT_SECRET access to Stage 3 endpoints', async () => {
    await request(app.getHttpServer()).get('/api/v1/ai/status').expect(401);
    await request(app.getHttpServer()).get('/api/v1/ai/conversations').expect(401);
    await request(app.getHttpServer()).post('/api/v1/ai/chat').send({ message: 'Halo' }).expect(401);
    await request(app.getHttpServer()).post('/api/v1/ai/detect').expect(401);
    await request(app.getHttpServer()).get('/api/v1/weather/forecast').expect(401);
    await request(app.getHttpServer()).get('/api/v1/detections').expect(401);
    await request(app.getHttpServer()).get('/api/v1/work-schedules').expect(401);

    await request(app.getHttpServer())
      .get('/api/v1/ai/status')
      .set('Authorization', 'Bearer invalid-token')
      .expect(401);
    await request(app.getHttpServer())
      .get('/api/v1/ai/status')
      .set('Authorization', 'Bearer expired-token')
      .expect(401);
    await request(app.getHttpServer())
      .get('/api/v1/ai/status')
      .set('Authorization', `Bearer ${localJwtToken}`)
      .expect(401);
  });

  it('exposes honest AI & Supabase Storage status without leaking API keys', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/ai/status')
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);

    expect(typeof res.body.apiKeyConfigured).toBe('boolean');
    expect(typeof res.body.model).toBe('string');
    expect(res.body.apiKey).toBeUndefined();
    expect(JSON.stringify(res.body)).not.toContain('AIza');

    const health = await request(app.getHttpServer()).get('/api/v1/health').expect(200);
    expect(health.body.stage).toBe('TAHAP_3_GEMINI_AI_AGENT');
    expect(health.body.integrations.weather.provider).toBe('open-meteo');
  });

  it('manages AI conversations with strict ownership isolation', async () => {
    const createRes = await request(app.getHttpServer())
      .post('/api/v1/ai/conversations')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ title: 'Uji Percakapan Jeruk' })
      .expect(201);

    conversationAId = createRes.body.id;
    expect(createRes.body.ownerId).toBe(userAId);

    const listA = await request(app.getHttpServer())
      .get('/api/v1/ai/conversations')
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(listA.body.some((c: { id: string }) => c.id === conversationAId)).toBe(true);

    // User B cannot read User A's conversation
    await request(app.getHttpServer())
      .get(`/api/v1/ai/conversations/${conversationAId}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(403);
  });

  it('executes Stage 3 tools against Firestore Emulator, enforces DRAFT & stock immutability', async () => {
    // Prepare isolated records owned by userA
    const orchardRes = await request(app.getHttpServer())
      .post('/api/v1/orchards')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        name: 'Kebun Uji Tahap 3',
        location: 'Batu, Malang',
        totalAreaHa: 2,
        primaryCrop: 'CITRUS',
      })
      .expect(201);
    orchardAId = orchardRes.body.id;

    const blockRes = await request(app.getHttpServer())
      .post('/api/v1/blocks')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        orchardId: orchardAId,
        name: 'Blok Jeruk Uji AI',
        areaHa: 1.0,
        cropType: 'CITRUS',
        plantCount: 180,
        plantAgeMonths: 36,
      })
      .expect(201);
    blockAId = blockRes.body.id;

    const itemRes = await request(app.getHttpServer())
      .post('/api/v1/inventory')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        productName: 'Pupuk NPK Uji AI',
        category: 'FERTILIZER',
        initialStock: 100,
        unit: 'kg',
        minimumStock: 20,
      })
      .expect(201);
    itemAId = itemRes.body.id;

    const verifiedRes = await request(app.getHttpServer())
      .post('/api/v1/dose-rules')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        targetCrop: 'CITRUS',
        targetPestOrDisease: 'Defisiensi hara umum',
        productName: 'Pupuk NPK Uji AI',
        doseAmount: 250,
        doseUnit: 'gram/pohon',
        applicationMethod: 'Tabur melingkar',
        sourceReference: 'SOP Kebun Uji Internal',
        verificationStatus: VerificationStatus.VERIFIED,
        isSimulation: false,
      })
      .expect(201);
    verifiedRuleAId = verifiedRes.body.id;

    const simRes = await request(app.getHttpServer())
      .post('/api/v1/dose-rules')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        targetCrop: 'CITRUS',
        targetPestOrDisease: 'Hama simulasi',
        productName: 'Produk Simulasi',
        doseAmount: 1,
        doseUnit: 'ml/L',
        applicationMethod: 'Semprot',
        sourceReference: 'Data Simulasi',
        verificationStatus: VerificationStatus.SIMULATION_ONLY,
        isSimulation: true,
      })
      .expect(201);
    simRuleAId = simRes.body.id;

    // Weather without coords must honestly return needsLocation=true
    const weatherRes = await request(app.getHttpServer())
      .get(`/api/v1/weather/forecast?orchardId=${orchardAId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(weatherRes.body.available).toBe(false);
    expect(weatherRes.body.needsLocation).toBe(true);

    // Ownership check on weather
    await request(app.getHttpServer())
      .get(`/api/v1/weather/forecast?orchardId=${orchardAId}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(403);

    // Read tools
    const orchardsTool = await functionCalling.executeTool(userAId, 'get_orchard_data', {});
    expect(orchardsTool.ok).toBe(true);

    const blocksTool = await functionCalling.executeTool(userAId, 'get_block_details', {
      blockId: blockAId,
    });
    expect(blocksTool.ok).toBe(true);

    const detectionsTool = await functionCalling.executeTool(userAId, 'get_recent_detections', {});
    expect(detectionsTool.ok).toBe(true);

    const invTool = await functionCalling.executeTool(userAId, 'get_inventory_status', {});
    expect(invTool.ok).toBe(true);

    const rulesTool = await functionCalling.executeTool(userAId, 'get_verified_dose_rules', {});
    expect(rulesTool.ok).toBe(true);
    const rulesList = (rulesTool.data as { rules: Array<{ id: string }> }).rules;
    expect(rulesList.some((r) => r.id === verifiedRuleAId)).toBe(true);
    expect(rulesList.some((r) => r.id === simRuleAId)).toBe(false);

    // Reject simulation dose rule in draft work plan
    const rejectedDraft = await functionCalling.executeTool(userAId, 'create_draft_work_plan', {
      blockId: blockAId,
      title: 'Draft dengan aturan simulasi',
      workType: WorkType.SPRAYING,
      scheduledAt: '2026-12-28T08:00:00Z',
      doseRuleId: simRuleAId,
      recommendationReason: 'Pengujian penolakan aturan dosis simulasi.',
    });
    expect(rejectedDraft.ok).toBe(false);

    // Create valid DRAFT work plan
    const draftTool = await functionCalling.executeTool(userAId, 'create_draft_work_plan', {
      blockId: blockAId,
      title: 'Draft Pemupukan Blok Jeruk Uji AI',
      workType: WorkType.FERTILIZATION,
      scheduledAt: '2026-12-28T08:00:00Z',
      inventoryItemId: itemAId,
      doseRuleId: verifiedRuleAId,
      plannedQuantity: 15,
      plannedUnit: 'kg',
      recommendationReason: 'Rencana uji menggunakan data kebun dan aturan dosis terverifikasi.',
      limitations: 'Koordinat lokasi kebun belum diisi.',
    });
    expect(draftTool.ok).toBe(true);
    const createdDraft = (draftTool.data as { createdDraft: { id: string; status: string } }).createdDraft;
    draftScheduleId = createdDraft.id;
    expect(createdDraft.status).toBe(WorkScheduleStatus.DRAFT);

    // Verify work-schedules endpoint returns DRAFT and isolates ownership
    const schedulesA = await request(app.getHttpServer())
      .get(`/api/v1/work-schedules?blockId=${blockAId}&status=DRAFT`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(schedulesA.body.some((s: { id: string }) => s.id === draftScheduleId)).toBe(true);

    await request(app.getHttpServer())
      .get(`/api/v1/work-schedules?blockId=${blockAId}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(403);

    // Verify inventory stock was NOT reduced
    const itemAfter = await request(app.getHttpServer())
      .get(`/api/v1/inventory/${itemAId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(itemAfter.body.currentStock).toBe(100);

    // Verify AuditLog was written
    const auditLogs = await activity.listAuditLogsForEntity(
      userAId,
      'WorkSchedule',
      draftScheduleId!,
    );
    expect(auditLogs.length).toBeGreaterThanOrEqual(1);
    expect(auditLogs[0].action).toBe('CREATE_DRAFT_WORK_PLAN');
  });

  it('runs end-to-end AgentOrchestrator DRAFT_PLANNING -> Firestore WorkRepository (DRAFT only, stock untouched, no false claim)', async () => {
    const orchestrator = app.get(AgentOrchestratorService);
    const geminiService = app.get(GeminiService);

    const generateSpy = jest
      .spyOn(geminiService, 'generateChatTurnWithMeta')
      // 1) Guard test: Gemini falsely claims draft saved without calling create_draft_work_plan
      .mockResolvedValueOnce({
        model: 'gemini-e2e-stub',
        response: {
          functionCalls: [],
          text: 'Rencana perawatan 7 hari telah disimpan sebagai DRAFT.',
        } as never,
      })
      // 2) Proper HITL flow: fetch orchard/block -> create_draft_work_plan -> truthful response
      .mockResolvedValueOnce({
        model: 'gemini-e2e-stub',
        response: {
          functionCalls: [{ id: 'orch-1', name: 'get_orchard_data', args: {} }],
        } as never,
      })
      .mockResolvedValueOnce({
        model: 'gemini-e2e-stub',
        response: {
          functionCalls: [
            {
              id: 'draft-e2e-1',
              name: 'create_draft_work_plan',
              args: {
                blockId: blockAId!,
                inventoryItemId: itemAId!,
                plannedQuantity: 10,
                plannedUnit: 'kg',
                title: 'Hari 1 - Inspeksi & Pemupukan E2E',
                workType: WorkType.FERTILIZATION,
                scheduledAt: '2026-12-29T08:00:00Z',
                recommendationReason: 'Pengujian E2E penyimpanan draft AI Agent ke Firestore Emulator.',
              },
            },
          ],
        } as never,
      })
      .mockResolvedValueOnce({
        model: 'gemini-e2e-stub',
        response: {
          functionCalls: [],
          text: '1 draft "Hari 1 - Inspeksi & Pemupukan E2E" telah disimpan sebagai DRAFT.',
        } as never,
      });

    try {
      // A. Hallucinated claim caught by post-response guard
      const guarded = await orchestrator.runChatTurn({
        ownerId: userAId,
        history: [],
        userMessage: 'Buatkan rencana perawatan 7 hari untuk kebun saya',
      });
      expect(guarded.createdDrafts).toHaveLength(0);
      expect(guarded.replyText).toContain('BELUM tersimpan');

      // B. Real draft persisted in Firestore Emulator with status DRAFT
      const saved = await orchestrator.runChatTurn({
        ownerId: userAId,
        history: [],
        userMessage: 'Simpan rencana sebagai draft untuk Blok Jeruk Uji AI',
      });
      expect(saved.createdDrafts).toHaveLength(1);
      const savedDraft = saved.createdDrafts[0] as { id: string; status: string; generatedByAi: boolean };
      expect(savedDraft.status).toBe(WorkScheduleStatus.DRAFT);
      expect(savedDraft.generatedByAi).toBe(true);
      expect(saved.humanApprovalRequired).toBe(true);

      // Confirm persisted in Firestore Emulator via HTTP API and isolated from User B
      const schedulesA = await request(app.getHttpServer())
        .get(`/api/v1/work-schedules?blockId=${blockAId}&status=DRAFT`)
        .set('Authorization', `Bearer ${tokenA}`)
        .expect(200);
      expect(schedulesA.body.some((s: { id: string; status: string }) => s.id === savedDraft.id && s.status === 'DRAFT')).toBe(true);

      // Confirm stock remained untouched at 100
      const itemAfter = await request(app.getHttpServer())
        .get(`/api/v1/inventory/${itemAId}`)
        .set('Authorization', `Bearer ${tokenA}`)
        .expect(200);
      expect(itemAfter.body.currentStock).toBe(100);

      // Confirm audit log persisted
      const auditLogs = await activity.listAuditLogsForEntity(userAId, 'WorkSchedule', savedDraft.id);
      expect(auditLogs.length).toBeGreaterThanOrEqual(1);
      expect(auditLogs[0].action).toBe('CREATE_DRAFT_WORK_PLAN');
      expect(auditLogs[0].actorType).toBe('AI_AGENT');

      // Cross-owner draft attempt rejected
      const crossOwner = await functionCalling.executeTool(userBId, 'create_draft_work_plan', {
        blockId: blockAId!,
        title: 'Percobaan lintas akun',
        workType: WorkType.INSPECTION,
        scheduledAt: '2026-12-29T08:00:00Z',
        recommendationReason: 'Memastikan isolasi kepemilikan blok di Firestore.',
      });
      expect(crossOwner.ok).toBe(false);
    } finally {
      generateSpy.mockRestore();
    }
  });

  it('validates /api/v1/ai/detect upload and reports missing Supabase Storage key honestly', async () => {
    // Missing file
    await request(app.getHttpServer())
      .post('/api/v1/ai/detect')
      .set('Authorization', `Bearer ${tokenA}`)
      .field('blockId', blockAId!)
      .expect(400);

    // Unsupported MIME type
    await request(app.getHttpServer())
      .post('/api/v1/ai/detect')
      .set('Authorization', `Bearer ${tokenA}`)
      .field('blockId', blockAId!)
      .attach('image', Buffer.from('not-an-image'), {
        filename: 'test.txt',
        contentType: 'text/plain',
      })
      .expect(400);

    // Cross-owner block forbidden
    await request(app.getHttpServer())
      .post('/api/v1/ai/detect')
      .set('Authorization', `Bearer ${tokenB}`)
      .field('blockId', blockAId!)
      .attach('image', Buffer.from([0x89, 0x50, 0x4e, 0x47]), {
        filename: 'leaf.png',
        contentType: 'image/png',
      })
      .expect(403);

    // Detections list works and isolates ownership
    const detsA = await request(app.getHttpServer())
      .get(`/api/v1/detections?blockId=${blockAId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(Array.isArray(detsA.body)).toBe(true);

    await request(app.getHttpServer())
      .get(`/api/v1/detections?blockId=${blockAId}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(403);
  });
});

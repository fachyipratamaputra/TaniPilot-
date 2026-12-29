import 'dotenv/config';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { randomUUID } from 'crypto';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { GeminiChatService } from '../src/ai/gemini-chat.service';
import { GeminiService } from '../src/ai/gemini.service';
import {
  AGRICULTURAL_KNOWLEDGE_PORT,
  type AgriculturalKnowledgePort,
} from '../src/ai/contracts/external-modules.contracts';
import { ToolRegistryService } from '../src/ai/tools/tool-registry.service';
import { ApprovalWorkflowRepository } from '../src/approvals/approval-workflow.repository';
import { ApprovalDecision, WorkScheduleStatus, WorkType } from '../src/common/domain.enums';
import { SupabaseService, VerifiedSupabaseUser } from '../src/common/supabase.service';
import { ActivityRepository } from '../src/database/repositories/activity.repository';
import { WorkRepository } from '../src/database/repositories/work.repository';
import { clearFirestore } from './emulator';

describe('Tahap 6 Integration & 10-Step Demo Scenario (Firestore Emulator + Live Open-Meteo)', () => {
  let app: INestApplication<App>;
  let chatService: GeminiChatService;
  let geminiService: GeminiService;
  let toolRegistry: ToolRegistryService;
  let knowledgePort: AgriculturalKnowledgePort;
  let activity: ActivityRepository;

  const userAId = randomUUID();
  const userBId = randomUUID();
  const tokenA = `test-supabase-tahap6-a-${userAId}`;
  const tokenB = `test-supabase-tahap6-b-${userBId}`;

  let orchardAId: string;
  let blockAId: string;
  let itemAId: string;
  let orchardNoCoordId: string;

  beforeAll(async () => {
    const testSupabaseUsers: Record<string, VerifiedSupabaseUser> = {
      [tokenA]: {
        id: userAId,
        email: `t6-a-${userAId.slice(0, 8)}@test.local`,
        fullName: 'Pengelola Kebun Jeruk',
        verificationMethod: 'getClaims',
      },
      [tokenB]: {
        id: userBId,
        email: `t6-b-${userBId.slice(0, 8)}@test.local`,
        fullName: 'Pengelola Lain',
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

    chatService = app.get(GeminiChatService);
    geminiService = app.get(GeminiService);
    toolRegistry = app.get(ToolRegistryService);
    knowledgePort = app.get(AGRICULTURAL_KNOWLEDGE_PORT);
    activity = app.get(ActivityRepository);

    // Seed synthetic data for User A in Firestore Emulator (Batu, Malang coords)
    const orchard = await request(app.getHttpServer())
      .post('/api/v1/orchards')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        name: 'Kebun Jeruk Srikandi (Uji Tahap 6)',
        location: 'Batu, Malang',
        latitude: -7.8671,
        longitude: 112.5239,
        totalAreaHa: 2.5,
        primaryCrop: 'CITRUS',
      })
      .expect(201);
    orchardAId = orchard.body.id;

    const orchardNoCoord = await request(app.getHttpServer())
      .post('/api/v1/orchards')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        name: 'Kebun Tanpa Koordinat',
        location: 'Lokasi Belum Diisi',
        totalAreaHa: 1.0,
        primaryCrop: 'CITRUS',
      })
      .expect(201);
    orchardNoCoordId = orchardNoCoord.body.id;

    const block = await request(app.getHttpServer())
      .post('/api/v1/blocks')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        orchardId: orchardAId,
        name: 'Blok Jeruk Keprok A1',
        areaHa: 1.2,
        cropType: 'CITRUS',
        plantCount: 240,
        plantAgeMonths: 36,
      })
      .expect(201);
    blockAId = block.body.id;

    const item = await request(app.getHttpServer())
      .post('/api/v1/inventory')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        productName: 'Pupuk NPK 16-16-16',
        category: 'FERTILIZER',
        initialStock: 80,
        unit: 'kg',
        minimumStock: 15,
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

  it('A. Firestore integration: reads orchard, block, inventory, and isolates ownership', async () => {
    const orchardsRes = await toolRegistry.executeTool(userAId, 'get_orchard_data', {
      orchardId: orchardAId,
    });
    expect(orchardsRes.ok).toBe(true);
    const orchard = (orchardsRes.data as { orchard: { id: string; latitude: number; longitude: number } }).orchard;
    expect(orchard.id).toBe(orchardAId);
    expect(orchard.latitude).toBeCloseTo(-7.8671, 4);
    expect(orchard.longitude).toBeCloseTo(112.5239, 4);

    const blockRes = await toolRegistry.executeTool(userAId, 'get_block_data', {
      blockId: blockAId,
    });
    expect(blockRes.ok).toBe(true);
    expect((blockRes.data as { block: { name: string } }).block.name).toBe('Blok Jeruk Keprok A1');

    const invRes = await toolRegistry.executeTool(userAId, 'get_inventory_data', {});
    expect(invRes.ok).toBe(true);
    const items = (invRes.data as { items: Array<{ id: string; currentStock: number }> }).items;
    expect(items.some((i) => i.id === itemAId && i.currentStock === 80)).toBe(true);

    // Cross-owner isolation
    const denied = await toolRegistry.executeTool(userBId, 'get_orchard_data', {
      orchardId: orchardAId,
    });
    expect(denied.ok).toBe(false);
  });

  it('B. Weather integration: uses Firestore coordinates to call live Open-Meteo and rejects missing coords honestly', async () => {
    const noCoordsRes = await toolRegistry.executeTool(userAId, 'get_weather_data', {
      orchardId: orchardNoCoordId,
    });
    expect(noCoordsRes.ok).toBe(true);
    const noCoordsData = noCoordsRes.data as { available: boolean; needsLocation: boolean; coordinates: unknown };
    expect(noCoordsData.available).toBe(false);
    expect(noCoordsData.needsLocation).toBe(true);
    expect(noCoordsData.coordinates).toBeNull();

    const weatherRes = await toolRegistry.executeTool(userAId, 'get_weather_data', {
      orchardId: orchardAId,
    });
    expect(weatherRes.ok).toBe(true);
    const w = weatherRes.data as {
      available: boolean;
      source: string;
      fetchedAt: string;
      timezone: string | null;
      locationSource: string;
      coordinates: { latitude: number; longitude: number };
      current: { time: string; temperatureC: number | null; precipitationMm: number | null } | null;
    };
    expect(w.available).toBe(true);
    expect(w.source).toBe('open-meteo');
    expect(w.locationSource).toBe('orchard_block');
    expect(w.coordinates.latitude).toBeCloseTo(-7.8671, 4);
    expect(w.coordinates.longitude).toBeCloseTo(112.5239, 4);
    expect(typeof w.fetchedAt).toBe('string');
    expect(w.fetchedAt.length).toBeGreaterThan(10);
    expect(w.timezone).toBeTruthy();
    expect(w.current).not.toBeNull();
    expect(typeof w.current?.time).toBe('string');
  });

  it('C. Knowledge Base integration: returns CITRUS irrigation/water references with provenance and does not leak to OIL_PALM', async () => {
    const citrusKb = await knowledgePort.retrieveKnowledge({
      ownerId: userAId,
      query: 'aturan irigasi penyiraman dan drainase kebun jeruk',
      cropType: 'CITRUS',
      topK: 5,
    });
    expect(citrusKb.count).toBeGreaterThan(0);
    expect(citrusKb.items.every((item) => Boolean(item.sourceName))).toBe(true);
    expect(
      citrusKb.items.every((item) => !item.sourceUrl || /^https?:\/\//i.test(item.sourceUrl)),
    ).toBe(true);
    expect(
      citrusKb.items.every((item) => !item.cropTypes || item.cropTypes.includes('CITRUS') || item.cropTypes.includes('OTHER')),
    ).toBe(true);

    // Unsupported crop must NOT receive CITRUS-specific water/irrigation entries
    const palmKb = await knowledgePort.retrieveKnowledge({
      ownerId: userAId,
      query: 'aturan irigasi penyiraman dan drainase kebun sawit',
      cropType: 'OIL_PALM',
      topK: 5,
    });
    expect(
      palmKb.items.some((item) => item.cropTypes?.length === 1 && item.cropTypes[0] === 'CITRUS'),
    ).toBe(false);
  });

  it('D & E. Full 10-step Demo Scenario + HITL + Sanitized Tool Evidence (LLM turn stubbed, real tools/Firestore/Open-Meteo/KB/Approvals)', async () => {
    const stockBefore = await stockOfA();
    const generateSpy = jest.spyOn(geminiService, 'generateChatTurnWithMeta');

    try {
      // --- Turn 1 (Steps 1–5): Recommendation & save initial DRAFT ---
      generateSpy
        .mockResolvedValueOnce({
          model: 'gemini-stub-turn-1',
          response: {
            functionCalls: [
              { id: 'c1', name: 'get_orchard_data', args: { orchardId: orchardAId } },
              { id: 'c2', name: 'get_block_data', args: { blockId: blockAId } },
              { id: 'c3', name: 'get_weather_data', args: { orchardId: orchardAId } },
              {
                id: 'c4',
                name: 'retrieve_agricultural_knowledge',
                args: { query: 'irigasi penyiraman drainase jeruk', cropType: 'CITRUS', topK: 3 },
              },
            ],
          } as never,
        })
        .mockResolvedValueOnce({
          model: 'gemini-stub-turn-1',
          response: {
            functionCalls: [
              {
                id: 'c5',
                name: 'create_draft_work_plan',
                args: {
                  blockId: blockAId,
                  title: 'Pemeriksaan & Penyiraman Awal Blok Jeruk Keprok A1',
                  workType: WorkType.OTHER_CARE,
                  scheduledAt: '2026-12-30T07:00:00Z',
                  recommendationReason:
                    'Berdasarkan data kebun Firestore, cuaca Open-Meteo, dan panduan irigasi jeruk. Kondisi tanah aktual belum diketahui.',
                  limitations: 'Prakiraan hujan bukan bukti kelembapan tanah aktual.',
                },
              },
            ],
          } as never,
        })
        .mockResolvedValueOnce({
          model: 'gemini-stub-turn-1',
          response: {
            functionCalls: [],
            text: 'Saya telah membaca data kebun, cuaca Open-Meteo, dan referensi irigasi jeruk. Draft awal telah disimpan (status DRAFT). Bagaimana kondisi tanah aktual di lapangan?',
          } as never,
        });

      const turn1 = await chatService.sendMessage(userAId, {
        message: 'Berikan rekomendasi irigasi untuk kebun jeruk saya Blok Jeruk Keprok A1 dan simpan draft.',
        contextRef: { orchardId: orchardAId, blockId: blockAId },
      });

      expect(turn1.createdDrafts).toHaveLength(1);
      const createdDraft = turn1.createdDrafts[0] as { id: string; status: string; title: string };
      expect(createdDraft.status).toBe(WorkScheduleStatus.DRAFT);
      expect(turn1.humanApprovalRequired).toBe(true);
      expect(await stockOfA()).toBe(stockBefore);

      // Verify sanitized public toolExecutions evidence (no raw data, no thought, includes summary & duration)
      const toolNamesTurn1 = turn1.toolExecutions.map((t) => t.toolName);
      expect(toolNamesTurn1).toEqual(
        expect.arrayContaining([
          'get_orchard_data',
          'get_block_data',
          'get_weather_data',
          'retrieve_agricultural_knowledge',
          'create_draft_work_plan',
        ]),
      );
      for (const exec of turn1.toolExecutions) {
        expect('data' in exec).toBe(false);
        expect(typeof exec.durationMs).toBe('number');
        expect(typeof exec.resultSummary).toBe('string');
        expect(exec.resultSummary.length).toBeGreaterThan(0);
      }
      const weatherEvidence = turn1.toolExecutions.find((t) => t.toolName === 'get_weather_data');
      expect(weatherEvidence?.resultSummary).toContain('open-meteo');

      // --- Turn 2 (Steps 6–7): Farmer corrects soil condition -> Agent revises SAME draft ---
      generateSpy
        .mockResolvedValueOnce({
          model: 'gemini-stub-turn-2',
          response: {
            functionCalls: [
              {
                id: 'c6',
                name: 'update_draft_work_plan',
                args: {
                  scheduleId: createdDraft.id,
                  title: 'Penyiraman Segera Blok Jeruk Keprok A1 (Tanah Kering)',
                  scheduledAt: '2026-12-29T16:00:00Z',
                  revisionReason: 'Koreksi petani: kondisi tanah kering dan belum disiram.',
                },
              },
            ],
          } as never,
        })
        .mockResolvedValueOnce({
          model: 'gemini-stub-turn-2',
          response: {
            functionCalls: [],
            text: `Draft yang sama (${createdDraft.id}) telah diperbarui menjadi penyiraman segera (status tetap DRAFT).`,
          } as never,
        });

      const turn2 = await chatService.sendMessage(userAId, {
        conversationId: turn1.conversationId,
        message: 'Koreksi: kondisi tanah kering dan belum disiram hari ini.',
        correction: { note: 'Kondisi tanah kering dan belum disiram.' },
      });

      expect(turn2.createdDrafts).toHaveLength(0);
      expect(turn2.updatedDrafts).toHaveLength(1);
      const updatedDraft = turn2.updatedDrafts![0] as { id: string; status: string; title: string };
      expect(updatedDraft.id).toBe(createdDraft.id);
      expect(updatedDraft.status).toBe(WorkScheduleStatus.DRAFT);
      expect(updatedDraft.title).toContain('Tanah Kering');

      // Confirm NO duplicate draft created in Firestore
      const draftsInDb = await request(app.getHttpServer())
        .get(`/api/v1/work-schedules?blockId=${blockAId}`)
        .set('Authorization', `Bearer ${tokenA}`)
        .expect(200);
      expect(draftsInDb.body).toHaveLength(1);
      expect(draftsInDb.body[0].id).toBe(createdDraft.id);

      // Confirm atomic EDIT_WORK_PLAN audit log records AI_AGENT & revisionReason without duplicate secondary log
      const logsAfterRevise = await activity.listAuditLogsForEntity(
        userAId,
        'WorkSchedule',
        createdDraft.id,
      );
      const editLogs = logsAfterRevise.filter((l) => l.action === 'EDIT_WORK_PLAN');
      expect(editLogs).toHaveLength(1);
      expect(editLogs[0].actorType).toBe('AI_AGENT');
      expect(editLogs[0].details).toMatchObject({
        previousStatus: WorkScheduleStatus.DRAFT,
        changedFields: expect.arrayContaining(['title', 'scheduledAt']),
        revisionReason: 'Koreksi petani: kondisi tanah kering dan belum disiram.',
      });
      expect(logsAfterRevise.some((l) => l.action === 'REVISE_DRAFT_WORK_PLAN')).toBe(false);

      // --- Turn 3 (Steps 8–9): Agent submits for approval -> PENDING_APPROVAL & cannot self-approve ---
      const blockedApprove = await toolRegistry.executeTool(userAId, 'approve_work_plan', {
        scheduleId: createdDraft.id,
      });
      expect(blockedApprove.ok).toBe(false);
      expect(blockedApprove.status).toBe('BLOCKED');

      generateSpy
        .mockResolvedValueOnce({
          model: 'gemini-stub-turn-3',
          response: {
            functionCalls: [
              {
                id: 'c7',
                name: 'submit_for_approval',
                args: { scheduleId: createdDraft.id },
              },
            ],
          } as never,
        })
        .mockResolvedValueOnce({
          model: 'gemini-stub-turn-3',
          response: {
            functionCalls: [],
            text: `Draft ${createdDraft.id} telah diajukan untuk persetujuan manusia (PENDING_APPROVAL).`,
          } as never,
        });

      const turn3 = await chatService.sendMessage(userAId, {
        conversationId: turn1.conversationId,
        message: 'Ajukan draft tersebut untuk persetujuan pengelola.',
      });

      expect(turn3.submittedDrafts).toHaveLength(1);
      const submitted = turn3.submittedDrafts![0] as { scheduleId: string; status: string };
      expect(submitted.scheduleId).toBe(createdDraft.id);
      expect(submitted.status).toBe(WorkScheduleStatus.PENDING_APPROVAL);

      // --- Step 10: Manual human approval via /api/v1/approvals (same endpoint used by /approvals UI) ---
      const approveRes = await request(app.getHttpServer())
        .post('/api/v1/approvals')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          workScheduleId: createdDraft.id,
          decision: ApprovalDecision.APPROVED,
          decisionNotes: 'Disetujui manual oleh pengelola melalui halaman /approvals.',
        })
        .expect(201);

      expect(approveRes.body.workSchedule.status).toBe(WorkScheduleStatus.APPROVED);
      // Stock MUST remain untouched before realization!
      expect(await stockOfA()).toBe(stockBefore);

      // Verify persisted conversation history only exposes sanitized toolExecutions
      const persistedConv = await chatService.getConversationOwned(userAId, turn1.conversationId);
      const serialized = JSON.stringify(persistedConv);
      expect(serialized).not.toContain('"raw"');
      for (const msg of persistedConv.messages) {
        const meta = msg.metadata as { toolExecutions?: Array<Record<string, unknown>> } | null;
        if (meta?.toolExecutions) {
          for (const exec of meta.toolExecutions) {
            expect('data' in exec).toBe(false);
            expect('thought' in exec).toBe(false);
          }
        }
      }
    } finally {
      generateSpy.mockRestore();
    }
  });

  it('F. Atomic editPlan in real Firestore Emulator: DRAFT/PENDING_APPROVAL, APPROVED block, concurrent races, AI_AGENT audit & stock unchanged', async () => {
    const workflow = app.get(ApprovalWorkflowRepository);
    const work = app.get(WorkRepository);
    const stockBefore = await stockOfA();

    const createDraftViaApi = async (title: string): Promise<string> => {
      const created = await work.saveDraft(
        userAId,
        {
          blockId: blockAId,
          title,
          workType: WorkType.OTHER_CARE,
          scheduledAt: new Date('2026-12-30T08:00:00.000Z'),
          inventoryItemId: itemAId,
          plannedQuantity: 5,
          plannedUnit: 'kg',
          recommendationReason: 'Uji transaksi atomik Firestore Emulator.',
        },
        'AI_AGENT',
      );
      return created.id;
    };

    // 1. Revisi DRAFT oleh AI_AGENT -> tetap DRAFT, revisionReason tersimpan, 1 EDIT_WORK_PLAN (AI_AGENT)
    const draftId1 = await createDraftViaApi('Rencana Awal Draft');
    const draftRevRes = await toolRegistry.executeTool(userAId, 'update_draft_work_plan', {
      scheduleId: draftId1,
      title: 'Rencana Revisi Draft',
      revisionReason: 'Penyesuaian observasi lapangan',
    });
    expect(draftRevRes.ok).toBe(true);
    expect((draftRevRes.data as { updatedDraft: { status: string } }).updatedDraft.status).toBe(
      WorkScheduleStatus.DRAFT,
    );
    const logsDraft1 = await activity.listAuditLogsForEntity(userAId, 'WorkSchedule', draftId1);
    const editLogs1 = logsDraft1.filter((l) => l.action === 'EDIT_WORK_PLAN');
    expect(editLogs1).toHaveLength(1);
    expect(editLogs1[0].actorType).toBe('AI_AGENT');
    expect(editLogs1[0].details).toMatchObject({
      previousStatus: 'DRAFT',
      revisionReason: 'Penyesuaian observasi lapangan',
    });
    expect(logsDraft1.some((l) => l.action === 'REVISE_DRAFT_WORK_PLAN')).toBe(false);

    // 2. Revisi PENDING_APPROVAL oleh AI_AGENT -> kembali ke DRAFT, previousStatus PENDING_APPROVAL
    await workflow.submitForApproval(userAId, draftId1, 'AI_AGENT');
    const pendingRevRes = await toolRegistry.executeTool(userAId, 'update_draft_work_plan', {
      scheduleId: draftId1,
      title: 'Rencana Revisi Dari Pending',
      revisionReason: 'Koreksi cuaca lapangan',
    });
    expect(pendingRevRes.ok).toBe(true);
    expect((pendingRevRes.data as { updatedDraft: { status: string } }).updatedDraft.status).toBe(
      WorkScheduleStatus.DRAFT,
    );
    const logsPending = await activity.listAuditLogsForEntity(userAId, 'WorkSchedule', draftId1);
    expect(
      logsPending.some(
        (l) =>
          l.action === 'EDIT_WORK_PLAN' &&
          l.actorType === 'AI_AGENT' &&
          (l.details as { previousStatus?: string })?.previousStatus === 'PENDING_APPROVAL' &&
          (l.details as { revisionReason?: string })?.revisionReason === 'Koreksi cuaca lapangan',
      ),
    ).toBe(true);

    // 3. Penolakan revisi APPROVED oleh AI_AGENT (baik lewat tool maupun langsung ke repository)
    await workflow.submitForApproval(userAId, draftId1, 'AI_AGENT');
    await workflow.decide(userAId, draftId1, 'APPROVED', 'Disetujui pengelola.');
    const countBeforeRejectedAi = (
      await activity.listAuditLogsForEntity(userAId, 'WorkSchedule', draftId1)
    ).length;
    const blockedApprovedTool = await toolRegistry.executeTool(userAId, 'update_draft_work_plan', {
      scheduleId: draftId1,
      title: 'Coba Ubah Approved Via Tool',
    });
    expect(blockedApprovedTool.ok).toBe(false);
    await expect(
      workflow.editPlan(
        userAId,
        draftId1,
        { title: 'Coba Ubah Approved Langsung' },
        {
          allowedStatuses: ['DRAFT', 'PENDING_APPROVAL', 'APPROVED'],
          actorType: 'AI_AGENT',
          revisionReason: 'Harus ditolak di dalam transaksi',
        },
      ),
    ).rejects.toThrow();
    expect(
      (await activity.listAuditLogsForEntity(userAId, 'WorkSchedule', draftId1)).length,
    ).toBe(countBeforeRejectedAi);

    // 4a. Dua revisi AI bersamaan lintas-instance pada PENDING_APPROVAL (real Firestore transactions)
    const draftId2 = await createDraftViaApi('Rencana Race AI vs AI');
    await workflow.submitForApproval(userAId, draftId2, 'AI_AGENT');
    const [aiA, aiB] = await Promise.all([
      workflow.editPlan(
        userAId,
        draftId2,
        { title: 'Revisi AI Paralel A' },
        { allowedStatuses: ['DRAFT', 'PENDING_APPROVAL'], actorType: 'AI_AGENT', revisionReason: 'AI A' },
      ),
      workflow.editPlan(
        userAId,
        draftId2,
        { title: 'Revisi AI Paralel B' },
        { allowedStatuses: ['DRAFT', 'PENDING_APPROVAL'], actorType: 'AI_AGENT', revisionReason: 'AI B' },
      ),
    ]);
    expect(aiA.status).toBe(WorkScheduleStatus.DRAFT);
    expect(aiB.status).toBe(WorkScheduleStatus.DRAFT);
    const logsRaceAi = (
      await activity.listAuditLogsForEntity(userAId, 'WorkSchedule', draftId2)
    ).filter((l) => l.action === 'EDIT_WORK_PLAN');
    expect(logsRaceAi).toHaveLength(2);
    expect(logsRaceAi.every((l) => l.actorType === 'AI_AGENT')).toBe(true);
    // Transaksi atomik menjamin tepat satu melihat PENDING_APPROVAL dan satu melihat DRAFT (tanpa stale status).
    const prevStatuses = logsRaceAi
      .map((l) => (l.details as { previousStatus?: string })?.previousStatus)
      .sort();
    expect(prevStatuses).toEqual(['DRAFT', 'PENDING_APPROVAL']);

    // 4b. Race AI editPlan vs Human decide('APPROVED') bersamaan di Firestore Emulator
    const draftId3 = await createDraftViaApi('Rencana Race AI vs Human');
    await workflow.submitForApproval(userAId, draftId3, 'AI_AGENT');
    const [aiOutcome, humanOutcome] = await Promise.allSettled([
      workflow.editPlan(
        userAId,
        draftId3,
        { title: 'Revisi AI Bersamaan Approval' },
        { allowedStatuses: ['DRAFT', 'PENDING_APPROVAL'], actorType: 'AI_AGENT', revisionReason: 'Race AI' },
      ),
      workflow.decide(userAId, draftId3, 'APPROVED', 'Approval paralel manusia'),
    ]);
    // Tepat satu harus menang; tidak pernah kedua-duanya menang sehingga DRAFT menimpa APPROVED.
    const fulfilledCount = [aiOutcome, humanOutcome].filter((r) => r.status === 'fulfilled').length;
    expect(fulfilledCount).toBe(1);
    const finalDoc = await request(app.getHttpServer())
      .get(`/api/v1/work-schedules/${draftId3}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    if (humanOutcome.status === 'fulfilled') {
      expect(finalDoc.body.status).toBe(WorkScheduleStatus.APPROVED);
      expect(finalDoc.body.title).toBe('Rencana Race AI vs Human');
    } else {
      expect(finalDoc.body.status).toBe(WorkScheduleStatus.DRAFT);
      expect(finalDoc.body.title).toBe('Revisi AI Bersamaan Approval');
    }

    // 8. AI self-approval tetap diblokir
    const selfApprove = await toolRegistry.executeTool(userAId, 'approve_work_plan', {
      scheduleId: draftId2,
    });
    expect(selfApprove.ok).toBe(false);
    expect(selfApprove.status).toBe('BLOCKED');

    // 9. Stok tidak berubah akibat seluruh revisi draft
    expect(await stockOfA()).toBe(stockBefore);
  });
});

import { ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  AgentOrchestratorService,
  extractClaimedDraftCount,
  hasAffirmativeDraftSaveClaim,
} from './agent-orchestrator.service';
import { AiConfigService } from './ai.config';
import { ConversationMemoryService } from './conversation-memory.service';
import { FunctionCallingService } from './function-calling.service';
import { GeminiService } from './gemini.service';
import { TaskPlannerService } from './task-planner.service';
import { ToolRegistryService } from './tools/tool-registry.service';
import { ActivityRepository } from '../database/repositories/activity.repository';
import { DoseRulesRepository } from '../database/repositories/dose-rules.repository';
import { FarmRepository } from '../database/repositories/farm.repository';
import { InventoryRepository } from '../database/repositories/inventory.repository';
import { WorkRepository } from '../database/repositories/work.repository';
import { WeatherService } from '../weather/weather.service';

const OWNER_A = '11111111-1111-4111-8111-111111111111';
const OWNER_B = '22222222-2222-4222-8222-222222222222';
const ORCHARD_A = '33333333-3333-4333-8333-333333333333';
const BLOCK_A = '44444444-4444-4444-8444-444444444444';
const ITEM_A = '55555555-5555-4555-8555-555555555555';

const makeAiConfig = () =>
  new AiConfigService({
    get: jest.fn((key: string) =>
      ({
        GEMINI_MODEL: 'gemini-3.5-flash-lite',
        AI_MAX_TOOL_ITERATIONS: '6',
        AI_RATE_LIMIT_PER_MINUTE: '30',
      })[key],
    ),
  } as unknown as ConfigService);

describe('DRAFT_PLANNING & HITL Safeguards', () => {
  describe('1. TaskPlannerService DRAFT_PLANNING intent detection', () => {
    const planner = new TaskPlannerService();

    it.each([
      'Buatkan rencana perawatan 7 hari untuk kebun jeruk saya',
      'Susun rencana perawatan minggu ini',
      'Buat jadwal pekerjaan kebun untuk pemupukan',
      'Simpan rencana sebagai draft untuk saya tinjau',
      'Buatkan program perawatan 7 hari untuk tanaman jeruk',
    ])('recognizes "%s" as DRAFT_PLANNING and fetches orchard/block FIRST', (prompt) => {
      const plan = planner.createPlan({ userMessage: prompt });

      expect(plan.intent).toBe('DRAFT_PLANNING');
      expect(plan.requiresHumanApprovalNotice).toBe(true);
      expect(plan.steps[0].id).toBe('step_orchard_block');
      expect(plan.steps[0].required).toBe(true);
      expect(plan.steps[0].suggestedTools).toEqual(['get_orchard_data', 'get_block_data']);
      // Without activeBlockId in context, create_draft_work_plan is NOT planned yet
      expect(plan.steps.flatMap((s) => s.suggestedTools)).not.toContain('create_draft_work_plan');
      expect(plan.clarificationCandidates.some((q) => q.toLowerCase().includes('blok'))).toBe(true);
    });

    it('recognizes approval status checks mentioning "draft" as APPROVAL_STATUS instead of DRAFT_PLANNING', () => {
      const plan1 = planner.createPlan({ userMessage: 'Cek status draft saya' });
      expect(plan1.intent).toBe('APPROVAL_STATUS');
      expect(plan1.steps.flatMap((s) => s.suggestedTools)).toContain('get_approval_status');
      expect(plan1.steps.flatMap((s) => s.suggestedTools)).not.toContain('create_draft_work_plan');

      const plan2 = planner.createPlan({ userMessage: 'Apakah draft sudah disetujui?' });
      expect(plan2.intent).toBe('APPROVAL_STATUS');
    });

    it('plans get_block_data first and create_draft_work_plan when activeBlockId IS present', () => {
      const plan = planner.createPlan({
        userMessage: 'Buatkan rencana perawatan 7 hari untuk tanaman jeruk',
        context: {
          activeOrchardId: ORCHARD_A,
          activeOrchardName: 'Kebun Utama',
          activeBlockId: BLOCK_A,
          activeBlockName: 'Blok A1',
          lastRecommendations: [],
          activeDrafts: [],
          pendingClarifications: [],
          userCorrections: [],
          updatedAt: new Date().toISOString(),
        },
      });

      expect(plan.intent).toBe('DRAFT_PLANNING');
      expect(plan.steps[0].id).toBe('step_orchard_block');
      expect(plan.steps[0].suggestedTools).toEqual(['get_block_data']);
      expect(plan.steps.flatMap((s) => s.suggestedTools)).toContain('create_draft_work_plan');
    });
  });

  describe('2. False save claim detection helpers', () => {
    it('flags affirmative save claims and ignores honest negations', () => {
      expect(
        hasAffirmativeDraftSaveClaim('Rencana perawatan 7 hari telah disimpan sebagai DRAFT.'),
      ).toBe(true);
      expect(
        hasAffirmativeDraftSaveClaim('Saya sudah menyimpan draft pemupukan untuk Blok A.'),
      ).toBe(true);
      expect(
        hasAffirmativeDraftSaveClaim('Ketujuh jadwal berhasil disimpan sebagai DRAFT.'),
      ).toBe(true);

      expect(
        hasAffirmativeDraftSaveClaim(
          'Rencana di atas belum disimpan sebagai DRAFT. Blok kebun mana yang ingin Anda gunakan?',
        ),
      ).toBe(false);
      expect(
        hasAffirmativeDraftSaveClaim('Draft tidak dapat disimpan karena blok belum dipilih.'),
      ).toBe(false);
      expect(
        hasAffirmativeDraftSaveClaim('Gagal menyimpan draft pekerjaan ke sistem.'),
      ).toBe(false);
    });

    it('extracts claimed multi-day count from affirmative sentences', () => {
      expect(
        extractClaimedDraftCount('Rencana perawatan 7 hari telah disimpan sebagai DRAFT.'),
      ).toBe(7);
      expect(
        extractClaimedDraftCount('Ketujuh pekerjaan berhasil disimpan sebagai DRAFT.'),
      ).toBe(7);
      expect(extractClaimedDraftCount('1 draft telah disimpan sebagai DRAFT.')).toBeNull();
    });

    it('detects affirmative save claims inside compound sentences that also contain negation', () => {
      expect(
        hasAffirmativeDraftSaveClaim(
          'Rencana perawatan 7 hari telah disimpan sebagai DRAFT, namun 6 pekerjaan lainnya belum dapat disimpan.',
        ),
      ).toBe(true);
      expect(
        hasAffirmativeDraftSaveClaim(
          'Draft 1 berhasil disimpan sebagai DRAFT; jadwal lainnya belum disimpan.',
        ),
      ).toBe(true);
      expect(
        extractClaimedDraftCount(
          '7 pekerjaan telah disimpan sebagai DRAFT, tetapi persetujuan belum dapat dibuat.',
        ),
      ).toBe(7);
    });
  });

  describe('3. AgentOrchestratorService post-response guard & blockId flow', () => {
    it('corrects hallucinated save claim when createdDrafts=0 and reports missing blockId honestly', async () => {
      const gemini = {
        generateChatTurn: jest
          .fn()
          .mockResolvedValueOnce({
            functionCalls: [
              { id: 'kb-1', name: 'retrieve_agricultural_knowledge', args: { query: 'perawatan jeruk' } },
            ],
          })
          .mockResolvedValueOnce({
            functionCalls: [],
            text: 'Rencana perawatan 7 hari telah disimpan sebagai DRAFT untuk Anda.',
          }),
      } as unknown as GeminiService;

      const fcMock = {
        executeTool: jest.fn().mockResolvedValue({
          toolName: 'retrieve_agricultural_knowledge',
          args: {},
          ok: true,
          data: { items: [] },
        }),
      } as unknown as FunctionCallingService;

      const orchestrator = new AgentOrchestratorService(
        gemini,
        fcMock,
        makeAiConfig(),
        new ToolRegistryService(fcMock),
        new TaskPlannerService(),
        new ConversationMemoryService(),
      );

      const output = await orchestrator.runChatTurn({
        ownerId: OWNER_A,
        history: [],
        userMessage: 'Buatkan rencana perawatan 7 hari untuk tanaman jeruk',
      });

      expect(output.createdDrafts).toHaveLength(0);
      expect(output.replyText).toContain('BELUM tersimpan');
      expect(output.replyText.toLowerCase()).toContain('blok kebun');
      expect(output.dataGaps.some((g) => g.includes('belum tersimpan'))).toBe(true);
    });

    it('fetches orchard/block first, then saves draft via create_draft_work_plan with real blockId', async () => {
      const gemini = {
        generateChatTurn: jest
          .fn()
          .mockResolvedValueOnce({
            functionCalls: [{ id: 'o1', name: 'get_orchard_data', args: {} }],
          })
          .mockResolvedValueOnce({
            functionCalls: [
              {
                id: 'd1',
                name: 'create_draft_work_plan',
                args: {
                  blockId: BLOCK_A,
                  title: 'Hari 1 - Inspeksi daun Blok A1',
                  workType: 'INSPECTION',
                  scheduledAt: '2026-12-26T08:00:00Z',
                  recommendationReason: 'Langkah awal pemantauan kondisi tajuk berdasarkan data blok.',
                },
              },
            ],
          })
          .mockResolvedValueOnce({
            functionCalls: [],
            text: '1 draft "Hari 1 - Inspeksi daun Blok A1" telah disimpan sebagai DRAFT.',
          }),
      } as unknown as GeminiService;

      const fcMock = {
        executeTool: jest.fn(async (_owner, name, args) => {
          if (name === 'get_orchard_data') {
            return {
              toolName: name,
              args,
              ok: true,
              data: {
                count: 1,
                orchards: [
                  {
                    id: ORCHARD_A,
                    name: 'Kebun Utama',
                    blocks: [{ id: BLOCK_A, name: 'Blok A1', cropType: 'CITRUS' }],
                  },
                ],
              },
            };
          }
          if (name === 'create_draft_work_plan') {
            return {
              toolName: name,
              args,
              ok: true,
              data: {
                createdDraft: {
                  id: 'draft-uuid-1',
                  blockId: BLOCK_A,
                  title: 'Hari 1 - Inspeksi daun Blok A1',
                  workType: 'INSPECTION',
                  status: 'DRAFT',
                },
              },
            };
          }
          return { toolName: name, args, ok: false, error: 'unexpected' };
        }),
      } as unknown as FunctionCallingService;

      const orchestrator = new AgentOrchestratorService(
        gemini,
        fcMock,
        makeAiConfig(),
        new ToolRegistryService(fcMock),
        new TaskPlannerService(),
        new ConversationMemoryService(),
      );

      const output = await orchestrator.runChatTurn({
        ownerId: OWNER_A,
        history: [],
        userMessage: 'Buatkan rencana perawatan Blok A1 dan simpan sebagai draft',
      });

      expect(fcMock.executeTool).toHaveBeenNthCalledWith(1, OWNER_A, 'get_orchard_data', {});
      expect(fcMock.executeTool).toHaveBeenNthCalledWith(
        2,
        OWNER_A,
        'create_draft_work_plan',
        expect.objectContaining({ blockId: BLOCK_A }),
      );
      expect(output.createdDrafts).toHaveLength(1);
      expect((output.createdDrafts[0] as { status: string }).status).toBe('DRAFT');
      expect(output.humanApprovalRequired).toBe(true);
      expect(output.replyText).not.toContain('Koreksi Status Penyimpanan');
    });

    it('corrects multi-day overclaim when AI says 7 jobs saved but only 1 DRAFT was created', async () => {
      const gemini = {
        generateChatTurn: jest
          .fn()
          .mockResolvedValueOnce({
            functionCalls: [
              {
                id: 'd1',
                name: 'create_draft_work_plan',
                args: {
                  blockId: BLOCK_A,
                  title: 'Hari 1 - Inspeksi Daun',
                  workType: 'INSPECTION',
                  scheduledAt: '2026-12-26T08:00:00Z',
                  recommendationReason: 'Pemeriksaan awal tanaman jeruk.',
                },
              },
            ],
          })
          .mockResolvedValueOnce({
            functionCalls: [],
            text: 'Seluruh 7 pekerjaan rencana perawatan sudah tersimpan sebagai DRAFT.',
          }),
      } as unknown as GeminiService;

      const fcMock = {
        executeTool: jest.fn().mockResolvedValue({
          toolName: 'create_draft_work_plan',
          args: {},
          ok: true,
          data: {
            createdDraft: {
              id: 'draft-1',
              title: 'Hari 1 - Inspeksi Daun',
              status: 'DRAFT',
            },
          },
        }),
      } as unknown as FunctionCallingService;

      const orchestrator = new AgentOrchestratorService(
        gemini,
        fcMock,
        makeAiConfig(),
        new ToolRegistryService(fcMock),
        new TaskPlannerService(),
        new ConversationMemoryService(),
      );

      const output = await orchestrator.runChatTurn({
        ownerId: OWNER_A,
        history: [],
        userMessage: 'Buatkan rencana perawatan 7 hari',
        context: {
          activeBlockId: BLOCK_A,
          lastRecommendations: [],
          activeDrafts: [],
          pendingClarifications: [],
          userCorrections: [],
          updatedAt: new Date().toISOString(),
        },
      });

      expect(output.createdDrafts).toHaveLength(1);
      expect(output.replyText).toContain('Hanya **1 dokumen**');
      expect(output.replyText).toContain('**6 pekerjaan lainnya belum tersimpan**');
      expect(output.dataGaps.some((g) => g.includes('1 dari 7'))).toBe(true);
    });

    it('records failure gap and corrects false claim when create_draft_work_plan fails', async () => {
      const gemini = {
        generateChatTurn: jest
          .fn()
          .mockResolvedValueOnce({
            functionCalls: [
              {
                id: 'd1',
                name: 'create_draft_work_plan',
                args: {
                  blockId: BLOCK_A,
                  title: 'Inspeksi Gagal',
                  workType: 'INSPECTION',
                  scheduledAt: '2026-12-26T08:00:00Z',
                  recommendationReason: 'Uji kegagalan penyimpanan.',
                },
              },
            ],
          })
          .mockResolvedValueOnce({
            functionCalls: [],
            text: 'Draft rencana kerja berhasil disimpan sebagai DRAFT.',
          }),
      } as unknown as GeminiService;

      const fcMock = {
        executeTool: jest.fn().mockResolvedValue({
          toolName: 'create_draft_work_plan',
          args: {},
          ok: false,
          error: 'Anda tidak memiliki akses ke blok kebun ini.',
        }),
      } as unknown as FunctionCallingService;

      const orchestrator = new AgentOrchestratorService(
        gemini,
        fcMock,
        makeAiConfig(),
        new ToolRegistryService(fcMock),
        new TaskPlannerService(),
        new ConversationMemoryService(),
      );

      const output = await orchestrator.runChatTurn({
        ownerId: OWNER_B,
        history: [],
        userMessage: 'Simpan rencana sebagai draft',
        context: {
          activeBlockId: BLOCK_A,
          lastRecommendations: [],
          activeDrafts: [],
          pendingClarifications: [],
          userCorrections: [],
          updatedAt: new Date().toISOString(),
        },
      });

      expect(output.createdDrafts).toHaveLength(0);
      expect(output.replyText).toContain('BELUM tersimpan');
      expect(output.dataGaps.some((g) => g.includes('tidak memiliki akses'))).toBe(true);
    });

    it('ignores create_draft_work_plan result without valid id or non-DRAFT status and reports honestly', async () => {
      const gemini = {
        generateChatTurn: jest
          .fn()
          .mockResolvedValueOnce({
            functionCalls: [
              {
                id: 'd-invalid',
                name: 'create_draft_work_plan',
                args: {
                  blockId: BLOCK_A,
                  title: 'Draft Tidak Valid',
                  workType: 'INSPECTION',
                  scheduledAt: '2026-12-26T08:00:00Z',
                  recommendationReason: 'Uji validasi payload draft.',
                },
              },
            ],
          })
          .mockResolvedValueOnce({
            functionCalls: [],
            text: 'Draft rencana kerja berhasil disimpan sebagai DRAFT.',
          }),
      } as unknown as GeminiService;

      const fcMock = {
        getToolDeclarations: () => [],
        executeTool: jest.fn().mockResolvedValue({
          toolName: 'create_draft_work_plan',
          args: {},
          ok: true,
          data: {
            createdDraft: {
              id: '',
              title: 'Draft Tidak Valid',
              status: 'APPROVED',
            },
          },
        }),
      } as unknown as FunctionCallingService;

      const orchestrator = new AgentOrchestratorService(
        gemini,
        fcMock,
        makeAiConfig(),
        undefined,
        new TaskPlannerService(),
        new ConversationMemoryService(),
      );

      const output = await orchestrator.runChatTurn({
        ownerId: OWNER_A,
        history: [],
        userMessage: 'Simpan rencana sebagai draft',
        context: {
          activeBlockId: BLOCK_A,
          lastRecommendations: [],
          activeDrafts: [],
          pendingClarifications: [],
          userCorrections: [],
          updatedAt: new Date().toISOString(),
        },
      });

      expect(output.createdDrafts).toHaveLength(0);
      expect(output.replyText).toContain('BELUM tersimpan');
      expect(output.replyText).toContain('tidak valid');
    });
  });

  describe('4. FunctionCallingService ownership, DRAFT-only status & stock immutability', () => {
    it('enforces block ownership, keeps status DRAFT, and never touches inventory stock', async () => {
      const saveDraft = jest.fn(async (ownerId: string, draft: Record<string, unknown>) => {
        if (ownerId !== OWNER_A) {
          throw new ForbiddenException('Anda tidak memiliki akses ke blok kebun ini.');
        }
        return {
          id: 'draft-firestore-1',
          ownerId,
          ...draft,
          status: 'DRAFT',
          isSimulation: false,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
      });

      const inventoryMock = {
        getItemsByIds: jest.fn().mockResolvedValue(
          new Map([[ITEM_A, { id: ITEM_A, productName: 'NPK', currentStock: 100, unit: 'kg' }]]),
        ),
        adjustStock: jest.fn(),
        recordMovement: jest.fn(),
      } as unknown as InventoryRepository;

      const farmMock = {
        getBlocksByIds: jest.fn().mockResolvedValue(
          new Map([[BLOCK_A, { id: BLOCK_A, name: 'Blok A1', cropType: 'CITRUS' }]]),
        ),
      } as unknown as FarmRepository;

      const doseRulesMock = {
        getRulesByIds: jest.fn().mockResolvedValue(new Map()),
      } as unknown as DoseRulesRepository;

      const workMock = { saveDraft } as unknown as WorkRepository;
      const activityMock = {} as unknown as ActivityRepository;
      const weatherMock = {
        getForecastForOwner: jest.fn().mockResolvedValue({ available: false }),
      } as unknown as WeatherService;

      const fc = new FunctionCallingService(
        farmMock,
        inventoryMock,
        doseRulesMock,
        workMock,
        activityMock,
        weatherMock,
      );

      // Cross-owner rejected
      const denied = await fc.executeTool(OWNER_B, 'create_draft_work_plan', {
        blockId: BLOCK_A,
        title: 'Coba buat draft lintas akun',
        workType: 'INSPECTION',
        scheduledAt: '2026-12-26T08:00:00Z',
        recommendationReason: 'Uji isolasi kepemilikan blok.',
      });
      expect(denied.ok).toBe(false);
      expect(denied.error).toContain('tidak memiliki akses');

      // Owner A creates draft -> always DRAFT, stock untouched
      const ok = await fc.executeTool(OWNER_A, 'create_draft_work_plan', {
        blockId: BLOCK_A,
        inventoryItemId: ITEM_A,
        plannedQuantity: 10,
        plannedUnit: 'kg',
        title: 'Draft Pemupukan Blok A1',
        workType: 'FERTILIZATION',
        scheduledAt: '2026-12-26T08:00:00Z',
        recommendationReason: 'Uji status DRAFT dan stok tidak berkurang.',
      });
      expect(ok.ok).toBe(true);
      const draft = (ok.data as { createdDraft: { status: string; generatedByAi: boolean } })
        .createdDraft;
      expect(draft.status).toBe('DRAFT');
      expect(draft.generatedByAi).toBe(true);
      expect(saveDraft).toHaveBeenCalledWith(
        OWNER_A,
        expect.objectContaining({ blockId: BLOCK_A, generatedByAi: true }),
        'AI_AGENT',
      );
      expect((inventoryMock as unknown as { adjustStock: jest.Mock }).adjustStock).not.toHaveBeenCalled();
      expect((inventoryMock as unknown as { recordMovement: jest.Mock }).recordMovement).not.toHaveBeenCalled();
    });
  });
});

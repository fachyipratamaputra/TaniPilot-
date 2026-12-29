import { FunctionCallingConfigMode } from '@google/genai';
import { ConfigService } from '@nestjs/config';
import {
  AgentOrchestratorService,
} from './agent-orchestrator.service';
import { AiConfigService } from './ai.config';
import { AiErrorHandler } from './ai-error.handler';
import {
  ConversationPersistencePort,
  ConversationRecord,
} from './contracts/conversation-persistence.port';
import { YosefToolsPort } from './contracts/external-modules.contracts';
import { ConversationMemoryService } from './conversation-memory.service';
import { FunctionCallingService } from './function-calling.service';
import { GeminiChatService } from './gemini-chat.service';
import { GeminiProvider } from './gemini.provider';
import { GeminiService } from './gemini.service';
import { AgriculturalKnowledgeService } from './knowledge/agricultural-knowledge.service';
import { TaskPlannerService } from './task-planner.service';
import { ToolRegistryService } from './tools/tool-registry.service';
import { KnowledgeBaseService } from '../knowledge-base/knowledge-base.service';

const OWNER_A = '11111111-1111-4111-8111-111111111111';
const ORCHARD_A = '22222222-2222-4222-8222-222222222222';
const BLOCK_A = '33333333-3333-4333-8333-333333333333';
const SCHEDULE_A = '44444444-4444-4444-8444-444444444444';

const makeAiConfig = (overrides: Record<string, string> = {}) =>
  new AiConfigService({
    get: jest.fn((key: string) =>
      ({
        GEMINI_API_KEY: 'test-key',
        GEMINI_MODEL: 'gemini-3.5-flash-lite',
        AI_MAX_TOOL_ITERATIONS: '6',
        AI_TOOL_TIMEOUT_MS: '5000',
        AI_TURN_TIMEOUT_MS: '20000',
        AI_MAX_TOOL_CALLS_PER_TURN: '12',
        ...overrides,
      })[key],
    ),
  } as unknown as ConfigService);

describe('Tahap 3 Agent Upgrades — Official FC Mode, Update/Submit HITL, Timeouts, KB Facade & Irrigation Planner', () => {
  describe('1. GeminiService.generateChatTurnWithMeta', () => {
    it('sets FunctionCallingConfigMode.AUTO explicitly and returns actual fallback model metadata', async () => {
      const capturedParams: Array<Record<string, unknown>> = [];
      const provider = {
        generateContentWithMeta: jest.fn(async (params: Record<string, unknown>) => {
          capturedParams.push(params);
          return {
            response: { text: 'OK', functionCalls: [] },
            model: 'gemini-fallback-used',
          };
        }),
      } as unknown as GeminiProvider;

      const service = new GeminiService(provider, makeAiConfig(), new AiErrorHandler());
      const res = await service.generateChatTurnWithMeta({
        systemInstruction: 'sys',
        contents: [{ role: 'user', parts: [{ text: 'Halo' }] }],
        functionDeclarations: [{ name: 'get_orchard_data', description: 'test' }],
      });

      expect(res.model).toBe('gemini-fallback-used');
      const config = capturedParams[0].config as {
        toolConfig?: { functionCallingConfig?: { mode?: string } };
      };
      expect(config.toolConfig?.functionCallingConfig?.mode).toBe(FunctionCallingConfigMode.AUTO);
    });

    it('omits toolConfig when no function declarations are passed', async () => {
      const capturedParams: Array<Record<string, unknown>> = [];
      const provider = {
        generateContentWithMeta: jest.fn(async (params: Record<string, unknown>) => {
          capturedParams.push(params);
          return {
            response: { text: 'Ringkasan akhir', functionCalls: [] },
            model: 'gemini-3.5-flash-lite',
          };
        }),
      } as unknown as GeminiProvider;

      const service = new GeminiService(provider, makeAiConfig(), new AiErrorHandler());
      await service.generateChatTurnWithMeta({
        systemInstruction: 'sys',
        contents: [],
        functionDeclarations: [],
      });

      const config = capturedParams[0].config as { tools?: unknown; toolConfig?: unknown };
      expect(config.tools).toBeUndefined();
      expect(config.toolConfig).toBeUndefined();
    });
  });

  describe('2. ToolRegistryService — update_draft_work_plan, submit_for_approval & Per-Tool Timeout', () => {
    it('registers update_draft_work_plan and submit_for_approval and enforces HITL status guards', async () => {
      const legacyMock = { executeTool: jest.fn() } as unknown as FunctionCallingService;
      const yosefMock: YosefToolsPort = {
        updateDraftWorkPlan: jest.fn(async (input) => ({
          updatedDraft: {
            id: input.scheduleId,
            title: input.title ?? 'Draft Revisi',
            status: 'DRAFT',
          },
        })),
        submitForApproval: jest.fn(async (input) => ({
          scheduleId: input.scheduleId,
          title: 'Draft Revisi',
          status: 'PENDING_APPROVAL',
        })),
      };

      const registry = new ToolRegistryService(legacyMock, yosefMock);
      const catalog = registry.getCatalog();
      expect(catalog.find((t) => t.name === 'update_draft_work_plan')?.integrationStatus).toBe(
        'INTEGRATED',
      );
      expect(catalog.find((t) => t.name === 'submit_for_approval')?.integrationStatus).toBe(
        'INTEGRATED',
      );

      // update_draft_work_plan requires at least one editable field
      const emptyUpdate = await registry.executeTool(OWNER_A, 'update_draft_work_plan', {
        scheduleId: SCHEDULE_A,
      });
      expect(emptyUpdate.ok).toBe(false);
      expect(emptyUpdate.status).toBe('ERROR');

      // Valid revision succeeds and returns DRAFT
      const updated = await registry.executeTool(OWNER_A, 'update_draft_work_plan', {
        scheduleId: SCHEDULE_A,
        title: 'Penyiraman Pagi Blok A1 (Revisi)',
        revisionReason: 'Tanah di lapangan ternyata sangat kering.',
      });
      expect(updated.ok).toBe(true);
      expect(updated.status).toBe('SUCCESS');

      // submit_for_approval moves DRAFT -> PENDING_APPROVAL
      const submitted = await registry.executeTool(OWNER_A, 'submit_for_approval', {
        scheduleId: SCHEDULE_A,
      });
      expect(submitted.ok).toBe(true);
      expect(submitted.status).toBe('SUCCESS');

      // AI is STILL forbidden from approving or rejecting directly
      const approveBlocked = await registry.executeTool(OWNER_A, 'approve_work_plan', {
        scheduleId: SCHEDULE_A,
      });
      expect(approveBlocked.ok).toBe(false);
      expect(approveBlocked.status).toBe('BLOCKED');

      const rejectBlocked = await registry.executeTool(OWNER_A, 'reject_work_plan', {
        scheduleId: SCHEDULE_A,
      });
      expect(rejectBlocked.ok).toBe(false);
      expect(rejectBlocked.status).toBe('BLOCKED');
    });

    it('blocks unsafe non-DRAFT or non-PENDING_APPROVAL statuses returned by adapters', async () => {
      const legacyMock = { executeTool: jest.fn() } as unknown as FunctionCallingService;
      const unsafeYosef: YosefToolsPort = {
        updateDraftWorkPlan: jest.fn().mockResolvedValue({
          updatedDraft: { id: SCHEDULE_A, status: 'APPROVED' },
        }),
        submitForApproval: jest.fn().mockResolvedValue({
          scheduleId: SCHEDULE_A,
          status: 'APPROVED',
        }),
      };

      const registry = new ToolRegistryService(legacyMock, unsafeYosef);

      const badUpdate = await registry.executeTool(OWNER_A, 'update_draft_work_plan', {
        scheduleId: SCHEDULE_A,
        title: 'Coba ubah ke approved',
      });
      expect(badUpdate.ok).toBe(false);
      expect(badUpdate.error).toContain('DRAFT');

      const badSubmit = await registry.executeTool(OWNER_A, 'submit_for_approval', {
        scheduleId: SCHEDULE_A,
      });
      expect(badSubmit.ok).toBe(false);
      expect(badSubmit.error).toContain('PENDING_APPROVAL');
    });

    it('enforces per-tool timeout and redacts secret-like strings from tool errors', async () => {
      const legacyMock = { executeTool: jest.fn() } as unknown as FunctionCallingService;
      const slowYosef: YosefToolsPort = {
        getOrchardData: jest.fn(
          () => new Promise((resolve) => setTimeout(() => resolve({ orchards: [] }), 2500)),
        ),
        getBlockData: jest.fn(async () => {
          throw new Error('Upstream rejected AIzaSySecretKeyForTesting123456');
        }),
      };

      const registry = new ToolRegistryService(legacyMock, slowYosef);
      const timedOut = await registry.executeTool(OWNER_A, 'get_orchard_data', {}, { timeoutMs: 1000 });
      expect(timedOut.ok).toBe(false);
      expect(timedOut.error).toContain('melewati batas waktu');

      const redacted = await registry.executeTool(OWNER_A, 'get_block_data', {});
      expect(redacted.ok).toBe(false);
      expect(redacted.error).not.toContain('AIzaSySecretKeyForTesting123456');
      expect(redacted.error).toContain('[REDACTED_KEY]');
    });
  });

  describe('3. AgriculturalKnowledgeService Facade (8 curated + 32 Arya citrus-knowledge.json)', () => {
    it('merges curated and Arya KnowledgeBaseService hits without duplicates while preserving provenance', async () => {
      const aryaKb = new KnowledgeBaseService();
      expect(aryaKb.getDatasetInfo().totalEntries).toBeGreaterThanOrEqual(32);

      const facade = new AgriculturalKnowledgeService(aryaKb);
      const citrusRes = await facade.retrieveKnowledge({
        ownerId: OWNER_A,
        query: 'kutu loncat jeruk diaphorina citri CVPD HLB',
        cropType: 'CITRUS',
        topK: 8,
      });

      expect(citrusRes.count).toBeGreaterThan(0);
      expect(citrusRes.items.some((item) => item.id.startsWith('arya:'))).toBe(true);
      const aryaItem = citrusRes.items.find((item) => item.id.startsWith('arya:'));
      expect(aryaItem?.sourceUrl).toMatch(/^https:\/\//);
      expect(aryaItem?.sourceName).toContain('diakses');

      // No duplicate URLs
      const urls = citrusRes.items
        .map((item) => item.sourceUrl?.trim().toLowerCase().replace(/\/+$/, ''))
        .filter(Boolean);
      expect(new Set(urls).size).toBe(urls.length);

      // Multi-commodity honesty: OIL_PALM must NOT receive citrus entries from Arya KB
      const palmRes = await facade.retrieveKnowledge({
        ownerId: OWNER_A,
        query: 'ganoderma kelapa sawit daun menguning',
        cropType: 'OIL_PALM',
        topK: 5,
      });
      expect(palmRes.count).toBe(0);
      expect(palmRes.items).toEqual([]);
    });
  });

  describe('4. TaskPlannerService — Irrigation & Correction Draft Revision', () => {
    const planner = new TaskPlannerService();

    it('plans weather check for irrigation questions even without "hari ini"', () => {
      const plan = planner.createPlan({
        userMessage: 'Apakah kebun jeruk saya perlu disiram?',
      });
      expect(plan.steps.flatMap((s) => s.suggestedTools)).toContain('get_weather_data');
    });

    it('includes update_draft_work_plan when correcting recommendation with an active draft', () => {
      const plan = planner.createPlan({
        userMessage: 'Di kebun saya ternyata tanahnya sangat kering, tolong sesuaikan.',
        context: {
          activeOrchardId: ORCHARD_A,
          activeBlockId: BLOCK_A,
          activeBlockName: 'Blok A1',
          lastRecommendations: [],
          activeDrafts: [
            {
              id: SCHEDULE_A,
              title: 'Rencana Penyiraman Blok A1',
              workType: 'OTHER_CARE',
              status: 'DRAFT',
              createdAt: new Date().toISOString(),
            },
          ],
          pendingClarifications: [],
          userCorrections: [],
          updatedAt: new Date().toISOString(),
        },
      });
      expect(plan.intent).toBe('USER_CORRECTION');
      expect(plan.steps.flatMap((s) => s.suggestedTools)).toContain('update_draft_work_plan');
    });

    it('includes submit_for_approval when user asks to submit draft (without approving)', () => {
      const plan = planner.createPlan({
        userMessage: 'Tolong ajukan draft rencana kerja saya untuk persetujuan.',
      });
      expect(plan.intent).toBe('APPROVAL_STATUS');
      expect(plan.steps.flatMap((s) => s.suggestedTools)).toContain('submit_for_approval');
    });
  });

  describe('5. AgentOrchestratorService & GeminiChatService — Max Tool Calls, Fallback Model, Revision & Plan Persistence', () => {
    it('stops excessive tool calls in a single turn with maxToolCallsPerTurn guard and tracks fallback model', async () => {
      const generateChatTurnWithMeta = jest
        .fn()
        .mockResolvedValueOnce({
          model: 'gemini-fallback-model',
          response: {
            functionCalls: [
              { id: '1', name: 'get_orchard_data', args: {} },
              { id: '2', name: 'get_block_data', args: {} },
              { id: '3', name: 'get_inventory_data', args: {} },
            ],
          },
        })
        .mockResolvedValueOnce({
          model: 'gemini-fallback-model',
          response: {
            functionCalls: [],
            text: 'Batas alat tercapai, ini ringkasan dari data yang sudah diambil.',
          },
        });

      const gemini = { generateChatTurnWithMeta } as unknown as GeminiService;
      const legacy = {
        executeTool: jest.fn(async (_owner, name) => ({ ok: true, toolName: name, args: {}, data: {} })),
      } as unknown as FunctionCallingService;

      const orchestrator = new AgentOrchestratorService(
        gemini,
        legacy,
        makeAiConfig({ AI_MAX_TOOL_CALLS_PER_TURN: '2' }),
        new ToolRegistryService(legacy),
        new TaskPlannerService(),
        new ConversationMemoryService(),
      );

      const output = await orchestrator.runChatTurn({
        ownerId: OWNER_A,
        history: [],
        userMessage: 'Periksa kebun, blok, dan stok saya.',
      });

      expect(output.model).toBe('gemini-fallback-model');
      expect(output.modelsUsed).toEqual(['gemini-fallback-model']);
      expect(output.totalToolCalls).toBe(2);
      expect(output.toolExecutions).toHaveLength(3);
      expect(output.toolExecutions[2].status).toBe('BLOCKED');
      expect(output.toolExecutions[2].error).toContain('Batas maksimal pemanggilan tool');
    });

    it('persists plan summary, updatedDrafts, and submittedDrafts in conversation metadata & memory', async () => {
      const conversations = new Map<string, ConversationRecord>();
      const persistence: ConversationPersistencePort = {
        listConversations: jest.fn().mockResolvedValue([]),
        createConversation: jest.fn(async (input) => {
          const rec: ConversationRecord = {
            id: 'conv-upgrade-1',
            ownerId: input.ownerId,
            title: input.title,
            createdAt: new Date(),
            updatedAt: new Date(),
            context: input.initialContext ?? null,
            messages: [],
          };
          conversations.set(rec.id, rec);
          return rec;
        }),
        getConversationById: jest.fn(async (id) => conversations.get(id) ?? null),
        appendMessage: jest.fn(async (input) => {
          const msg = {
            id: `msg-${Math.random()}`,
            conversationId: input.conversationId,
            role: input.role,
            content: input.content,
            metadata: input.metadata ?? null,
            createdAt: new Date(),
          };
          conversations.get(input.conversationId)!.messages.push(msg);
          return msg;
        }),
        updateConversationTitle: jest.fn(),
        saveConversationContext: jest.fn(async (_owner, id, context) => {
          conversations.get(id)!.context = context;
        }),
        deleteConversation: jest.fn(),
        touchConversation: jest.fn(),
      };

      const yosef: YosefToolsPort = {
        updateDraftWorkPlan: jest.fn(async (input) => ({
          updatedDraft: {
            id: input.scheduleId,
            title: input.title ?? 'Revisi Penyiraman',
            workType: 'OTHER_CARE',
            status: 'DRAFT',
            blockId: BLOCK_A,
          },
        })),
        submitForApproval: jest.fn(async (input) => ({
          scheduleId: input.scheduleId,
          title: 'Revisi Penyiraman',
          status: 'PENDING_APPROVAL',
        })),
      };

      const gemini = {
        generateChatTurnWithMeta: jest
          .fn()
          .mockResolvedValueOnce({
            model: 'gemini-3.5-flash-lite',
            response: {
              functionCalls: [
                {
                  id: 'u1',
                  name: 'update_draft_work_plan',
                  args: {
                    scheduleId: SCHEDULE_A,
                    title: 'Penyiraman Pagi Blok A1 (Revisi)',
                    revisionReason: 'Tanah ternyata sangat kering.',
                  },
                },
                {
                  id: 's1',
                  name: 'submit_for_approval',
                  args: { scheduleId: SCHEDULE_A },
                },
              ],
            },
          })
          .mockResolvedValueOnce({
            model: 'gemini-3.5-flash-lite',
            response: {
              functionCalls: [],
              text: 'Draft sudah diperbarui dan diajukan untuk persetujuan Anda.',
            },
          }),
      } as unknown as GeminiService;

      const memory = new ConversationMemoryService();
      const legacy = { executeTool: jest.fn() } as unknown as FunctionCallingService;
      const registry = new ToolRegistryService(legacy, yosef);
      const orchestrator = new AgentOrchestratorService(
        gemini,
        legacy,
        makeAiConfig(),
        registry,
        new TaskPlannerService(),
        memory,
      );
      const chat = new GeminiChatService(persistence, memory, orchestrator, registry);

      const res = await chat.sendMessage(OWNER_A, {
        message: 'Tanah sangat kering, revisi draft dan ajukan untuk persetujuan.',
      });

      expect(res.plan?.intent).toBe('USER_CORRECTION');
      expect(res.updatedDrafts).toHaveLength(1);
      expect(res.submittedDrafts).toHaveLength(1);
      expect(res.context.activeDrafts.find((d) => d.id === SCHEDULE_A)?.status).toBe(
        'PENDING_APPROVAL',
      );
      const savedMeta = res.assistantMessage.metadata as {
        plan?: { intent?: string };
        updatedDrafts?: unknown[];
        submittedDrafts?: unknown[];
      };
      expect(savedMeta.plan?.intent).toBe('USER_CORRECTION');
      expect(savedMeta.updatedDrafts).toHaveLength(1);
      expect(savedMeta.submittedDrafts).toHaveLength(1);
    });
  });
});

import { ConflictException, ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { WorkSchedule } from '../database/firestore/entities';
import { AgentOrchestratorService } from './agent-orchestrator.service';
import { AiConfigService } from './ai.config';
import type { AgriculturalKnowledgePort } from './contracts/external-modules.contracts';
import { FunctionCallingService } from './function-calling.service';
import { GeminiService } from './gemini.service';
import { AgriculturalKnowledgeService } from './knowledge/agricultural-knowledge.service';
import { TaskPlannerService } from './task-planner.service';
import {
  DraftRevisionLockManager,
  executeGuardedDraftRevision,
} from './tools/draft-revision-guard';
import { buildToolResultSummary } from './tools/tool-evidence.sanitizer';
import { ToolRegistryService } from './tools/tool-registry.service';

const OWNER_A = '11111111-1111-4111-8111-111111111111';
const OWNER_B = '22222222-2222-4222-8222-222222222222';
const SCHEDULE_ID = '55555555-5555-4555-8555-555555555555';
const BLOCK_ID = '33333333-3333-4333-8333-333333333333';

function makeSchedule(overrides: Partial<WorkSchedule> = {}): WorkSchedule {
  return {
    id: SCHEDULE_ID,
    ownerId: OWNER_A,
    blockId: BLOCK_ID,
    inventoryItemId: null,
    doseRuleId: null,
    title: 'Penyiraman Blok Jeruk A1',
    workType: 'OTHER_CARE',
    scheduledAt: new Date('2026-12-30T09:00:00Z'),
    plannedQuantity: null,
    plannedUnit: null,
    recommendationReason: 'Pemeriksaan awal',
    weatherContext: null,
    limitations: null,
    generatedByAi: true,
    status: 'DRAFT',
    isSimulation: false,
    createdAt: new Date('2026-12-29T01:00:00Z'),
    updatedAt: new Date('2026-12-29T01:00:00Z'),
    ...overrides,
  };
}

describe('Tahap 6.3 — Knowledge Base Enforcement & Audit Integrity Hardening', () => {
  const planner = new TaskPlannerService();
  const makeConfig = () =>
    new AiConfigService({
      get: jest.fn((key: string) =>
        ({
          GEMINI_MODEL: 'gemini-3.5-flash-lite',
          AI_MAX_TOOL_ITERATIONS: '5',
          AI_MAX_TOOL_CALLS_PER_TURN: '10',
        })[key],
      ),
    } as unknown as ConfigService);

  describe('A. Knowledge Base Enforcement & Provenance', () => {
    it('plans retrieve_agricultural_knowledge as required=true for irrigation recommendation questions', () => {
      const plan = planner.createPlan({
        userMessage: 'Periksa kondisi kebun saya dan buat rekomendasi penyiraman.',
      });
      const kbStep = plan.steps.find((s) =>
        s.suggestedTools.includes('retrieve_agricultural_knowledge'),
      );
      expect(kbStep).toBeDefined();
      expect(kbStep?.required).toBe(true);
      expect(
        plan.steps.some((s) => s.suggestedTools.includes('get_weather_data')),
      ).toBe(true);

      // Pertanyaan cuaca murni TIDAK memaksa KB
      const pureWeather = planner.createPlan({
        userMessage: 'Bagaimana kondisi cuaca kebun saya?',
      });
      expect(
        pureWeather.steps.flatMap((s) => s.suggestedTools),
      ).toEqual(['get_weather_data']);
    });

    it('nudges Gemini once via Function Calling when KB is skipped on irrigation recommendation and feeds real retrieval result back', async () => {
      const kbService = new AgriculturalKnowledgeService();
      const legacy = { executeTool: jest.fn() } as unknown as FunctionCallingService;
      const registry = new ToolRegistryService(legacy, undefined, undefined, kbService);

      let sawKbResponseInPrompt = false;
      const generateChatTurnWithMeta = jest
        .fn()
        // Call 1: Gemini skips KB and tries to answer directly
        .mockResolvedValueOnce({
          model: 'gemini-3.5-flash-lite',
          response: {
            functionCalls: [],
            text: 'Sebaiknya tunda penyiraman karena hujan.',
          },
        })
        // Call 2: After 1x KB guard nudge, Gemini requests retrieve_agricultural_knowledge
        .mockResolvedValueOnce({
          model: 'gemini-3.5-flash-lite',
          response: {
            functionCalls: [
              {
                id: 'kb-call-1',
                name: 'retrieve_agricultural_knowledge',
                args: { query: 'irigasi penyiraman drainase jeruk', cropType: 'CITRUS', topK: 3 },
              },
            ],
          },
        })
        // Call 3: Gemini receives actual functionResponse from KB and produces final reply
        .mockImplementationOnce(async ({ contents }) => {
          sawKbResponseInPrompt = JSON.stringify(contents).includes('Phytophthora');
          return {
            model: 'gemini-3.5-flash-lite',
            response: {
              functionCalls: [],
              text: 'Periksa drainase dan kondisi tanah aktual sebelum menyiram agar akar jeruk tidak jenuh air.',
            },
          };
        });

      const orchestrator = new AgentOrchestratorService(
        { generateChatTurnWithMeta } as unknown as GeminiService,
        legacy,
        makeConfig(),
        registry,
        planner,
        undefined,
      );

      const out = await orchestrator.runChatTurn({
        ownerId: OWNER_A,
        history: [],
        userMessage: 'Periksa kondisi kebun jeruk saya dan buat rekomendasi penyiraman.',
      });

      expect(generateChatTurnWithMeta).toHaveBeenCalledTimes(3);
      expect(sawKbResponseInPrompt).toBe(true);
      const kbExec = out.toolExecutions.find(
        (t) => t.toolName === 'retrieve_agricultural_knowledge',
      );
      expect(kbExec?.ok).toBe(true);
      expect(
        out.sourcesUsed.some((s) => s.toolName === 'retrieve_agricultural_knowledge' && s.status === 'USED'),
      ).toBe(true);

      const summary = buildToolResultSummary(kbExec!);
      expect(summary).toContain('referensi agronomi ditemukan');
      expect(summary).toContain('[URL]');
    });

    it('surfaces limitation honestly in dataGaps when Knowledge Base returns count: 0 and isolates unsupported crops from citrus', async () => {
      const kbService = new AgriculturalKnowledgeService();
      const palmRes = await kbService.retrieveKnowledge({
        ownerId: OWNER_A,
        query: 'irigasi penyiraman drainase kelapa sawit',
        cropType: 'OIL_PALM',
        topK: 5,
      });
      expect(
        palmRes.items.some((item) => item.cropTypes?.length === 1 && item.cropTypes[0] === 'CITRUS'),
      ).toBe(false);

      const emptyKb: AgriculturalKnowledgePort = {
        retrieveKnowledge: jest.fn(async () => ({
          query: 'tanaman langka x',
          count: 0,
          items: [],
          disclaimer: 'Belum ada referensi terverifikasi.',
        })),
      };
      const legacy = { executeTool: jest.fn() } as unknown as FunctionCallingService;
      const registry = new ToolRegistryService(legacy, undefined, undefined, emptyKb);
      const generateChatTurnWithMeta = jest
        .fn()
        .mockResolvedValueOnce({
          model: 'gemini-3.5-flash-lite',
          response: {
            functionCalls: [
              {
                id: 'kb-empty',
                name: 'retrieve_agricultural_knowledge',
                args: { query: 'irigasi sawit', cropType: 'OIL_PALM' },
              },
            ],
          },
        })
        .mockResolvedValueOnce({
          model: 'gemini-3.5-flash-lite',
          response: {
            functionCalls: [],
            text: 'Referensi terverifikasi untuk kelapa sawit belum tersedia sehingga saya tidak dapat memastikan aturan atau dosis.',
          },
        });

      const orchestrator = new AgentOrchestratorService(
        { generateChatTurnWithMeta } as unknown as GeminiService,
        legacy,
        makeConfig(),
        registry,
        planner,
        undefined,
      );

      const out = await orchestrator.runChatTurn({
        ownerId: OWNER_A,
        history: [],
        userMessage: 'Bagaimana rekomendasi penyiraman untuk kebun kelapa sawit saya?',
      });

      expect(
        out.dataGaps.some((g) => g.includes('Referensi agronomi terverifikasi tidak ditemukan')),
      ).toBe(true);
      const kbSource = out.sourcesUsed.find((s) => s.toolName === 'retrieve_agricultural_knowledge');
      expect(kbSource?.note).toContain('tidak ada referensi terverifikasi');
    });
  });

  describe('B. Audit Integrity & Concurrency Guard on Draft Revision', () => {
    it('prevents lost update across two concurrent revisions and logs AI_AGENT actorType for each committed revision', async () => {
      let state = makeSchedule({ title: 'Awal', plannedQuantity: 10, status: 'DRAFT' });
      const lockManager = new DraftRevisionLockManager();
      const auditCalls: Array<{ actorType: string; action: string; details?: unknown }> = [];

      const deps = {
        getSchedule: jest.fn(async (ownerId: string) => {
          if (state.ownerId !== ownerId) throw new ForbiddenException('Akses ditolak');
          return { ...state };
        }),
        editPlan: jest.fn(
          async (
            _ownerId: string,
            _id: string,
            changes: { title?: string; plannedQuantity?: number },
          ): Promise<WorkSchedule> => {
            await new Promise((r) => setTimeout(r, 15));
            state = { ...state, ...changes, status: 'DRAFT', updatedAt: new Date() };
            return { ...state };
          },
        ),
        appendAuditLog: jest.fn(
          async (_ownerId: string, entry: { actorType: string; action: string; details?: unknown }) => {
            auditCalls.push(entry);
            return { id: `audit-${auditCalls.length}` };
          },
        ),
        lockManager,
      };

      const [r1, r2] = await Promise.all([
        executeGuardedDraftRevision(
          deps,
          { ownerId: OWNER_A, scheduleId: SCHEDULE_ID, title: 'Judul Revisi 1' },
          (raw) => new Date(raw),
        ),
        executeGuardedDraftRevision(
          deps,
          { ownerId: OWNER_A, scheduleId: SCHEDULE_ID, plannedQuantity: 25 },
          (raw) => new Date(raw),
        ),
      ]);

      expect(r1.updatedDraft.title).toBe('Judul Revisi 1');
      // Karena diserialisasi, revisi kedua mempertahankan judul dari revisi pertama (no lost update!)
      expect(r2.updatedDraft.title).toBe('Judul Revisi 1');
      expect(r2.updatedDraft.plannedQuantity).toBe(25);
      expect(state.title).toBe('Judul Revisi 1');
      expect(state.plannedQuantity).toBe(25);
      expect(auditCalls).toHaveLength(2);
      expect(auditCalls.every((c) => c.actorType === 'AI_AGENT' && c.action === 'REVISE_DRAFT_WORK_PLAN')).toBe(true);
    });

    it('rejects non-editable statuses, cross-owner edits, and transaction failures without writing fake audit logs', async () => {
      const appendAuditLog = jest.fn();

      await expect(
        executeGuardedDraftRevision(
          {
            getSchedule: jest.fn(async () => makeSchedule({ status: 'APPROVED' })),
            editPlan: jest.fn(),
            appendAuditLog,
          },
          { ownerId: OWNER_A, scheduleId: SCHEDULE_ID, title: 'Ubah Approved' },
          (raw) => new Date(raw),
        ),
      ).rejects.toThrow(ConflictException);

      await expect(
        executeGuardedDraftRevision(
          {
            getSchedule: jest.fn(async () => makeSchedule({ ownerId: OWNER_A })),
            editPlan: jest.fn(),
            appendAuditLog,
          },
          { ownerId: OWNER_B, scheduleId: SCHEDULE_ID, title: 'Akses Salah' },
          (raw) => new Date(raw),
        ),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        executeGuardedDraftRevision(
          {
            getSchedule: jest.fn(async () => makeSchedule({ status: 'DRAFT' })),
            editPlan: jest.fn(async () => {
              throw new ConflictException('Transaction aborted');
            }),
            appendAuditLog,
          },
          { ownerId: OWNER_A, scheduleId: SCHEDULE_ID, title: 'Gagal TX' },
          (raw) => new Date(raw),
        ),
      ).rejects.toThrow(ConflictException);

      expect(appendAuditLog).not.toHaveBeenCalled();
    });
  });
});

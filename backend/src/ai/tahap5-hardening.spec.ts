import { BadRequestException, ConflictException, ForbiddenException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { WorkSchedule } from '../database/firestore/entities';
import { AgentOrchestratorService } from './agent-orchestrator.service';
import { AiConfigService } from './ai.config';
import type { ConversationPersistencePort } from './contracts/conversation-persistence.port';
import { ConversationMemoryService } from './conversation-memory.service';
import { FunctionCallingService } from './function-calling.service';
import { GeminiChatService } from './gemini-chat.service';
import { GeminiService } from './gemini.service';
import {
  DraftRevisionLockManager,
  executeGuardedDraftRevision,
} from './tools/draft-revision-guard';
import {
  buildToolResultSummary,
  redactSensitiveText,
  sanitizePersistedToolExecution,
  sanitizeToolArgs,
  toPublicToolExecutionEvidence,
} from './tools/tool-evidence.sanitizer';
import { ToolRegistryService } from './tools/tool-registry.service';
import type { ToolExecutionResult } from './tools/tool-registry.types';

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
    scheduledAt: new Date('2026-12-30T07:00:00Z'),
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

describe('Tahap 5 Hardening — TOCTOU Draft Revision, Tool Evidence Sanitization & Weather Prompt', () => {
  describe('1. executeGuardedDraftRevision & DraftRevisionLockManager', () => {
    it('serializes concurrent revisions and rejects second request if status turned APPROVED before lock acquired', async () => {
      let current = makeSchedule({ status: 'DRAFT' });
      const timeline: string[] = [];
      const lockManager = new DraftRevisionLockManager();

      const deps = {
        getSchedule: jest.fn(async (_owner: string, id: string) => {
          expect(id).toBe(SCHEDULE_ID);
          timeline.push(`read:${current.status}`);
          return { ...current };
        }),
        editPlan: jest.fn(
          async (
            _owner: string,
            _id: string,
            changes: { title?: string },
          ): Promise<WorkSchedule> => {
            timeline.push(`edit-start:${changes.title}`);
            await new Promise((resolve) => setTimeout(resolve, 25));
            const revised: WorkSchedule = {
              ...current,
              ...changes,
              status: 'DRAFT',
              updatedAt: new Date(),
            };
            timeline.push(`edit-done:${changes.title}`);
            // Simulasi pengelola menyetujui draft tepat setelah revisi pertama selesai
            current = { ...revised, status: 'APPROVED' };
            return revised;
          },
        ),
        appendAuditLog: jest.fn(async () => ({ id: 'audit-1' })),
        lockManager,
      };

      const p1 = executeGuardedDraftRevision(
        deps,
        { ownerId: OWNER_A, scheduleId: SCHEDULE_ID, title: 'Revisi 1', revisionReason: 'Kering' },
        (raw) => new Date(raw),
      );
      const p2 = (async () => {
        await new Promise((resolve) => setTimeout(resolve, 5));
        return executeGuardedDraftRevision(
          deps,
          { ownerId: OWNER_A, scheduleId: SCHEDULE_ID, title: 'Revisi 2', revisionReason: 'Ulang' },
          (raw) => new Date(raw),
        );
      })();

      const [r1, r2] = await Promise.allSettled([p1, p2]);
      expect(r1.status).toBe('fulfilled');
      if (r1.status === 'fulfilled') {
        expect(r1.value.updatedDraft.title).toBe('Revisi 1');
      }
      expect(r2.status).toBe('rejected');
      if (r2.status === 'rejected') {
        expect(r2.reason).toBeInstanceOf(ConflictException);
      }
      expect(timeline).toEqual([
        'read:DRAFT',
        'edit-start:Revisi 1',
        'edit-done:Revisi 1',
        'read:APPROVED',
      ]);
      expect(deps.editPlan).toHaveBeenCalledTimes(1);
      expect(deps.appendAuditLog).toHaveBeenCalledTimes(1);
      expect(deps.appendAuditLog).toHaveBeenCalledWith(
        OWNER_A,
        expect.objectContaining({
          actorType: 'AI_AGENT',
          action: 'REVISE_DRAFT_WORK_PLAN',
          entityType: 'WorkSchedule',
          entityId: SCHEDULE_ID,
        }),
      );
    });

    it('rejects mismatched ownerId, empty changes, and non-DRAFT transaction results', async () => {
      const editPlan = jest.fn();
      const appendAuditLog = jest.fn();

      await expect(
        executeGuardedDraftRevision(
          {
            getSchedule: jest.fn(async () => makeSchedule({ ownerId: OWNER_A })),
            editPlan,
            appendAuditLog,
          },
          { ownerId: OWNER_B, scheduleId: SCHEDULE_ID, title: 'Bukan Miliknya' },
          (raw) => new Date(raw),
        ),
      ).rejects.toThrow(ForbiddenException);
      expect(editPlan).not.toHaveBeenCalled();

      await expect(
        executeGuardedDraftRevision(
          {
            getSchedule: jest.fn(async () => makeSchedule({ ownerId: OWNER_A })),
            editPlan,
            appendAuditLog,
          },
          { ownerId: OWNER_A, scheduleId: SCHEDULE_ID },
          (raw) => new Date(raw),
        ),
      ).rejects.toThrow(BadRequestException);
      expect(editPlan).not.toHaveBeenCalled();

      await expect(
        executeGuardedDraftRevision(
          {
            getSchedule: jest.fn(async () => makeSchedule({ ownerId: OWNER_A, status: 'DRAFT' })),
            editPlan: jest.fn(async () => makeSchedule({ status: 'APPROVED', title: 'Salah' })),
            appendAuditLog,
          },
          { ownerId: OWNER_A, scheduleId: SCHEDULE_ID, title: 'Revisi' },
          (raw) => new Date(raw),
        ),
      ).rejects.toThrow(ConflictException);
      expect(appendAuditLog).not.toHaveBeenCalled();
    });

    it('rejects concurrent revision once status changes to APPROVED, REJECTED, COMPLETED, or CANCELLED', async () => {
      for (const blockedStatus of ['APPROVED', 'REJECTED', 'COMPLETED', 'CANCELLED'] as const) {
        const editPlan = jest.fn();
        const appendAuditLog = jest.fn();

        await expect(
          executeGuardedDraftRevision(
            {
              getSchedule: jest.fn(async () => makeSchedule({ status: blockedStatus })),
              editPlan,
              appendAuditLog,
            },
            { ownerId: OWNER_A, scheduleId: SCHEDULE_ID, title: 'Coba Revisi' },
            (raw) => new Date(raw),
          ),
        ).rejects.toThrow(ConflictException);

        expect(editPlan).not.toHaveBeenCalled();
        expect(appendAuditLog).not.toHaveBeenCalled();
      }
    });

    it('propagates ownership failure and transaction failure without writing audit log', async () => {
      const editPlan = jest.fn();
      const appendAuditLog = jest.fn();

      await expect(
        executeGuardedDraftRevision(
          {
            getSchedule: jest.fn(async () => {
              throw new ForbiddenException('Anda tidak memiliki akses ke jadwal pekerjaan ini.');
            }),
            editPlan,
            appendAuditLog,
          },
          { ownerId: OWNER_B, scheduleId: SCHEDULE_ID, title: 'Akses Ilegal' },
          (raw) => new Date(raw),
        ),
      ).rejects.toThrow(ForbiddenException);
      expect(editPlan).not.toHaveBeenCalled();
      expect(appendAuditLog).not.toHaveBeenCalled();

      await expect(
        executeGuardedDraftRevision(
          {
            getSchedule: jest.fn(async () => makeSchedule({ status: 'DRAFT' })),
            editPlan: jest.fn(async () => {
              throw new ConflictException('Firestore transaction aborted');
            }),
            appendAuditLog,
          },
          { ownerId: OWNER_A, scheduleId: SCHEDULE_ID, title: 'Gagal TX' },
          (raw) => new Date(raw),
        ),
      ).rejects.toThrow(ConflictException);
      expect(appendAuditLog).not.toHaveBeenCalled();
    });

    it('does not throw if secondary audit log fails after committed editPlan', async () => {
      const warnSpy = jest.fn();
      const logger = { warn: warnSpy } as unknown as Logger;

      const result = await executeGuardedDraftRevision(
        {
          getSchedule: jest.fn(async () => makeSchedule({ status: 'PENDING_APPROVAL' })),
          editPlan: jest.fn(async () => makeSchedule({ status: 'DRAFT', title: 'Sudah Revisi' })),
          appendAuditLog: jest.fn(async () => {
            throw new Error('Audit write timeout');
          }),
          logger,
        },
        { ownerId: OWNER_A, scheduleId: SCHEDULE_ID, title: 'Sudah Revisi' },
        (raw) => new Date(raw),
      );

      expect(result.updatedDraft.status).toBe('DRAFT');
      expect(warnSpy).toHaveBeenCalledTimes(1);
    });
  });

  describe('2. Tool Evidence Sanitizer & Secret Redaction', () => {
    it('redacts API keys, Bearer/Basic tokens, OAuth/cloud keys, JWTs, private keys, and sensitive fields', () => {
      const sample = [
        'key=AIzaSyFakeKey1234567890ABCDEF',
        'Authorization: Bearer super-secret-token.abc',
        'Authorization: Basic dXNlcjpwYXNzd29yZDEyMw==',
        'oauth=ya29.a0AfH6SMFakeOAuthToken12345',
        'gh=ghp_1234567890abcdefghijklmnopqrstuv',
        'aws=AKIA1234567890ABCDEF',
        'slack=xoxb-1234567890-abcdef',
        'jwt=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.signature123',
        'openai=sk-1234567890abcdefghij',
        'sb=sb_secret_abcdef123456',
        'password=myPlainPassword! client_secret: topSecretValue service_account=sa-blob',
        '{"private_key":"-----BEGIN PRIVATE KEY-----\\nABC\\n-----END PRIVATE KEY-----","refresh_token":"rt_hidden_999"}',
      ].join(' | ');

      const redacted = redactSensitiveText(sample, 1200);
      expect(redacted).not.toContain('AIzaSyFakeKey1234567890ABCDEF');
      expect(redacted).not.toContain('super-secret-token.abc');
      expect(redacted).not.toContain('dXNlcjpwYXNzd29yZDEyMw==');
      expect(redacted).not.toContain('ya29.a0AfH6SMFakeOAuthToken12345');
      expect(redacted).not.toContain('ghp_1234567890abcdefghijklmnopqrstuv');
      expect(redacted).not.toContain('AKIA1234567890ABCDEF');
      expect(redacted).not.toContain('xoxb-1234567890-abcdef');
      expect(redacted).not.toContain('eyJhbGciOiJIUzI1NiJ9');
      expect(redacted).not.toContain('sk-1234567890abcdefghij');
      expect(redacted).not.toContain('sb_secret_abcdef123456');
      expect(redacted).not.toContain('myPlainPassword');
      expect(redacted).not.toContain('topSecretValue');
      expect(redacted).not.toContain('sa-blob');
      expect(redacted).not.toContain('rt_hidden_999');
      expect(redacted).not.toContain('BEGIN PRIVATE KEY');
    });

    it('sanitizes legacy persisted toolExecutions in getConversationOwned without leaking raw data or thought', async () => {
      const legacyEntry = {
        toolName: 'get_weather_data',
        args: { orchardId: BLOCK_ID, api_key: 'AIzaSyLegacySecret12345' },
        ok: true,
        status: 'SUCCESS',
        sourceLabel: 'Data Cuaca Terkini',
        durationMs: 88,
        thought: 'INTERNAL_CHAIN_OF_THOUGHT_MUST_NOT_LEAK',
        data: {
          available: true,
          source: 'open-meteo',
          locationName: 'Kebun Jeruk B',
          timezone: 'Asia/Jakarta',
          fetchedAt: '2026-12-29T02:00:00.000Z',
          serviceAccount: 'SHOULD_BE_STRIPPED',
          current: { temperatureC: 28, precipitationMm: 2 },
        },
      };

      const sanitized = sanitizePersistedToolExecution(legacyEntry);
      expect(sanitized).not.toBeNull();
      expect('data' in (sanitized as object)).toBe(false);
      expect('thought' in (sanitized as object)).toBe(false);
      expect(sanitized?.args.api_key).toBe('[REDACTED]');
      expect(sanitized?.resultSummary).toContain('open-meteo');
      expect(sanitized?.resultSummary).toContain('28 °C');
      expect(sanitized?.resultSummary).toContain('2 mm');
      expect(JSON.stringify(sanitized)).not.toContain('INTERNAL_CHAIN_OF_THOUGHT');
      expect(JSON.stringify(sanitized)).not.toContain('SHOULD_BE_STRIPPED');
      expect(JSON.stringify(sanitized)).not.toContain('AIzaSyLegacySecret12345');

      const persistence = {
        getConversationById: jest.fn(async () => ({
          id: 'conv-legacy-1',
          ownerId: OWNER_A,
          title: 'Riwayat Lama',
          context: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          messages: [
            {
              id: 'msg-1',
              conversationId: 'conv-legacy-1',
              role: 'ASSISTANT',
              content: 'Ini hasil cuaca.',
              metadata: { toolExecutions: [legacyEntry] },
              createdAt: new Date(),
            },
          ],
        })),
      } as unknown as ConversationPersistencePort;

      const chatService = new GeminiChatService(
        persistence,
        {} as ConversationMemoryService,
        {} as AgentOrchestratorService,
      );
      const conv = await chatService.getConversationOwned(OWNER_A, 'conv-legacy-1');
      const serialized = JSON.stringify(conv);
      expect(serialized).not.toContain('INTERNAL_CHAIN_OF_THOUGHT');
      expect(serialized).not.toContain('SHOULD_BE_STRIPPED');
      expect(serialized).not.toContain('AIzaSyLegacySecret12345');
      expect(serialized).toContain('resultSummary');
    });

    it('masks sensitive keys in tool args and strips raw exec.data from public evidence', () => {
      const rawExec: ToolExecutionResult = {
        toolName: 'get_weather_data',
        args: {
          orchardId: BLOCK_ID,
          apiKey: 'AIzaSyDoNotLeak1234567890',
          authorization: 'Bearer secret-bearer',
          nested: { password: 'pw123', serviceAccount: 'sa-json' },
        },
        ok: true,
        status: 'SUCCESS',
        ownerModule: 'YOSEF',
        integrationStatus: 'INTEGRATED_BRIDGE',
        sourceLabel: 'Data Cuaca Terkini',
        durationMs: 120,
        data: {
          available: true,
          source: 'open-meteo',
          locationName: 'Kebun Jeruk A',
          timezone: 'Asia/Jakarta',
          secretInternalField: 'MUST_NOT_APPEAR_AIzaSyInternalSecret999',
          current: {
            time: '2026-12-29T09:00',
            conditionLabel: 'Berawan sebagian',
            temperatureC: 27,
            relativeHumidityPct: 74,
            precipitationMm: 0,
            windSpeedKmh: 8,
          },
        },
      };

      const safeArgs = sanitizeToolArgs(rawExec.args) as Record<string, unknown>;
      expect(safeArgs.orchardId).toBe(BLOCK_ID);
      expect(safeArgs.apiKey).toBe('[REDACTED]');
      expect(safeArgs.authorization).toBe('[REDACTED]');
      expect((safeArgs.nested as Record<string, unknown>).password).toBe('[REDACTED]');
      expect((safeArgs.nested as Record<string, unknown>).serviceAccount).toBe('[REDACTED]');

      const evidence = toPublicToolExecutionEvidence(rawExec);
      expect('data' in evidence).toBe(false);
      expect(evidence.resultSummary).toContain('open-meteo');
      expect(evidence.resultSummary).toContain('27 °C');
      expect(evidence.resultSummary).toContain('74%');
      expect(evidence.resultSummary).toContain('0 mm');
      expect(evidence.resultSummary).toContain('8 km/jam');
      expect(evidence.resultSummary).toContain('Asia/Jakarta');
      expect(JSON.stringify(evidence)).not.toContain('MUST_NOT_APPEAR');
      expect(JSON.stringify(evidence)).not.toContain('AIzaSy');
      expect(JSON.stringify(evidence)).not.toContain('secret-bearer');
      expect(JSON.stringify(evidence)).not.toContain('pw123');
    });

    it('builds safe human-readable summaries for draft revision and approval submission', () => {
      const updSummary = buildToolResultSummary({
        toolName: 'update_draft_work_plan',
        args: { scheduleId: SCHEDULE_ID },
        ok: true,
        status: 'SUCCESS',
        ownerModule: 'YOSEF',
        integrationStatus: 'INTEGRATED',
        sourceLabel: 'Revisi Draft',
        durationMs: 42,
        data: { updatedDraft: { id: SCHEDULE_ID, title: 'Siram Blok A1', status: 'DRAFT' } },
      });
      expect(updSummary).toContain('Siram Blok A1');
      expect(updSummary).toContain('DRAFT');
      expect(updSummary).toContain(SCHEDULE_ID);

      const subSummary = buildToolResultSummary({
        toolName: 'submit_for_approval',
        args: { scheduleId: SCHEDULE_ID },
        ok: true,
        status: 'SUCCESS',
        ownerModule: 'YOSEF',
        integrationStatus: 'INTEGRATED',
        sourceLabel: 'Pengajuan Persetujuan',
        durationMs: 31,
        data: { scheduleId: SCHEDULE_ID, status: 'PENDING_APPROVAL' },
      });
      expect(subSummary).toContain('PENDING_APPROVAL');
      expect(subSummary).toContain(SCHEDULE_ID);
    });

    it('builds informative honest summaries for care rules, disease prediction, and recommendation lifecycle tools', () => {
      const careSummary = buildToolResultSummary({
        toolName: 'get_care_rules',
        args: { orchardId: BLOCK_ID },
        ok: true,
        status: 'SUCCESS',
        ownerModule: 'YOSEF',
        integrationStatus: 'INTEGRATED',
        sourceLabel: 'Aturan Pengairan & Pemupukan',
        durationMs: 25,
        data: {
          query: { collection: 'care_rules', cropType: 'CITRUS', type: 'IRRIGATION' },
          count: 2,
          rules: [{ id: 'r1', isSimulation: true }],
        },
      });
      expect(careSummary).toContain('2 aturan perawatan dibaca');
      expect(careSummary).toContain('CITRUS');
      expect(careSummary).toContain('IRRIGATION');
      expect(careSummary).toContain('[data contoh]');
      expect(careSummary).not.toBe('Eksekusi berhasil.');

      const predSummary = buildToolResultSummary({
        toolName: 'prediksi_penyakit',
        args: { orchardId: BLOCK_ID },
        ok: true,
        status: 'SUCCESS',
        ownerModule: 'YOSEF',
        integrationStatus: 'INTEGRATED',
        sourceLabel: 'Model Penyakit Jeruk (LoRA)',
        durationMs: 120,
        data: {
          result: {
            status: 'kandidat',
            kandidat: [{ id: 'greasy_spot', nama: 'Greasy Spot' }],
          },
        },
      });
      expect(predSummary).toContain('1 kandidat awal');
      expect(predSummary).toContain('Greasy Spot');
      expect(predSummary).toContain('perlu konfirmasi');

      const predFailed = buildToolResultSummary({
        toolName: 'prediksi_penyakit',
        args: { orchardId: BLOCK_ID },
        ok: false,
        status: 'ERROR',
        ownerModule: 'YOSEF',
        integrationStatus: 'INTEGRATED',
        sourceLabel: 'Model Penyakit Jeruk (LoRA)',
        durationMs: 5,
        error: 'Model prediksi penyakit belum tersedia.',
      });
      expect(predFailed).toContain('Gagal:');
      expect(predFailed).toContain('belum tersedia');

      const saveSummary = buildToolResultSummary({
        toolName: 'save_recommendation',
        args: { orchardId: BLOCK_ID },
        ok: true,
        status: 'SUCCESS',
        ownerModule: 'YOSEF',
        integrationStatus: 'INTEGRATED',
        sourceLabel: 'Riwayat Rekomendasi Awal',
        durationMs: 40,
        data: {
          sessionId: 'sess-123',
          status: 'WAITING_FEEDBACK',
          replayed: false,
          diseasePredictionStatus: 'skipped',
        },
      });
      expect(saveSummary).toContain('WAITING_FEEDBACK');
      expect(saveSummary).toContain('sess-123');
      expect(saveSummary).toContain('model penyakit belum aktif/dilewati');

      const finSummary = buildToolResultSummary({
        toolName: 'finalize_recommendation',
        args: { orchardId: BLOCK_ID },
        ok: true,
        status: 'SUCCESS',
        ownerModule: 'YOSEF',
        integrationStatus: 'INTEGRATED',
        sourceLabel: 'Riwayat Rekomendasi Akhir',
        durationMs: 35,
        data: {
          sessionId: 'sess-123',
          status: 'COMPLETED',
          feedbackType: 'CORRECTION',
          replayed: true,
        },
      });
      expect(finSummary).toContain('COMPLETED');
      expect(finSummary).toContain('CORRECTION');
      expect(finSummary).toContain('idempoten');
      expect(finSummary).toContain('sess-123');
    });
  });

  describe('3. Weather Instructions & Tool Description Distinction', () => {
    it('distinguishes Open-Meteo weather, soil moisture, Firestore coordinates, and AI inference', async () => {
      let capturedInstruction = '';
      const gemini = {
        generateChatTurnWithMeta: jest.fn(async ({ systemInstruction }: { systemInstruction: string }) => {
          capturedInstruction = systemInstruction;
          return { model: 'gemini-3.5-flash-lite', response: { text: 'OK', functionCalls: [] } };
        }),
      } as unknown as GeminiService;

      const legacy = { executeTool: jest.fn() } as unknown as FunctionCallingService;
      const registry = new ToolRegistryService(legacy);
      const weatherDecl = registry
        .getFunctionDeclarations()
        .find((d) => d.name === 'get_weather_data');
      expect(weatherDecl?.description).toContain('Open-Meteo');
      expect(weatherDecl?.description).toContain('BUKAN pengukuran kelembapan tanah aktual');
      expect(weatherDecl?.description).toContain('kebutuhan penyiraman');
      const orchardParam = (
        weatherDecl?.parameters?.properties as Record<string, { description?: string }>
      )?.orchardId;
      expect(orchardParam?.description).toContain('Firestore');
      expect(orchardParam?.description).not.toContain('hanya bila diminta secara eksplisit');

      const config = new AiConfigService({
        get: jest.fn((key: string) =>
          ({ GEMINI_MODEL: 'gemini-3.5-flash-lite', AI_MAX_TOOL_ITERATIONS: '3' })[key],
        ),
      } as unknown as ConfigService);

      const orchestrator = new AgentOrchestratorService(gemini, legacy, config, registry);
      await orchestrator.runChatTurn({
        ownerId: OWNER_A,
        history: [],
        userMessage: 'Apakah kebun jeruk saya perlu disiram?',
      });

      expect(capturedInstruction).toContain('Data kebun, koordinat, & kode wilayah ADM4 dari Firestore');
      expect(capturedInstruction).toContain('Data cuaca & prakiraan dari backend multi-provider BMKG dan/atau Open-Meteo');
      expect(capturedInstruction).toContain('Kondisi tanah aktual di lapangan');
      expect(capturedInstruction).toContain('BUKAN bukti langsung kelembapan tanah aktual');
      expect(capturedInstruction).toContain('prakiraan hujan tidak otomatis berarti tanah sudah basah');
      expect(capturedInstruction).toContain('°C, %, mm, km/jam');
    });

    it('includes fetchedAt fallback in weather summary when current.time is absent', () => {
      const summary = buildToolResultSummary({
        toolName: 'get_weather_data',
        args: { orchardId: BLOCK_ID },
        ok: true,
        status: 'SUCCESS',
        ownerModule: 'YOSEF',
        integrationStatus: 'INTEGRATED_BRIDGE',
        sourceLabel: 'Data Cuaca Terkini',
        durationMs: 70,
        data: {
          available: true,
          source: 'open-meteo',
          locationName: 'Kebun Jeruk C',
          timezone: 'Asia/Jakarta',
          fetchedAt: '2026-12-29T02:15:00Z',
          current: { temperatureC: 26, precipitationMm: 0 },
        },
      });
      expect(summary).toContain('open-meteo');
      expect(summary).toContain('diambil 2026-12-29T02:15:00Z');
      expect(summary).toContain('Asia/Jakarta');
      expect(summary).toContain('26 °C');
    });
  });
});

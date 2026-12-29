import { ConflictException, ForbiddenException } from '@nestjs/common';
import type { WorkSchedule } from '../database/firestore/entities';
import {
  AgentOrchestratorService,
  detectWeatherFieldConflicts,
  hasAffirmativeDataSaveClaim,
} from './agent-orchestrator.service';
import { AiConfigService } from './ai.config';
import { ConversationMemoryService } from './conversation-memory.service';
import { FunctionCallingService } from './function-calling.service';
import { GeminiService } from './gemini.service';
import { TaskPlannerService } from './task-planner.service';
import {
  type EditWorkPlanAtomicOptions,
  executeGuardedDraftRevision,
} from './tools/draft-revision-guard';

function makeSchedule(overrides: Partial<WorkSchedule> = {}): WorkSchedule {
  return {
    id: 'sched-1',
    ownerId: 'owner-1',
    blockId: 'blk-1',
    inventoryItemId: null,
    doseRuleId: null,
    title: 'Penyiraman Sore Blok A1',
    workType: 'OTHER_CARE',
    scheduledAt: new Date('2026-12-29T09:00:00Z'),
    plannedQuantity: null,
    plannedUnit: null,
    recommendationReason: 'Cek kebutuhan air.',
    limitations: null,
    weatherContext: null,
    generatedByAi: true,
    status: 'DRAFT',
    isSimulation: false,
    createdAt: new Date('2026-12-29T07:00:00Z'),
    updatedAt: new Date('2026-12-29T07:00:00Z'),
    ...overrides,
  };
}

describe('Final Integration Hardening (Putra Scope)', () => {
  describe('detectWeatherFieldConflicts', () => {
    const rainyWeather = {
      source: 'open-meteo',
      locationName: 'Batu, Malang',
      temperatureC: 23.1,
      relativeHumidityPct: 98,
      precipitationMm: 2.38,
      conditionLabel: 'Badai petir',
      observedAt: '2026-12-29 14:00',
      timezone: 'Asia/Jakarta',
      recordedAt: '2026-12-29T07:00:00Z',
    };

    it('flags both WEATHER_CLAIM_MISMATCH and RAIN_VS_DRY_SOIL when farmer says cuaca panas & tanah kering during thunderstorm', () => {
      const conflicts = detectWeatherFieldConflicts({
        weather: rainyWeather,
        userMessage: 'Tolong revisi draft karena cuaca panas dan tanah kering.',
        correctionNote: 'Kondisi tanah saat ini kering.',
      });

      const kinds = conflicts.map((c) => c.kind);
      expect(kinds).toContain('WEATHER_CLAIM_MISMATCH');
      expect(kinds).toContain('RAIN_VS_DRY_SOIL');
      expect(conflicts.some((c) => c.summary.includes('open-meteo'))).toBe(true);
      expect(conflicts.some((c) => c.summary.includes('23.1 °C'))).toBe(true);
    });

    it('returns no conflicts when weather is clear and dry', () => {
      const conflicts = detectWeatherFieldConflicts({
        weather: {
          ...rainyWeather,
          temperatureC: 31,
          relativeHumidityPct: 60,
          precipitationMm: 0,
          conditionLabel: 'Cerah berawan',
        },
        userMessage: 'Tolong revisi draft karena cuaca panas dan tanah kering.',
      });

      expect(conflicts).toHaveLength(0);
    });

    it('returns no conflicts when no weather observation is recorded', () => {
      expect(
        detectWeatherFieldConflicts({
          weather: null,
          userMessage: 'Tolong revisi draft karena cuaca panas.',
        }),
      ).toHaveLength(0);
    });

    it('does not falsely flag a draft revision mentioning Blok as a master-data mutation claim', () => {
      expect(
        hasAffirmativeDataSaveClaim(
          'Draft rencana kerja untuk **Blok Jeruk Keprok A1** telah berhasil diperbarui tanpa membuat draft baru.',
        ),
      ).toBe(false);
      expect(
        hasAffirmativeDataSaveClaim(
          'Blok Jeruk Keprok A1 telah berhasil diperbarui di database.',
        ),
      ).toBe(true);
    });
  });

  describe('ConversationMemoryService weather observation persistence', () => {
    it('stores lastWeatherObservation from get_weather_data and preserves it in prompt context', () => {
      const memory = new ConversationMemoryService();
      const empty = memory.createEmptyContext();

      const afterWeather = memory.applyTurnResults(
        empty,
        [
          {
            toolName: 'get_weather_data',
            args: {},
            ok: true,
            status: 'SUCCESS',
            ownerModule: 'YOSEF',
            integrationStatus: 'INTEGRATED_BRIDGE',
            sourceLabel: 'Data Cuaca Terkini',
            durationMs: 120,
            data: {
              available: true,
              source: 'open-meteo',
              locationName: 'Batu, Malang',
              timezone: 'Asia/Jakarta',
              current: {
                time: '2026-12-29T14:00',
                temperatureC: 23.1,
                relativeHumidityPct: 98,
                precipitationMm: 2.38,
                conditionLabel: 'Badai petir',
              },
            },
          },
        ],
        'Saat ini sedang hujan badai petir.',
        [],
      );

      expect(afterWeather.lastWeatherObservation).toMatchObject({
        source: 'open-meteo',
        locationName: 'Batu, Malang',
        temperatureC: 23.1,
        precipitationMm: 2.38,
        conditionLabel: 'Badai petir',
      });

      // Subsequent turn without weather call keeps previous observation intact
      const afterFollowUp = memory.applyTurnResults(
        afterWeather,
        [],
        'Draft telah diperbarui.',
        [],
      );
      expect(afterFollowUp.lastWeatherObservation?.conditionLabel).toBe('Badai petir');

      const promptBlock = memory.formatContextForPrompt(afterFollowUp);
      expect(promptBlock).toContain('Cuaca terakhir dari API (open-meteo)');
      expect(promptBlock).toContain('Badai petir');
      expect(promptBlock).toContain('23.1 °C');
      expect(promptBlock).toContain('hujan 2.38 mm');
    });
  });

  describe('AgentOrchestratorService weather conflict guard', () => {
    const buildOrchestrator = (replyText: string) => {
      const geminiService = {
        generateChatTurnWithMeta: jest.fn().mockResolvedValue({
          response: { functionCalls: [], text: replyText },
          model: 'gemini-3.5-flash-lite',
        }),
      } as unknown as GeminiService;
      const aiConfig = {
        getMaxToolIterations: () => 4,
        getMaxToolCallsPerTurn: () => 8,
        getToolTimeoutMs: () => 5000,
        getTurnTimeoutMs: () => 15000,
        getModel: () => 'gemini-3.5-flash-lite',
      } as unknown as AiConfigService;
      const fcService = {
        getToolDeclarations: () => [],
      } as unknown as FunctionCallingService;
      const memory = new ConversationMemoryService();
      const planner = new TaskPlannerService();

      return new AgentOrchestratorService(
        geminiService,
        fcService,
        aiConfig,
        undefined,
        planner,
        memory,
      );
    };

    const rainyContext = {
      ...new ConversationMemoryService().createEmptyContext(),
      lastWeatherObservation: {
        source: 'open-meteo',
        locationName: 'Batu, Malang',
        temperatureC: 23.1,
        relativeHumidityPct: 98,
        precipitationMm: 2.38,
        conditionLabel: 'Badai petir',
        observedAt: '2026-12-29T14:00',
        timezone: 'Asia/Jakarta',
        recordedAt: '2026-12-29T07:00:00Z',
      },
    };

    it('prepends discrepancy banner when reply echoes cuaca panas without acknowledging Open-Meteo conflict', async () => {
      const orchestrator = buildOrchestrator(
        'Judul draft sudah diubah menyesuaikan dengan kondisi cuaca panas di lapangan.',
      );

      const output = await orchestrator.runChatTurn({
        ownerId: 'owner-1',
        history: [],
        userMessage: 'Revisi judul draft karena cuaca panas.',
        context: rainyContext,
      });

      expect(output.replyText).toContain('**Catatan Perbedaan Data:**');
      expect(output.replyText).toContain('open-meteo');
      expect(output.dataGaps.some((g) => g.includes('perbedaan antara laporan petani'))).toBe(true);
    });

    it('does not duplicate banner when reply already acknowledges the discrepancy honestly', async () => {
      const orchestrator = buildOrchestrator(
        'Meskipun data Open-Meteo mencatat badai petir dan hujan 2,38 mm, laporan Anda menyebut tanah kering sehingga keduanya perlu diverifikasi bersama sebelum penyiraman.',
      );

      const output = await orchestrator.runChatTurn({
        ownerId: 'owner-1',
        history: [],
        userMessage: 'Kondisi tanah saat ini kering.',
        context: rainyContext,
      });

      expect(output.replyText).not.toContain('**Catatan Perbedaan Data:**');
      expect(output.dataGaps.some((g) => g.includes('tanah kering'))).toBe(true);
    });
  });

  describe('executeGuardedDraftRevision atomic editPlan contract readiness', () => {
    it('keeps backward compatibility with 3-arg editPlan and records secondary AI_AGENT audit log', async () => {
      const editPlan = jest.fn(async (_ownerId, _scheduleId, changes) =>
        makeSchedule({ ...changes, status: 'DRAFT' }),
      );
      const appendAuditLog = jest.fn(async () => undefined);

      const res = await executeGuardedDraftRevision(
        {
          getSchedule: async () => makeSchedule({ status: 'PENDING_APPROVAL' }),
          editPlan,
          appendAuditLog,
        },
        {
          ownerId: 'owner-1',
          scheduleId: 'sched-1',
          title: 'Penyiraman Revisi',
          revisionReason: 'Tanah kering di lapangan',
        },
        (raw) => new Date(raw),
      );

      expect(res.updatedDraft.status).toBe('DRAFT');
      expect(editPlan).toHaveBeenCalledTimes(1);
      expect(editPlan.mock.calls[0].length).toBe(3);
      expect(appendAuditLog).toHaveBeenCalledWith(
        'owner-1',
        expect.objectContaining({
          actorType: 'AI_AGENT',
          action: 'REVISE_DRAFT_WORK_PLAN',
          entityId: 'sched-1',
        }),
      );
    });

    it('forwards allowedStatuses, actorType AI_AGENT, and revisionReason when usesAtomicEditPlan is enabled', async () => {
      let capturedOptions: EditWorkPlanAtomicOptions | undefined;
      const editPlan = jest.fn(
        async (_ownerId, _scheduleId, changes, options?: EditWorkPlanAtomicOptions) => {
          capturedOptions = options;
          return makeSchedule({ ...changes, status: 'DRAFT' });
        },
      );
      const appendAuditLog = jest.fn(async () => undefined);

      const res = await executeGuardedDraftRevision(
        {
          getSchedule: async () => makeSchedule({ status: 'PENDING_APPROVAL' }),
          editPlan,
          appendAuditLog,
          usesAtomicEditPlan: true,
        },
        {
          ownerId: 'owner-1',
          scheduleId: 'sched-1',
          title: 'Penyiraman Revisi Atomik',
          revisionReason: 'Penyesuaian observasi lapangan',
        },
        (raw) => new Date(raw),
      );

      expect(res.updatedDraft.status).toBe('DRAFT');
      expect(capturedOptions).toEqual({
        allowedStatuses: ['DRAFT', 'PENDING_APPROVAL'],
        actorType: 'AI_AGENT',
        revisionReason: 'Penyesuaian observasi lapangan',
      });
      // When atomic editPlan handles EDIT_WORK_PLAN with actorType AI_AGENT, skip duplicate secondary log
      expect(appendAuditLog).not.toHaveBeenCalled();
    });

    it.each(['APPROVED', 'REJECTED', 'COMPLETED', 'CANCELLED'] as const)(
      'blocks AI revision of %s schedule without calling editPlan or writing audit log',
      async (status) => {
        const editPlan = jest.fn();
        const appendAuditLog = jest.fn();

        await expect(
          executeGuardedDraftRevision(
            {
              getSchedule: async () => makeSchedule({ status }),
              editPlan,
              appendAuditLog,
              usesAtomicEditPlan: true,
            },
            {
              ownerId: 'owner-1',
              scheduleId: 'sched-1',
              title: 'Coba ubah ilegal',
            },
            (raw) => new Date(raw),
          ),
        ).rejects.toBeInstanceOf(ConflictException);

        expect(editPlan).not.toHaveBeenCalled();
        expect(appendAuditLog).not.toHaveBeenCalled();
      },
    );

    it('rejects cross-owner draft revision before calling editPlan or writing audit log', async () => {
      const editPlan = jest.fn();
      const appendAuditLog = jest.fn();

      await expect(
        executeGuardedDraftRevision(
          {
            getSchedule: async () => makeSchedule({ ownerId: 'other-owner' }),
            editPlan,
            appendAuditLog,
          },
          {
            ownerId: 'owner-1',
            scheduleId: 'sched-1',
            title: 'Akses lintas akun',
          },
          (raw) => new Date(raw),
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);

      expect(editPlan).not.toHaveBeenCalled();
      expect(appendAuditLog).not.toHaveBeenCalled();
    });
  });
});

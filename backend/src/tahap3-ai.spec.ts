import {
  BadRequestException,
  ForbiddenException,
  GatewayTimeoutException,
  HttpException,
  HttpStatus,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  VerificationStatus,
  WorkScheduleStatus,
  WorkType,
} from './generated/prisma/client';
import { AiConfigService } from './ai/ai.config';
import { AiErrorHandler } from './ai/ai-error.handler';
import { AgentOrchestratorService } from './ai/agent-orchestrator.service';
import { FunctionCallingService } from './ai/function-calling.service';
import { GeminiProvider } from './ai/gemini.provider';
import { GeminiService } from './ai/gemini.service';
import { ImageAnalysisService } from './ai/image-analysis.service';
import { SupabaseService } from './common/supabase.service';
import { PrismaService } from './database/prisma.service';
import { WeatherService } from './weather/weather.service';

const makeConfig = (values: Record<string, string | undefined>) =>
  ({
    get: jest.fn((key: string) => values[key]),
  }) as unknown as ConfigService;

describe('Tahap 3 AI Agent, Weather & Supabase Storage Unit Tests', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('AiConfigService summarizes config safely without exposing API key', () => {
    const cfg = new AiConfigService(
      makeConfig({
        GEMINI_API_KEY: 'AIzaTestSecretKey1234567890',
        GEMINI_MODEL: 'gemini-2.5-flash',
        AI_RATE_LIMIT_PER_MINUTE: '10',
      }),
    );

    const summary = cfg.getRuntimeSummary();
    expect(summary.apiKeyConfigured).toBe(true);
    expect(summary.model).toBe('gemini-2.5-flash');
    expect(summary.rateLimitMaxPerMinute).toBe(10);
    expect(JSON.stringify(summary)).not.toContain('AIzaTestSecretKey');
  });

  it('GeminiProvider throws honest ServiceUnavailableException when API key is missing', () => {
    const cfg = new AiConfigService(makeConfig({ GEMINI_API_KEY: '' }));
    const provider = new GeminiProvider(cfg);

    expect(provider.isConfigured()).toBe(false);
    expect(() => provider.getClient()).toThrow(ServiceUnavailableException);
  });

  it('AiErrorHandler maps 429 quota, timeout, 401 invalid key, and 404 model errors', () => {
    const handler = new AiErrorHandler();

    expect(() => handler.handleGeminiError({ status: 429, message: 'Quota exceeded' }, 't')).toThrow(
      HttpException,
    );
    try {
      handler.handleGeminiError({ status: 429, message: 'RESOURCE_EXHAUSTED' }, 't');
    } catch (err) {
      expect((err as HttpException).getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
    }

    const abortErr = new Error('The operation was aborted due to timeout');
    abortErr.name = 'TimeoutError';
    expect(() => handler.handleGeminiError(abortErr, 't')).toThrow(GatewayTimeoutException);

    expect(() => handler.handleGeminiError({ status: 401, message: 'API key not valid' }, 't')).toThrow(
      ServiceUnavailableException,
    );
    expect(() => handler.handleGeminiError({ status: 404, message: 'model not found' }, 't')).toThrow(
      ServiceUnavailableException,
    );
  });

  it('GeminiService.analyzePlantImage parses structured JSON and falls back cleanly on plain text', async () => {
    const cfg = new AiConfigService(
      makeConfig({ GEMINI_API_KEY: 'dummy-key', GEMINI_MODEL: 'gemini-2.5-flash' }),
    );
    const providerMock = {
      isConfigured: () => true,
      generateContent: jest
        .fn()
        .mockResolvedValueOnce({
          text: JSON.stringify({
            suspectedIssue: 'Kemungkinan serangan kutu daun',
            visualSymptoms: ['Daun muda menggulung'],
            possibleCauses: ['Kelembapan tinggi dan tunas baru'],
            followUpAdvice: 'Periksa bagian bawah daun secara langsung.',
            limitations: 'Foto hanya indikasi visual awal.',
          }),
        })
        .mockResolvedValueOnce({
          text: 'Gambar terlalu gelap untuk diidentifikasi.',
        }),
    } as unknown as GeminiProvider;

    const service = new GeminiService(providerMock, cfg, new AiErrorHandler());

    const structured = await service.analyzePlantImage({
      buffer: Buffer.from('fake-img'),
      mimeType: 'image/jpeg',
      cropType: 'CITRUS',
      blockName: 'Blok A',
      orchardName: 'Kebun Utama',
    });
    expect(structured.parsed.suspectedIssue).toContain('Kemungkinan');
    expect(structured.parsed.visualSymptoms).toEqual(['Daun muda menggulung']);

    const fallback = await service.analyzePlantImage({
      buffer: Buffer.from('fake-img'),
      mimeType: 'image/png',
      cropType: 'CITRUS',
      blockName: 'Blok A',
      orchardName: 'Kebun Utama',
    });
    expect(fallback.parsed.suspectedIssue).toContain('format teks bebas');
    expect(fallback.parsed.followUpAdvice).toContain('terlalu gelap');
  });

  it('WeatherService returns needsLocation without guessing coordinates and maps Open-Meteo data', async () => {
    const prismaNoCoords = {
      orchard: {
        findUnique: jest.fn().mockResolvedValue({
          id: '11111111-1111-4111-8111-111111111111',
          ownerId: 'owner-a',
          name: 'Kebun A',
          location: 'Batu',
          latitude: null,
          longitude: null,
        }),
      },
      block: {
        findUnique: jest.fn().mockResolvedValue({
          id: '22222222-2222-4222-8222-222222222222',
          ownerId: 'owner-a',
          orchardId: '11111111-1111-4111-8111-111111111111',
          name: 'Blok A1',
          latitude: -7.8671,
          longitude: 112.5239,
          orchard: {
            id: '11111111-1111-4111-8111-111111111111',
            name: 'Kebun A',
            location: 'Batu',
            latitude: null,
            longitude: null,
          },
        }),
      },
    } as unknown as PrismaService;

    const weather = new WeatherService(prismaNoCoords);

    // Ownership denied
    await expect(
      weather.getForecastForOwner('owner-b', {
        orchardId: '11111111-1111-4111-8111-111111111111',
      }),
    ).rejects.toThrow(ForbiddenException);

    // No coordinates -> needsLocation=true, never fabricates location
    const missing = await weather.getForecastForOwner('owner-a', {
      orchardId: '11111111-1111-4111-8111-111111111111',
    });
    expect(missing.available).toBe(false);
    expect(missing.needsLocation).toBe(true);
    expect(missing.coordinates).toBeNull();

    // Mock Open-Meteo fetch for valid coordinates
    jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({
        timezone: 'Asia/Jakarta',
        current: {
          time: '2026-12-20T10:00',
          temperature_2m: 26.5,
          precipitation: 0,
          rain: 0,
          wind_speed_10m: 8.2,
        },
        daily: {
          time: ['2026-12-20'],
          temperature_2m_min: [20],
          temperature_2m_max: [29],
          precipitation_sum: [1.5],
          precipitation_probability_max: [30],
          wind_speed_10m_max: [12],
        },
        hourly: {
          time: ['2026-12-20T10:00'],
          temperature_2m: [26.5],
          precipitation_probability: [20],
          precipitation: [0],
          wind_speed_10m: [8.2],
        },
      }),
    } as Response);

    const live = await weather.getForecastForOwner('owner-a', {
      blockId: '22222222-2222-4222-8222-222222222222',
    });
    expect(live.available).toBe(true);
    expect(live.source).toBe('open-meteo');
    expect(live.current?.temperatureC).toBe(26.5);
    expect(live.daily).toHaveLength(1);
  });

  it('FunctionCallingService blocks disallowed tools, unverified dose rules, and creates DRAFT plans only', async () => {
    const blockId = '22222222-2222-4222-8222-222222222222';
    const simRuleId = '33333333-3333-4333-8333-333333333333';
    const verifiedRuleId = '44444444-4444-4444-8444-444444444444';

    const workScheduleCreate = jest.fn().mockImplementation(async ({ data }) => ({
      id: '55555555-5555-4555-8555-555555555555',
      ...data,
    }));
    const auditLogCreate = jest.fn().mockResolvedValue({ id: 'audit-1' });
    const inventoryUpdate = jest.fn();

    const prismaMock = {
      block: {
        findUnique: jest.fn().mockResolvedValue({
          id: blockId,
          ownerId: 'owner-a',
          name: 'Blok A1',
          cropType: 'CITRUS',
          orchard: { name: 'Kebun Jeruk' },
        }),
      },
      doseRule: {
        findUnique: jest.fn().mockImplementation(async ({ where }: { where: { id: string } }) => {
          if (where.id === simRuleId) {
            return {
              id: simRuleId,
              ownerId: 'owner-a',
              verificationStatus: VerificationStatus.SIMULATION_ONLY,
              isSimulation: true,
            };
          }
          return {
            id: verifiedRuleId,
            ownerId: 'owner-a',
            verificationStatus: VerificationStatus.VERIFIED,
            isSimulation: false,
          };
        }),
        findMany: jest.fn().mockResolvedValue([
          {
            id: verifiedRuleId,
            productName: 'Produk Resmi',
            targetPestOrDisease: 'Kutu daun',
            activeIngredient: 'Abamektin',
            verificationStatus: VerificationStatus.VERIFIED,
            isSimulation: false,
          },
        ]),
      },
      workSchedule: {
        create: workScheduleCreate,
      },
      auditLog: {
        create: auditLogCreate,
      },
      inventoryItem: {
        update: inventoryUpdate,
      },
    } as unknown as PrismaService;

    const weatherMock = {
      getForecastForOwner: jest.fn().mockResolvedValue({ available: false, needsLocation: true }),
    } as unknown as WeatherService;

    const fc = new FunctionCallingService(prismaMock, weatherMock);

    // Disallowed tool
    const unknown = await fc.executeTool('owner-a', 'approve_and_deduct_stock', {});
    expect(unknown.ok).toBe(false);
    expect(unknown.error).toContain('tidak diizinkan');

    // Cross-owner block rejected
    const forbidden = await fc.executeTool('owner-b', 'create_draft_work_plan', {
      blockId,
      title: 'Inspeksi ilegal',
      workType: WorkType.INSPECTION,
      scheduledAt: '2026-12-25T08:00:00Z',
      recommendationReason: 'Coba akses lintas akun',
    });
    expect(forbidden.ok).toBe(false);

    // Simulation dose rule rejected
    const badRule = await fc.executeTool('owner-a', 'create_draft_work_plan', {
      blockId,
      title: 'Semprot uji',
      workType: WorkType.SPRAYING,
      scheduledAt: '2026-12-25T08:00:00Z',
      doseRuleId: simRuleId,
      recommendationReason: 'Coba pakai aturan simulasi',
    });
    expect(badRule.ok).toBe(false);
    expect(badRule.error).toContain('simulasi');

    // Valid draft plan created strictly as DRAFT without touching stock
    const created = await fc.executeTool('owner-a', 'create_draft_work_plan', {
      blockId,
      title: 'Inspeksi rutin Blok A1',
      workType: WorkType.INSPECTION,
      scheduledAt: '2026-12-25T08:00:00Z',
      doseRuleId: verifiedRuleId,
      recommendationReason: 'Berdasarkan histori pengamatan dan jadwal pemeriksaan.',
    });
    expect(created.ok).toBe(true);
    expect(workScheduleCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: WorkScheduleStatus.DRAFT,
          generatedByAi: true,
          isSimulation: false,
        }),
      }),
    );
    expect(auditLogCreate).toHaveBeenCalledTimes(1);
    expect(inventoryUpdate).not.toHaveBeenCalled();

    // Verified dose rules query enforces VERIFIED & non-simulation
    const rules = await fc.executeTool('owner-a', 'get_verified_dose_rules', { search: 'kutu' });
    expect(rules.ok).toBe(true);
    expect(prismaMock.doseRule.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          ownerId: 'owner-a',
          verificationStatus: VerificationStatus.VERIFIED,
          isSimulation: false,
        }),
      }),
    );
  });

  it('AgentOrchestratorService runs tool loop, preserves call id, collects drafts, and enforces rate limit', async () => {
    const geminiMock = {
      generateChatTurn: jest
        .fn()
        .mockResolvedValueOnce({
          functionCalls: [
            {
              id: 'call-1',
              name: 'get_orchard_data',
              args: {},
            },
          ],
          candidates: [
            {
              content: {
                role: 'model',
                parts: [{ functionCall: { id: 'call-1', name: 'get_orchard_data', args: {} } }],
              },
            },
          ],
        })
        .mockResolvedValueOnce({
          functionCalls: [],
          text: 'Ditemukan 1 kebun jeruk aktif.',
        }),
    } as unknown as GeminiService;

    const fcMock = {
      getToolDeclarations: () => [],
      executeTool: jest.fn().mockResolvedValue({
        toolName: 'get_orchard_data',
        args: {},
        ok: true,
        data: { count: 1, orchards: [{ name: 'Kebun Jeruk' }] },
      }),
    } as unknown as FunctionCallingService;

    const cfg = new AiConfigService(
      makeConfig({ GEMINI_MODEL: 'gemini-2.5-flash', AI_RATE_LIMIT_PER_MINUTE: '2' }),
    );
    const orchestrator = new AgentOrchestratorService(geminiMock, fcMock, cfg);

    const turn = await orchestrator.runChatTurn({
      ownerId: 'owner-a',
      history: [],
      userMessage: 'Tampilkan kebun saya',
    });

    expect(turn.replyText).toContain('1 kebun jeruk');
    expect(turn.toolExecutions).toHaveLength(1);
    expect(turn.iterationsUsed).toBe(2);

    const secondCallArg = (geminiMock.generateChatTurn as jest.Mock).mock.calls[1][0];
    const lastPart = secondCallArg.contents[secondCallArg.contents.length - 1].parts[0];
    expect(lastPart.functionResponse.id).toBe('call-1');

    // Rate limit enforcement
    orchestrator.enforceRateLimit('owner-rate');
    orchestrator.enforceRateLimit('owner-rate');
    expect(() => orchestrator.enforceRateLimit('owner-rate')).toThrow(HttpException);
  });

  it('ImageAnalysisService validates MIME/ownership, checks Gemini config before upload, and cleans up on failure', async () => {
    const blockId = '22222222-2222-4222-8222-222222222222';
    const prismaMock = {
      block: {
        findUnique: jest.fn().mockResolvedValue({
          id: blockId,
          ownerId: 'owner-a',
          name: 'Blok A1',
          cropType: 'CITRUS',
          orchard: { name: 'Kebun Utama' },
        }),
      },
      detection: { create: jest.fn() },
      auditLog: { create: jest.fn() },
    } as unknown as PrismaService;

    const supabaseMock = {
      uploadPrivateObject: jest.fn().mockResolvedValue({
        storagePath: 'owner-a/block/file.jpg',
        bucket: 'plant-detections',
      }),
      deletePrivateObject: jest.fn().mockResolvedValue(undefined),
      createSignedUrl: jest.fn().mockResolvedValue('https://signed.example/img'),
    } as unknown as SupabaseService;

    const geminiMock = {
      isConfigured: jest.fn().mockReturnValue(false),
      analyzePlantImage: jest.fn(),
    } as unknown as GeminiService;

    const orchMock = {
      enforceRateLimit: jest.fn(),
    } as unknown as AgentOrchestratorService;

    const imgService = new ImageAnalysisService(prismaMock, supabaseMock, geminiMock, orchMock);

    // Invalid mime
    await expect(
      imgService.analyzeAndSaveDetection('owner-a', {
        blockId,
        file: { mimetype: 'application/pdf', size: 100, buffer: Buffer.from('x'), originalname: 'a.pdf' },
      }),
    ).rejects.toThrow(BadRequestException);

    // Gemini unconfigured -> fails BEFORE uploading to Supabase Storage
    await expect(
      imgService.analyzeAndSaveDetection('owner-a', {
        blockId,
        file: { mimetype: 'image/jpg', size: 100, buffer: Buffer.from('x'), originalname: 'a.jpg' },
      }),
    ).rejects.toThrow(ServiceUnavailableException);
    expect(supabaseMock.uploadPrivateObject).not.toHaveBeenCalled();

    // Gemini fails after upload -> triggers best-effort delete cleanup
    (geminiMock.isConfigured as jest.Mock).mockReturnValue(true);
    (geminiMock.analyzePlantImage as jest.Mock).mockRejectedValueOnce(new Error('Gemini down'));
    await expect(
      imgService.analyzeAndSaveDetection('owner-a', {
        blockId,
        file: { mimetype: 'image/jpg', size: 100, buffer: Buffer.from('x'), originalname: 'a.jpg' },
      }),
    ).rejects.toThrow('Gemini down');
    expect(supabaseMock.uploadPrivateObject).toHaveBeenCalledWith(
      expect.objectContaining({ mimeType: 'image/jpeg' }),
    );
    expect(supabaseMock.deletePrivateObject).toHaveBeenCalledWith(
      'owner-a/block/file.jpg',
      'owner-a',
    );
  });

  it('SupabaseService honestly reports unconfigured storage when secret key is missing', async () => {
    const svc = new SupabaseService(
      makeConfig({
        SUPABASE_URL: 'https://example.supabase.co',
        SUPABASE_SECRET_KEY: '',
        SUPABASE_SERVICE_ROLE_KEY: '',
      }),
    );

    expect(svc.isStorageConfigured()).toBe(false);
    expect(svc.getStatus().hasServiceRole).toBe(false);
    await expect(
      svc.uploadPrivateObject({
        ownerId: 'owner-a',
        blockId: 'block-1',
        buffer: Buffer.from('img'),
        mimeType: 'image/jpeg',
      }),
    ).rejects.toThrow(ServiceUnavailableException);
  });
});

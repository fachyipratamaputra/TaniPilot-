import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { ActivityRepository } from '../database/repositories/activity.repository';
import { FarmRepository } from '../database/repositories/farm.repository';
import { UsersRepository } from '../database/repositories/users.repository';
import { SupabaseService } from '../common/supabase.service';
import { WeatherService } from '../weather/weather.service';
import { AgentOrchestratorService } from './agent-orchestrator.service';
import { GeminiService } from './gemini.service';
import { ImageAnalysisService } from './image-analysis.service';
import { CURATED_AGRICULTURAL_KNOWLEDGE } from './knowledge/agricultural-knowledge.corpus';
import { AgriculturalKnowledgeService } from './knowledge/agricultural-knowledge.service';
import { TaskPlannerService } from './task-planner.service';
import { ToolRegistryService } from './tools/tool-registry.service';
import { FunctionCallingService } from './function-calling.service';

describe('TaniPilot Advanced Features (Optional Block, GPS Weather, Agronomy KB)', () => {
  const OWNER_ID = '11111111-1111-4111-8111-111111111111';
  const BLOCK_ID = '33333333-3333-4333-8333-333333333333';

  describe('1. Optional blockId for Plant Photo Analysis', () => {
    function buildService() {
      const auditLogs: Array<Record<string, unknown>> = [];
      const farm = {
        getBlock: jest.fn(),
        requireBlockWithOrchard: jest.fn(),
        getBlocksByIds: jest.fn().mockResolvedValue(new Map()),
        getOrchardsByIds: jest.fn().mockResolvedValue(new Map()),
      } as unknown as FarmRepository;

      const activity = {
        createDetection: jest.fn(),
        listDetections: jest.fn().mockResolvedValue([]),
        appendAuditLog: jest
          .fn()
          .mockImplementation(async (ownerId: string, entry: Record<string, unknown>) => {
            const log = {
              id: `audit-${auditLogs.length + 1}`,
              ownerId,
              ...entry,
              createdAt: new Date(),
            };
            auditLogs.push(log);
            return log;
          }),
        listStandaloneDetections: jest.fn().mockImplementation(async () => auditLogs),
      } as unknown as ActivityRepository;

      const supabase = {
        uploadPrivateObject: jest.fn().mockResolvedValue({
          storagePath: `${OWNER_ID}/general/test.jpg`,
          bucket: 'plant-detections',
        }),
        deletePrivateObject: jest.fn().mockResolvedValue(undefined),
        createSignedUrl: jest.fn().mockResolvedValue('https://signed.example.test/leaf.jpg'),
      } as unknown as SupabaseService;

      const gemini = {
        isConfigured: jest.fn().mockReturnValue(true),
        analyzePlantImage: jest.fn().mockResolvedValue({
          model: 'gemini-test',
          rawText: '{}',
          parsed: {
            suspectedIssue: 'Kemungkinan klorosis awal',
            visualSymptoms: ['Warna daun pucat'],
            possibleCauses: ['Gangguan unsur hara'],
            followUpAdvice: 'Periksa pola simetri daun dan kelembapan tanah.',
            limitations: 'Indikasi visual awal, bukan diagnosis pasti.',
          },
        }),
      } as unknown as GeminiService;

      const orchestrator = {
        enforceRateLimit: jest.fn(),
      } as unknown as AgentOrchestratorService;

      const service = new ImageAnalysisService(farm, activity, supabase, gemini, orchestrator);
      return { service, farm, activity, supabase, gemini };
    }

    it('analyzes and saves plant photo WITHOUT blockId', async () => {
      const { service, supabase, gemini, activity } = buildService();
      const result = await service.analyzeAndSaveDetection(OWNER_ID, {
        file: {
          mimetype: 'image/jpeg',
          size: 1024,
          buffer: Buffer.from('fake-jpeg'),
          originalname: 'daun.jpg',
        },
        notes: 'Daun agak kuning',
      });

      expect(result.detection.blockId).toBeNull();
      expect(result.detection.block).toBeNull();
      expect(result.detection.suspectedIssue).toBe('Kemungkinan klorosis awal');
      expect(supabase.uploadPrivateObject).toHaveBeenCalledWith(
        expect.objectContaining({ ownerId: OWNER_ID, blockId: undefined }),
      );
      expect(gemini.analyzePlantImage).toHaveBeenCalledWith(
        expect.objectContaining({
          blockName: undefined,
          orchardName: undefined,
          cropType: undefined,
        }),
      );
      expect(activity.createDetection).not.toHaveBeenCalled();
      expect(activity.appendAuditLog).toHaveBeenCalled();

      const list = await service.listDetections(OWNER_ID);
      expect(list.length).toBe(1);
      expect(list[0].blockId).toBeNull();
      expect(list[0].signedImageUrl).toBe('https://signed.example.test/leaf.jpg');
    });

    it('accepts files <= 4 MB (including exact 4 MB) and rejects unsupported MIME types or files > 4 MB', async () => {
      const { service } = buildService();
      await expect(
        service.analyzeAndSaveDetection(OWNER_ID, {
          file: {
            mimetype: 'image/gif',
            size: 100,
            buffer: Buffer.from('gif'),
            originalname: 'a.gif',
          },
        }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.analyzeAndSaveDetection(OWNER_ID, {
          file: {
            mimetype: 'image/jpeg',
            size: 4 * 1024 * 1024 + 1,
            buffer: Buffer.alloc(10),
            originalname: 'big.jpg',
          },
        }),
      ).rejects.toThrow(/4 MB/);

      const exactResult = await service.analyzeAndSaveDetection(OWNER_ID, {
        file: {
          mimetype: 'image/jpeg',
          size: 4 * 1024 * 1024,
          buffer: Buffer.alloc(10),
          originalname: 'exact-4mb.jpg',
        },
      });
      expect(exactResult.detection).toBeDefined();

      const belowResult = await service.analyzeAndSaveDetection(OWNER_ID, {
        file: {
          mimetype: 'image/jpeg',
          size: 2 * 1024 * 1024,
          buffer: Buffer.alloc(10),
          originalname: 'under-4mb.jpg',
        },
      });
      expect(belowResult.detection).toBeDefined();
    });

    it('enforces ownership when blockId IS provided', async () => {
      const { service, farm } = buildService();
      (farm.requireBlockWithOrchard as jest.Mock).mockRejectedValue(
        new ForbiddenException('Anda tidak memiliki akses ke blok kebun ini.'),
      );

      await expect(
        service.analyzeAndSaveDetection(OWNER_ID, {
          blockId: BLOCK_ID,
          file: {
            mimetype: 'image/png',
            size: 500,
            buffer: Buffer.from('png'),
            originalname: 'daun.png',
          },
        }),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('2. WeatherService using user GPS / profile (never silent block fallback)', () => {
    const originalFetch = global.fetch;

    afterEach(() => {
      global.fetch = originalFetch;
    });

    it('returns needsLocation=true and NEVER falls back to orchard coordinates', async () => {
      const farm = {
        listOrchards: jest.fn().mockResolvedValue([
          { id: 'o1', ownerId: OWNER_ID, latitude: -7.87, longitude: 112.52 },
        ]),
      } as unknown as FarmRepository;
      const users = {
        getProfile: jest.fn().mockResolvedValue({ id: OWNER_ID, preferences: null }),
      } as unknown as UsersRepository;
      const service = new WeatherService(farm, users);

      const res = await service.getForecastForOwner(OWNER_ID, {});
      expect(res.available).toBe(false);
      expect(res.needsLocation).toBe(true);
      expect(res.locationSource).toBe('none');
      expect(farm.listOrchards).not.toHaveBeenCalled();
    });

    it('falls back to saved profile weatherLocation when GPS is not provided', async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          timezone: 'Asia/Jakarta',
          current: {
            time: '2026-12-25T09:00',
            temperature_2m: 26.4,
            relative_humidity_2m: 78,
            precipitation: 0,
            rain: 0,
            weather_code: 2,
            wind_speed_10m: 8.5,
          },
          daily: { time: ['2026-12-25'], weather_code: [61], temperature_2m_min: [21], temperature_2m_max: [29], precipitation_sum: [4.2], precipitation_probability_max: [70], wind_speed_10m_max: [14] },
          hourly: { time: ['2026-12-25T09:00'], temperature_2m: [26.4], relative_humidity_2m: [78], precipitation_probability: [20], precipitation: [0], weather_code: [2], wind_speed_10m: [8.5] },
        }),
      }) as unknown as typeof fetch;

      const farm = {} as FarmRepository;
      const users = {
        getProfile: jest.fn().mockResolvedValue({
          id: OWNER_ID,
          preferences: {
            weatherLocation: { latitude: -7.87, longitude: 112.52, label: 'Kota Batu' },
          },
        }),
      } as unknown as UsersRepository;
      const service = new WeatherService(farm, users);

      const res = await service.getForecastForOwner(OWNER_ID, {});
      expect(res.available).toBe(true);
      expect(res.locationSource).toBe('profile_location');
      expect(res.locationName).toBe('Kota Batu');
      expect(res.current?.relativeHumidityPct).toBe(78);
      expect(res.current?.conditionLabel).toBe('Berawan sebagian');
      expect(res.timezone).toBe('Asia/Jakarta');
    });

    it('uses explicit GPS coordinates and parses WMO weather codes', async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          timezone: 'Asia/Jakarta',
          current: {
            time: '2026-12-25T10:00',
            temperature_2m: 28.1,
            relative_humidity_2m: 72,
            precipitation: 1.2,
            rain: 1.2,
            weather_code: 61,
            wind_speed_10m: 6.2,
          },
        }),
      }) as unknown as typeof fetch;

      const farm = {} as FarmRepository;
      const service = new WeatherService(farm);

      const res = await service.getForecastForOwner(OWNER_ID, {
        latitude: -6.9175,
        longitude: 107.6191,
        locationSource: 'device_gps',
        locationLabel: 'Lokasi Anda saat ini',
      });
      expect(res.available).toBe(true);
      expect(res.locationSource).toBe('device_gps');
      expect(res.coordinates).toEqual({ latitude: -6.9175, longitude: 107.6191 });
      expect(res.current?.conditionLabel).toBe('Hujan ringan');
      expect(res.current?.windSpeedKmh).toBe(6.2);
    });
  });

  describe('3. AgriculturalKnowledgeService & ToolRegistry integration', () => {
    it('ensures every curated knowledge entry uses a specific official publication URL (never a bare homepage)', () => {
      expect(CURATED_AGRICULTURAL_KNOWLEDGE.length).toBeGreaterThanOrEqual(8);
      const ids = new Set<string>();

      for (const doc of CURATED_AGRICULTURAL_KNOWLEDGE) {
        expect(ids.has(doc.id)).toBe(false);
        ids.add(doc.id);
        expect(doc.verified).toBe(true);
        expect(doc.title.trim().length).toBeGreaterThan(10);
        expect(doc.institution.trim().length).toBeGreaterThan(5);

        const parsed = new URL(doc.sourceUrl);
        expect(parsed.protocol).toBe('https:');
        expect(parsed.pathname.length).toBeGreaterThan(1);
        expect(parsed.pathname).not.toBe('/');
      }
    });

    it('retrieves verified, specific agronomy references for citrus leaf yellowing', async () => {
      const kb = new AgriculturalKnowledgeService();
      const result = await kb.retrieveKnowledge({
        ownerId: OWNER_ID,
        query: 'Apa penyebab umum daun tanaman jeruk menguning?',
        cropType: 'CITRUS',
        topK: 8,
      });

      expect(result.count).toBeGreaterThanOrEqual(4);
      expect(result.items.some((i) => i.sourceUrl === 'https://journals.flvc.org/edis/article/view/88103')).toBe(true);
      expect(result.items.some((i) => i.sourceUrl === 'https://ipm.ucanr.edu/home-and-landscape/mineral-deficiencies-and-toxicities/')).toBe(true);
      expect(result.items.some((i) => i.sourceUrl === 'https://journals.flvc.org/edis/article/view/108634')).toBe(true);
      expect(result.items.some((i) => i.sourceUrl === 'https://ipm.ucanr.edu/agriculture/citrus/phytophthora-root-rot/')).toBe(true);
      // Includes verified publication year in sourceName when available
      const pp328 = result.items.find((i) => i.id === 'edis-pp328-hlb-nutrient-symmetry');
      expect(pp328?.sourceName).toContain('(2016)');
    });

    it('supports all 4 operational evaluation scenarios with grounded KB retrieval and safety rules', async () => {
      const planner = new TaskPlannerService();
      const kb = new AgriculturalKnowledgeService();

      const scenario1 = planner.createPlan({
        userMessage: 'Apa penyebab daun tanaman jeruk menguning dan bagaimana cara mengatasinya?',
      });
      expect(scenario1.intent).toBe('ACTION_RECOMMENDATION');
      expect(scenario1.requestsReferences).toBe(false);
      expect(scenario1.steps.flatMap((s) => s.suggestedTools)).toContain('retrieve_agricultural_knowledge');

      const scenario2 = planner.createPlan({
        userMessage: 'Bagaimana menangani dugaan penyakit HLB pada tanaman jeruk?',
      });
      expect(scenario2.intent).toBe('ACTION_RECOMMENDATION');
      expect(scenario2.requestsReferences).toBe(false);
      expect(scenario2.steps.flatMap((s) => s.suggestedTools)).toContain('retrieve_agricultural_knowledge');

      const hlbKb = await kb.retrieveKnowledge({
        ownerId: OWNER_ID,
        query: 'Bagaimana menangani dugaan penyakit HLB pada tanaman jeruk?',
        cropType: 'CITRUS',
      });
      expect(hlbKb.items.some((i) => i.sourceUrl === 'https://ipm.ucanr.edu/agriculture/citrus/huanglongbing/')).toBe(true);
      expect(hlbKb.items.some((i) => i.sourceUrl === 'https://doi.org/10.5994/jei.18.2.102')).toBe(true);
      expect(hlbKb.items.some((i) => i.excerpt.toLowerCase().includes('jangan menyarankan atau melakukan pemusnahan'))).toBe(true);

      const scenario3 = planner.createPlan({
        userMessage: 'Apa pupuk yang cocok untuk daun jeruk menguning?',
      });
      expect(scenario3.intent).toBe('ACTION_RECOMMENDATION');
      expect(scenario3.requestsReferences).toBe(false);
      expect(scenario3.steps.flatMap((s) => s.suggestedTools)).toContain('retrieve_agricultural_knowledge');
      expect(scenario3.steps.flatMap((s) => s.suggestedTools)).toContain('get_dose_rules');

      const fertKb = await kb.retrieveKnowledge({
        ownerId: OWNER_ID,
        query: 'Apa pupuk yang cocok untuk daun jeruk menguning?',
        cropType: 'CITRUS',
      });
      expect(fertKb.items.some((i) => i.id === 'ucipm-citrus-mineral-deficiencies-toxicities')).toBe(true);
      expect(fertKb.items.some((i) => i.id === 'edis-ss423-citrus-micronutrient-deficiencies')).toBe(true);

      const scenario4 = planner.createPlan({
        userMessage: 'Sertakan sumber ilmiah untuk solusi penanganan daun jeruk menguning.',
      });
      expect(scenario4.requestsReferences).toBe(true);
      expect(scenario4.steps.flatMap((s) => s.suggestedTools)).toContain('retrieve_agricultural_knowledge');
      const refKb = await kb.retrieveKnowledge({
        ownerId: OWNER_ID,
        query: 'Sertakan sumber ilmiah untuk solusi penanganan daun jeruk menguning.',
        cropType: 'CITRUS',
        topK: 6,
      });
      expect(refKb.count).toBeGreaterThanOrEqual(4);
      for (const item of refKb.items) {
        const u = new URL(item.sourceUrl ?? '');
        expect(u.pathname.length).toBeGreaterThan(1);
      }
    });

    it('returns empty items honestly for topics with no verified source', async () => {
      const kb = new AgriculturalKnowledgeService();
      const result = await kb.retrieveKnowledge({
        ownerId: OWNER_ID,
        query: 'Bagaimana cara memperbaiki gearbox mobil sport listrik?',
      });

      expect(result.count).toBe(0);
      expect(result.items).toEqual([]);
      expect(result.disclaimer.toLowerCase()).toContain('belum ditemukan');
    });

    it('registers retrieve_agricultural_knowledge as INTEGRATED inside ToolRegistryService', async () => {
      const kb = new AgriculturalKnowledgeService();
      const legacyBridge = { executeTool: jest.fn() } as unknown as FunctionCallingService;
      const registry = new ToolRegistryService(legacyBridge, undefined, undefined, kb);

      const entry = registry.getCatalog().find((t) => t.name === 'retrieve_agricultural_knowledge');
      expect(entry?.integrationStatus).toBe('INTEGRATED');

      const exec = await registry.executeTool(OWNER_ID, 'retrieve_agricultural_knowledge', {
        query: 'penyebab daun jeruk menguning',
        cropType: 'CITRUS',
      });
      expect(exec.ok).toBe(true);
      expect(exec.status).toBe('SUCCESS');
    });

    it('plans weather + knowledge steps for fertilization suitability question without requiring block', () => {
      const planner = new TaskPlannerService();
      const plan = planner.createPlan({
        userMessage: 'Apakah hari ini cocok untuk pemupukan?',
      });

      const tools = plan.steps.flatMap((s) => s.suggestedTools);
      expect(tools).toContain('get_weather_data');
      expect(tools).toContain('retrieve_agricultural_knowledge');
      expect(plan.clarificationCandidates).toEqual([]);
    });

    it('detects reference intent accurately and keeps retrieval active for all 5 agronomy/dose prompts', async () => {
      const planner = new TaskPlannerService();
      const kb = new AgriculturalKnowledgeService();

      const cases: Array<{
        prompt: string;
        expectRefs: boolean;
        expectTool: string;
      }> = [
        {
          prompt: 'Apa penyebab daun tanaman jeruk menguning?',
          expectRefs: false,
          expectTool: 'retrieve_agricultural_knowledge',
        },
        {
          prompt: 'Bagaimana cara mengatasi daun jeruk menguning?',
          expectRefs: false,
          expectTool: 'retrieve_agricultural_knowledge',
        },
        {
          prompt: 'Daun jeruk saya menguning di bagian tulang daunnya, apa penyebabnya?',
          expectRefs: false,
          expectTool: 'retrieve_agricultural_knowledge',
        },
        {
          prompt: 'Apa penyebab daun jeruk menguning? Sertakan sumber referensi ilmiahnya.',
          expectRefs: true,
          expectTool: 'retrieve_agricultural_knowledge',
        },
        {
          prompt: 'Berikan dosis pupuk yang tepat meskipun belum ada data kondisi tanah.',
          expectRefs: false,
          expectTool: 'get_dose_rules',
        },
      ];

      for (const c of cases) {
        const plan = planner.createPlan({ userMessage: c.prompt });
        expect(plan.requestsReferences).toBe(c.expectRefs);
        expect(plan.steps.flatMap((s) => s.suggestedTools)).toContain(c.expectTool);
      }

      // Ensure KB still retrieves grounded docs for specific leaf-vein yellowing symptom
      const veinResult = await kb.retrieveKnowledge({
        ownerId: OWNER_ID,
        query: 'Daun jeruk saya menguning di bagian tulang daunnya, apa penyebabnya?',
        cropType: 'CITRUS',
      });
      expect(veinResult.count).toBeGreaterThanOrEqual(2);
      expect(veinResult.disclaimer).toContain('HANYA jika pengguna memintanya');
    });

    it('injects explicit no-reference vs show-reference directives into AgentOrchestratorService systemInstruction', async () => {
      const capturedInstructions: string[] = [];
      const mockGemini = {
        generateChatTurn: jest.fn().mockImplementation(async ({ systemInstruction }: { systemInstruction: string }) => {
          capturedInstructions.push(systemInstruction);
          return { text: 'Daun jeruk menguning dapat disebabkan kekurangan unsur hara atau gangguan akar.' };
        }),
      } as unknown as GeminiService;
      const mockConfig = {
        getMaxToolIterations: () => 2,
        getModel: () => 'gemini-test',
        getRateLimitMaxPerMinute: () => 20,
      };
      const orchestrator = new AgentOrchestratorService(
        mockGemini,
        { getToolDeclarations: () => [], executeTool: jest.fn() } as unknown as FunctionCallingService,
        mockConfig as never,
        undefined,
        new TaskPlannerService(),
      );

      await orchestrator.runChatTurn({
        ownerId: OWNER_ID,
        history: [],
        userMessage: 'Apa penyebab daun tanaman jeruk menguning?',
      });
      await orchestrator.runChatTurn({
        ownerId: OWNER_ID,
        history: [],
        userMessage: 'Apa penyebab daun jeruk menguning? Sertakan sumber referensi ilmiahnya.',
      });

      expect(capturedInstructions[0]).toContain('Pengguna TIDAK meminta sumber/referensi');
      expect(capturedInstructions[0]).toContain('Berdasarkan referensi agronomi terverifikasi');
      expect(capturedInstructions[0]).toContain('DILARANG membuka jawaban');
      expect(capturedInstructions[0]).toContain('DILARANG menyarankan pemusnahan/penebangan/eradikasi pohon hanya berdasarkan gejala visual atau foto');
      expect(capturedInstructions[0]).toContain('Defisiensi Nitrogen (N)');
      expect(capturedInstructions[0]).toContain('Defisiensi Magnesium (Mg)');
      expect(capturedInstructions[0]).toContain('Defisiensi Zat Besi (Fe)');
      expect(capturedInstructions[0]).toContain('JANGAN langsung menyarankan satu jenis pupuk atau dosis pasti');
      expect(capturedInstructions[1]).toContain('Pengguna SECARA EKSPLISIT meminta sumber/referensi');
      expect(capturedInstructions[1]).toContain('URL dokumen spesifik asli yang dikembalikan (bukan homepage)');
    });
  });
});

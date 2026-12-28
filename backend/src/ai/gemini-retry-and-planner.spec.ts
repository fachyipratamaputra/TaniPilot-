import { ConfigService } from '@nestjs/config';
import { HttpStatus, ServiceUnavailableException } from '@nestjs/common';
import { AiConfigService } from './ai.config';
import { AiErrorHandler } from './ai-error.handler';
import {
  ConversationPersistencePort,
  ConversationRecord,
} from './contracts/conversation-persistence.port';
import { AgentOrchestratorService } from './agent-orchestrator.service';
import { ConversationMemoryService } from './conversation-memory.service';
import { GeminiChatService } from './gemini-chat.service';
import { GeminiProvider, isRetryableGeminiError } from './gemini.provider';
import { GeminiService } from './gemini.service';
import { TaskPlannerService } from './task-planner.service';
import { FunctionCallingService } from './function-calling.service';

const makeAiConfig = (overrides: Record<string, string> = {}) =>
  new AiConfigService({
    get: jest.fn((key: string) =>
      ({
        GEMINI_API_KEY: 'test-api-key',
        GEMINI_MODEL: 'gemini-3.5-flash-lite',
        AI_REQUEST_TIMEOUT_MS: '10000',
        ...overrides,
      })[key],
    ),
  } as unknown as ConfigService);

function makeHttpError(status: number, message: string): Error & { status: number } {
  const err = new Error(message) as Error & { status: number };
  err.status = status;
  return err;
}

describe('GeminiProvider Retry, AiErrorHandler, No-Duplicate Chat & Optimized TaskPlanner', () => {
  describe('GeminiProvider transient retry & backoff', () => {
    it('disables stacked SDK retries by configuring retryOptions.attempts = 1', () => {
      const provider = new GeminiProvider(makeAiConfig());
      const client = provider.getClient() as unknown as {
        apiClient?: { clientOptions?: { httpOptions?: { retryOptions?: { attempts?: number } } } };
      };
      expect(client.apiClient?.clientOptions?.httpOptions?.retryOptions?.attempts).toBe(1);
    });

    it('returns normally on first attempt without retrying', async () => {
      const provider = new GeminiProvider(makeAiConfig());
      const sleeps: number[] = [];
      provider.configureRetry({
        maxRetries: 2,
        initialDelayMs: 100,
        maxDelayMs: 500,
        jitterMs: 0,
        sleep: async (ms) => {
          sleeps.push(ms);
        },
      });

      const generateContent = jest.fn().mockResolvedValue({ text: 'Jawaban normal' });
      jest.spyOn(provider, 'getClient').mockReturnValue({
        models: { generateContent },
      } as never);

      const res = await provider.generateContent({ contents: [] });
      expect(res.text).toBe('Jawaban normal');
      expect(generateContent).toHaveBeenCalledTimes(1);
      expect(sleeps).toEqual([]);
    });

    it('retries once on HTTP 503 and succeeds with exponential backoff', async () => {
      const provider = new GeminiProvider(makeAiConfig());
      const sleeps: number[] = [];
      provider.configureRetry({
        maxRetries: 2,
        initialDelayMs: 200,
        maxDelayMs: 2000,
        jitterMs: 0,
        sleep: async (ms) => {
          sleeps.push(ms);
        },
      });

      const generateContent = jest
        .fn()
        .mockRejectedValueOnce(
          makeHttpError(503, 'This model is currently experiencing high demand.'),
        )
        .mockResolvedValueOnce({ text: 'Berhasil setelah retry' });

      jest.spyOn(provider, 'getClient').mockReturnValue({
        models: { generateContent },
      } as never);

      const res = await provider.generateContent({ contents: [] });
      expect(res.text).toBe('Berhasil setelah retry');
      expect(generateContent).toHaveBeenCalledTimes(2);
      expect(sleeps).toEqual([200]);
    });

    it('stops after retry limit on persistent HTTP 503 and maps to friendly message', async () => {
      const provider = new GeminiProvider(makeAiConfig());
      const sleeps: number[] = [];
      provider.configureRetry({
        maxRetries: 2,
        initialDelayMs: 100,
        maxDelayMs: 1000,
        jitterMs: 0,
        sleep: async (ms) => {
          sleeps.push(ms);
        },
      });

      const generateContent = jest
        .fn()
        .mockRejectedValue(
          makeHttpError(503, '{"error":{"code":503,"message":"high demand","status":"UNAVAILABLE"}}'),
        );

      jest.spyOn(provider, 'getClient').mockReturnValue({
        models: { generateContent },
      } as never);

      const gemini = new GeminiService(provider, makeAiConfig(), new AiErrorHandler());
      let thrown: unknown;
      try {
        await gemini.generateChatTurn({
          systemInstruction: 'test',
          contents: [],
          functionDeclarations: [],
        });
      } catch (e) {
        thrown = e;
      }

      // 1 initial + 2 retries = 3 total attempts
      expect(generateContent).toHaveBeenCalledTimes(3);
      expect(sleeps).toEqual([100, 200]);
      expect(thrown).toBeInstanceOf(ServiceUnavailableException);
      const msg = (thrown as ServiceUnavailableException).message;
      expect(msg.toLowerCase()).toContain('sedang sibuk');
      expect(msg).not.toContain('503');
      expect(msg).not.toContain('UNAVAILABLE');
    });

    it('retries on HTTP 429 and returns friendly rate-limit message if exhausted', async () => {
      const provider = new GeminiProvider(makeAiConfig());
      const sleeps: number[] = [];
      provider.configureRetry({
        maxRetries: 2,
        initialDelayMs: 100,
        maxDelayMs: 1000,
        jitterMs: 0,
        sleep: async (ms) => {
          sleeps.push(ms);
        },
      });

      const generateContent = jest
        .fn()
        .mockRejectedValue(makeHttpError(429, 'RESOURCE_EXHAUSTED quota exceeded'));

      jest.spyOn(provider, 'getClient').mockReturnValue({
        models: { generateContent },
      } as never);

      const gemini = new GeminiService(provider, makeAiConfig(), new AiErrorHandler());
      let thrown: unknown;
      try {
        await gemini.generateChatTurn({
          systemInstruction: 'test',
          contents: [],
          functionDeclarations: [],
        });
      } catch (e) {
        thrown = e;
      }

      expect(generateContent).toHaveBeenCalledTimes(3);
      expect(sleeps).toEqual([100, 200]);
      expect((thrown as { getStatus?: () => number })?.getStatus?.()).toBe(
        HttpStatus.TOO_MANY_REQUESTS,
      );
      expect((thrown as Error).message).not.toContain('RESOURCE_EXHAUSTED');
    });

    it('does NOT retry permanent errors (401 invalid key, 400 bad request, 404 model missing)', async () => {
      for (const err of [
        makeHttpError(401, 'API key not valid'),
        makeHttpError(400, 'INVALID_ARGUMENT: malformed request'),
        makeHttpError(404, 'Model not found'),
      ]) {
        expect(isRetryableGeminiError(err)).toBe(false);

        const provider = new GeminiProvider(makeAiConfig());
        const sleeps: number[] = [];
        provider.configureRetry({
          maxRetries: 3,
          initialDelayMs: 50,
          jitterMs: 0,
          sleep: async (ms) => {
            sleeps.push(ms);
          },
        });

        const generateContent = jest.fn().mockRejectedValue(err);
        jest.spyOn(provider, 'getClient').mockReturnValue({
          models: { generateContent },
        } as never);

        await expect(provider.generateContent({ contents: [] })).rejects.toBe(err);
        expect(generateContent).toHaveBeenCalledTimes(1);
        expect(sleeps).toEqual([]);
      }
    });

    it('applies jitter on exponential backoff and clamps final delay to maxDelayMs', async () => {
      const provider = new GeminiProvider(makeAiConfig());
      const sleeps: number[] = [];
      provider.configureRetry({
        maxRetries: 2,
        initialDelayMs: 200,
        maxDelayMs: 450,
        jitterMs: 100,
        random: () => 0.99,
        sleep: async (ms) => {
          sleeps.push(ms);
        },
      });

      const generateContent = jest
        .fn()
        .mockRejectedValueOnce(makeHttpError(503, 'high demand'))
        .mockRejectedValueOnce(makeHttpError(503, 'high demand'))
        .mockResolvedValueOnce({ text: 'Sukses dengan jitter' });

      jest.spyOn(provider, 'getClient').mockReturnValue({
        models: { generateContent },
      } as never);

      const res = await provider.generateContent({ contents: [] });
      expect(res.text).toBe('Sukses dengan jitter');
      // retry 0: min(450, 200 + 99) = 299; retry 1: min(450, 400 + 99) = 450 (clamped)
      expect(sleeps).toEqual([299, 450]);
    });

    it('stops retrying early when total retry deadline budget would be exceeded', async () => {
      let fakeNow = 1000;
      const provider = new GeminiProvider(makeAiConfig());
      const sleeps: number[] = [];
      provider.configureRetry({
        maxRetries: 3,
        initialDelayMs: 500,
        maxDelayMs: 2000,
        jitterMs: 0,
        maxTotalDurationMs: 800,
        now: () => fakeNow,
        sleep: async (ms) => {
          sleeps.push(ms);
          fakeNow += ms;
        },
      });

      const generateContent = jest
        .fn()
        .mockRejectedValue(makeHttpError(503, 'UNAVAILABLE'));

      jest.spyOn(provider, 'getClient').mockReturnValue({
        models: { generateContent },
      } as never);

      await expect(provider.generateContent({ contents: [] })).rejects.toThrow('UNAVAILABLE');
      // Attempt 1 fails (remaining 800ms > 500ms -> sleep 500ms, remaining 300ms).
      // Attempt 2 fails (remaining 300ms < next delay 1000ms -> stops immediately).
      expect(generateContent).toHaveBeenCalledTimes(2);
      expect(sleeps).toEqual([500]);
    });

    it('falls back to configured GEMINI_FALLBACK_MODELS on persistent 503 and reports actual model', async () => {
      const cfg = makeAiConfig({
        GEMINI_MODEL: 'gemini-3.5-flash-lite',
        GEMINI_FALLBACK_MODELS: 'gemini-2.5-flash-lite, gemini-3.5-flash-lite, gemini-2.5-flash-lite',
      });
      expect(cfg.getFallbackModels()).toEqual(['gemini-2.5-flash-lite']);

      const provider = new GeminiProvider(cfg);
      const sleeps: number[] = [];
      provider.configureRetry({
        maxRetries: 1,
        fallbackMaxRetries: 0,
        initialDelayMs: 100,
        jitterMs: 0,
        sleep: async (ms) => {
          sleeps.push(ms);
        },
      });

      const calledModels: string[] = [];
      const generateContent = jest.fn(async (req: { model: string }) => {
        calledModels.push(req.model);
        if (req.model === 'gemini-3.5-flash-lite') {
          throw makeHttpError(503, 'This model is currently experiencing high demand.');
        }
        return { text: 'Jawaban dari model alternatif' };
      });

      jest.spyOn(provider, 'getClient').mockReturnValue({
        models: { generateContent },
      } as never);

      const meta = await provider.generateContentWithMeta({ contents: [] });
      expect(meta.model).toBe('gemini-2.5-flash-lite');
      expect(meta.response.text).toBe('Jawaban dari model alternatif');
      // 2 attempts on primary (1 initial + 1 retry), then 1 attempt on fallback
      expect(calledModels).toEqual([
        'gemini-3.5-flash-lite',
        'gemini-3.5-flash-lite',
        'gemini-2.5-flash-lite',
      ]);
      expect(sleeps).toEqual([100]);
    });

    it('does NOT fall back to alternative model on permanent auth error (401)', async () => {
      const cfg = makeAiConfig({
        GEMINI_MODEL: 'gemini-3.5-flash-lite',
        GEMINI_FALLBACK_MODELS: 'gemini-2.5-flash-lite',
      });
      const provider = new GeminiProvider(cfg);
      provider.configureRetry({
        maxRetries: 1,
        fallbackMaxRetries: 1,
        sleep: async () => undefined,
      });

      const generateContent = jest.fn().mockRejectedValue(makeHttpError(401, 'API key not valid'));
      jest.spyOn(provider, 'getClient').mockReturnValue({
        models: { generateContent },
      } as never);

      await expect(provider.generateContent({ contents: [] })).rejects.toThrow('API key not valid');
      expect(generateContent).toHaveBeenCalledTimes(1);
    });

    it('returns friendly error message when primary and fallback models all fail with 503/529/502/504', () => {
      const handler = new AiErrorHandler();

      for (const err of [
        makeHttpError(503, '503 UNAVAILABLE high demand'),
        makeHttpError(529, 'Overloaded'),
        makeHttpError(502, 'Bad Gateway'),
        makeHttpError(504, 'Gateway Timeout'),
      ]) {
        let caught: Error | undefined;
        try {
          handler.handleGeminiError(err, 'test');
        } catch (e) {
          caught = e as Error;
        }
        expect(caught).toBeDefined();
        expect(caught!.message).not.toMatch(/503|529|502|504|UNAVAILABLE|Gemini/i);
      }
    });

    it('returns empty fallback model list when GEMINI_FALLBACK_MODELS is not configured', () => {
      const cfg = makeAiConfig({ GEMINI_FALLBACK_MODELS: '' });
      expect(cfg.getFallbackModels()).toEqual([]);
    });
  });

  describe('GeminiChatService — No duplicate user message or empty conversation on 503', () => {
    it('does not persist empty conversation or duplicate user message when AI call fails and user retries', async () => {
      const store = new Map<string, ConversationRecord>();
      let seq = 0;

      const persistence: ConversationPersistencePort = {
        listConversations: jest.fn().mockResolvedValue([]),
        createConversation: jest.fn(async (input) => {
          seq += 1;
          const record: ConversationRecord = {
            id: `conv-${seq}`,
            ownerId: input.ownerId,
            title: input.title,
            createdAt: new Date(),
            updatedAt: new Date(),
            context: input.initialContext ?? null,
            messages: [],
          };
          store.set(record.id, record);
          return record;
        }),
        getConversationById: jest.fn(async (id) => store.get(id) ?? null),
        appendMessage: jest.fn(async (input) => {
          seq += 1;
          const msg = {
            id: `msg-${seq}`,
            conversationId: input.conversationId,
            role: input.role,
            content: input.content,
            metadata: input.metadata ?? null,
            createdAt: new Date(),
          };
          store.get(input.conversationId)!.messages.push(msg);
          return msg;
        }),
        updateConversationTitle: jest.fn(),
        saveConversationContext: jest.fn(async (_owner, id, ctx) => {
          store.get(id)!.context = ctx;
        }),
        deleteConversation: jest.fn(),
        touchConversation: jest.fn(),
      };

      const generateChatTurn = jest
        .fn()
        .mockRejectedValueOnce(new ServiceUnavailableException('Layanan asisten AI sedang sibuk.'))
        .mockResolvedValueOnce({ text: 'Jawaban berhasil.' });

      const orchestrator = new AgentOrchestratorService(
        { generateChatTurn } as unknown as GeminiService,
        { getToolDeclarations: () => [], executeTool: jest.fn() } as unknown as FunctionCallingService,
        makeAiConfig(),
        undefined,
        new TaskPlannerService(),
        new ConversationMemoryService(),
      );

      const chat = new GeminiChatService(
        persistence,
        new ConversationMemoryService(),
        orchestrator,
      );

      await expect(
        chat.sendMessage('owner-1', { message: 'Apa penyebab daun jeruk menguning?' }),
      ).rejects.toThrow(ServiceUnavailableException);

      // Nothing persisted on failed first turn
      expect(store.size).toBe(0);
      expect(persistence.createConversation).not.toHaveBeenCalled();
      expect(persistence.appendMessage).not.toHaveBeenCalled();

      // User retries same prompt -> single conversation, 1 USER + 1 ASSISTANT message
      const ok = await chat.sendMessage('owner-1', {
        message: 'Apa penyebab daun jeruk menguning?',
      });
      expect(store.size).toBe(1);
      const saved = store.get(ok.conversationId)!;
      expect(saved.messages.filter((m) => m.role === 'USER')).toHaveLength(1);
      expect(saved.messages.filter((m) => m.role === 'ASSISTANT')).toHaveLength(1);
    });
  });

  describe('TaskPlannerService — Targeted tool selection', () => {
    const planner = new TaskPlannerService();
    const toolsOf = (msg: string) =>
      planner.createPlan({ userMessage: msg }).steps.flatMap((s) => s.suggestedTools);

    it('plans ONLY retrieve_agricultural_knowledge for citrus leaf yellowing causes & handling', () => {
      const tools = toolsOf('Apa penyebab daun jeruk menguning dan bagaimana cara mengatasinya?');
      expect(tools).toEqual(['retrieve_agricultural_knowledge']);
    });

    it('plans ONLY retrieve_agricultural_knowledge for HLB handling question', () => {
      const tools = toolsOf('Bagaimana menangani dugaan penyakit HLB pada tanaman jeruk?');
      expect(tools).toEqual(['retrieve_agricultural_knowledge']);
    });

    it('plans ONLY get_weather_data for farm weather question', () => {
      const tools = toolsOf('Bagaimana kondisi cuaca kebun saya?');
      expect(tools).toEqual(['get_weather_data']);
    });

    it('plans ONLY get_inventory_data for fertilizer stock question', () => {
      const tools = toolsOf('Apakah stok pupuk tersedia saat ini?');
      expect(tools).toEqual(['get_inventory_data']);
    });

    it('plans dose rules (without weather/inventory/detections) for fertilizer dose question', () => {
      const tools = toolsOf('Berapa dosis pupuk untuk tanaman jeruk?');
      expect(tools).toContain('get_dose_rules');
      expect(tools).not.toContain('get_weather_data');
      expect(tools).not.toContain('get_inventory_data');
      expect(tools).not.toContain('get_recent_detections');
    });

    it('combines knowledge, dose rules, and inventory when asking both dose and stock availability', () => {
      const tools = toolsOf(
        'Berapa dosis pupuk yang harus saya gunakan dan apakah stok pupuk tersedia?',
      );
      expect(tools).toContain('retrieve_agricultural_knowledge');
      expect(tools).toContain('get_dose_rules');
      expect(tools).toContain('get_inventory_data');
      expect(tools).not.toContain('get_weather_data');
      expect(tools).not.toContain('get_recent_detections');
    });
  });

  describe('Response Style, Diagnostic Validity & No Unprompted Offers (7 Scenarios)', () => {
    async function captureSystemInstruction(
      userMessage: string,
      hasAttachedPhoto = false,
      context?: { activeBlockId?: string; activeBlockName?: string },
    ): Promise<{ instruction: string; tools: string[]; requestsReferences: boolean }> {
      const planner = new TaskPlannerService();
      const plan = planner.createPlan({
        userMessage,
        hasAttachedPhoto,
        context: context
          ? {
              ...context,
              lastRecommendations: [],
              activeDrafts: [],
              pendingClarifications: [],
              userCorrections: [],
              updatedAt: new Date().toISOString(),
            }
          : null,
      });
      const tools = plan.steps.flatMap((s) => s.suggestedTools);
      let instruction = '';

      const orchestrator = new AgentOrchestratorService(
        {
          generateChatTurn: jest.fn(async ({ systemInstruction }: { systemInstruction: string }) => {
            instruction = systemInstruction;
            return { text: 'OK' };
          }),
        } as unknown as GeminiService,
        { getToolDeclarations: () => [], executeTool: jest.fn() } as unknown as FunctionCallingService,
        makeAiConfig(),
        undefined,
        planner,
        new ConversationMemoryService(),
      );

      await orchestrator.runChatTurn({
        ownerId: 'owner-style',
        history: [],
        userMessage,
        hasAttachedPhoto,
        context: context
          ? {
              ...context,
              lastRecommendations: [],
              activeDrafts: [],
              pendingClarifications: [],
              userCorrections: [],
              updatedAt: new Date().toISOString(),
            }
          : null,
      });

      return { instruction, tools, requestsReferences: plan.requestsReferences };
    }

    it('enforces Ringkasan Hasil Pengamatan and bans unprompted stock/draft offers across all 7 scenarios', async () => {
      // 1. Causes without photo
      const s1 = await captureSystemInstruction('Apa penyebab daun jeruk menguning?');
      expect(s1.tools).toEqual(['retrieve_agricultural_knowledge']);
      expect(s1.instruction).toContain('**Ringkasan Hasil Pengamatan**');
      expect(s1.instruction).toContain('Temuan visual');
      expect(s1.instruction).toContain('Kemungkinan penyebab');
      expect(s1.instruction).toContain('Konfirmasi diagnosis');
      expect(s1.instruction).toContain('Jangan gunakan istilah "Kesimpulan Sementara"');
      expect(s1.instruction).toContain('JANGAN menawarkan cek stok/inventaris');
      expect(s1.instruction).toContain('JANGAN menawarkan pembuatan draft');
      expect(s1.requestsReferences).toBe(false);

      // 2. Photo with interveinal chlorosis
      const s2 = await captureSystemInstruction(
        'Apa penyebab daun jeruk menguning dengan klorosis interveinal berdasarkan foto ini?',
        true,
      );
      expect(s2.tools).toEqual(['analyze_plant_image', 'retrieve_agricultural_knowledge']);
      expect(s2.instruction).toContain('JANGAN menawarkan cek stok/inventaris');
      expect(s2.instruction).toContain('JANGAN menawarkan pembuatan draft');

      // 3. Disease diagnosis request from photo
      const s3 = await captureSystemInstruction(
        'Tolong diagnosis penyakit tanaman jeruk berdasarkan foto ini.',
        true,
      );
      expect(s3.tools).toEqual(['analyze_plant_image', 'retrieve_agricultural_knowledge']);
      expect(s3.instruction).toContain('jangan menyatakan diagnosis pasti');
      expect(s3.instruction).toContain('JANGAN menawarkan cek stok/inventaris');

      // 4. Fertilizer recommendation
      const s4 = await captureSystemInstruction('Apa pupuk yang cocok untuk daun jeruk menguning?');
      expect(s4.tools).toContain('retrieve_agricultural_knowledge');
      expect(s4.tools).toContain('get_dose_rules');
      expect(s4.tools).not.toContain('get_inventory_data');
      expect(s4.tools).not.toContain('create_draft_work_plan');
      expect(s4.instruction).toContain('JANGAN menawarkan cek stok/inventaris');

      // 5. Stock check request (only inventory tool allowed)
      const s5 = await captureSystemInstruction(
        'Apakah pupuk yang dibutuhkan tersedia di stok kebun saya?',
      );
      expect(s5.tools).toEqual(['get_inventory_data']);
      expect(s5.instruction).not.toContain('JANGAN menawarkan cek stok/inventaris');
      expect(s5.instruction).toContain('JANGAN menawarkan pembuatan draft');

      // 6. Draft fertilization plan request (draft tool allowed when blockId context available)
      const s6 = await captureSystemInstruction(
        'Buatkan draft rencana pemupukan untuk tanaman jeruk saya.',
        false,
        { activeBlockId: '11111111-1111-4111-8111-111111111111', activeBlockName: 'Blok A1' },
      );
      expect(s6.tools).toContain('get_block_data');
      expect(s6.tools).toContain('create_draft_work_plan');
      expect(s6.instruction).not.toContain('JANGAN menawarkan pembuatan draft');

      // 6b. Without blockId context -> fetches orchard/block first, does NOT plan create_draft_work_plan yet
      const s6NoBlock = await captureSystemInstruction(
        'Buatkan rencana perawatan 7 hari untuk tanaman jeruk saya.',
      );
      expect(s6NoBlock.tools[0]).toBe('get_orchard_data');
      expect(s6NoBlock.tools).not.toContain('create_draft_work_plan');
      expect(s6NoBlock.instruction).toContain('blockId belum tersedia');

      // 7. Scientific reference request
      const s7 = await captureSystemInstruction(
        'Sertakan sumber referensi ilmiah untuk solusi daun jeruk menguning.',
      );
      expect(s7.requestsReferences).toBe(true);
      expect(s7.tools).toEqual(['retrieve_agricultural_knowledge']);
      expect(s7.instruction).toContain('Pengguna SECARA EKSPLISIT meminta sumber/referensi');
      expect(s7.instruction).toContain('JANGAN menawarkan cek stok/inventaris');
      expect(s7.instruction).toContain('JANGAN menawarkan pembuatan draft');
    });

    it('updates GeminiService.analyzePlantImage prompt to separate visual findings and forbid unprompted offers', async () => {
      let capturedPrompt = '';
      const mockProvider = {
        generateContent: jest.fn(async ({ contents }: { contents: Array<{ parts: Array<{ text?: string }> }> }) => {
          capturedPrompt = contents[0].parts[0].text ?? '';
          return {
            text: JSON.stringify({
              suspectedIssue: 'Indikasi awal klorosis interveinal',
              visualSymptoms: ['Helaian daun menguning, tulang daun masih hijau'],
              possibleCauses: ['Kemungkinan gangguan ketersediaan atau penyerapan unsur hara'],
              followUpAdvice: 'Periksa umur daun, kondisi akar, pH tanah, dan riwayat pemupukan.',
              limitations: 'Foto saja belum cukup untuk memastikan penyebab spesifik.',
            }),
          };
        }),
      } as unknown as GeminiProvider;

      const gemini = new GeminiService(mockProvider, makeAiConfig(), new AiErrorHandler());
      await gemini.analyzePlantImage({
        buffer: Buffer.from('img'),
        mimeType: 'image/jpeg',
        notes: 'Klorosis interveinal',
      });

      expect(capturedPrompt).toContain('Pisahkan secara tegas temuan visual');
      expect(capturedPrompt).toContain('DILARANG menggunakan istilah "Kesimpulan Sementara"');
      expect(capturedPrompt).toContain('JANGAN menawarkan pengecekan stok/inventaris');
    });
  });
});

import { ForbiddenException } from '@nestjs/common';
import { SupabaseService } from '../common/supabase.service';
import { ActivityRepository } from '../database/repositories/activity.repository';
import { FarmRepository } from '../database/repositories/farm.repository';
import { AgentOrchestratorService } from './agent-orchestrator.service';
import { FunctionCallingService } from './function-calling.service';
import { GeminiService } from './gemini.service';
import { ImageAnalysisService } from './image-analysis.service';
import { AiDataToolsService } from './tools/ai-data-tools.service';
import { ToolRegistryService } from './tools/tool-registry.service';

const OWNER_A = '11111111-1111-4111-8111-111111111111';
const OWNER_B = '22222222-2222-4222-8222-222222222222';
const DET_A = 'aaaa1111-1111-4111-8111-111111111111';
const DET_B = 'bbbb2222-2222-4222-8222-222222222222';
const ITEM_A = '33333333-3333-4333-8333-333333333333';
const ITEM_B = '44444444-4444-4444-8444-444444444444';

describe('Audit Fixes: analyze_plant_image Integration & Owner Concurrency Isolation', () => {
  describe('PLANT_IMAGE_ANALYSIS_PORT & ImageAnalysisService.analyzeOwnedPlantImageForTool', () => {
    const makeImageService = (overrides?: {
      listDetections?: jest.Mock;
      listStandaloneDetections?: jest.Mock;
      downloadPrivateObject?: jest.Mock;
      analyzePlantImage?: jest.Mock;
      isConfigured?: jest.Mock;
    }) => {
      const farm = {
        requireBlockWithOrchard: jest.fn(),
      } as unknown as FarmRepository;
      const activity = {
        listDetections:
          overrides?.listDetections ??
          jest.fn(async (ownerId: string) =>
            ownerId === OWNER_A
              ? [
                  {
                    id: DET_A,
                    ownerId: OWNER_A,
                    blockId: 'block-a',
                    storagePath: `${OWNER_A}/general/leaf.jpg`,
                    suspectedIssue: 'Kemungkinan bercak daun awal pada tanaman perkebunan',
                    visualSymptoms: ['Bercak kuning tidak merata'],
                    followUpAdvice:
                      'Konfirmasi jenis komoditas dan periksa kondisi permukaan bawah daun.',
                    rawModelSummary: {
                      possibleCauses: ['Stres lingkungan', 'Dugaan infeksi awal'],
                      limitations:
                        'Komoditas belum terkonfirmasi; bukan diagnosis pasti dan tidak ada angka confidence.',
                    },
                    createdAt: new Date('2026-12-20T08:00:00Z'),
                  },
                ]
              : [
                  {
                    id: DET_B,
                    ownerId: OWNER_B,
                    blockId: 'block-b',
                    storagePath: `${OWNER_B}/general/secret.jpg`,
                    suspectedIssue: 'Data privat milik B',
                    visualSymptoms: [],
                    followUpAdvice: null,
                    rawModelSummary: {},
                    createdAt: new Date('2026-12-20T08:00:00Z'),
                  },
                ],
          ),
        listStandaloneDetections:
          overrides?.listStandaloneDetections ?? jest.fn(async () => []),
      } as unknown as ActivityRepository;
      const supabase = {
        downloadPrivateObject:
          overrides?.downloadPrivateObject ??
          jest.fn(async (storagePath: string, ownerId: string) => {
            if (!storagePath.startsWith(`${ownerId}/`)) {
              throw new ForbiddenException('Path bukan milik Anda');
            }
            return { buffer: Buffer.from('fake-image-bytes'), mimeType: 'image/jpeg' };
          }),
      } as unknown as SupabaseService;
      const gemini = {
        isConfigured: overrides?.isConfigured ?? jest.fn(() => true),
        analyzePlantImage:
          overrides?.analyzePlantImage ??
          jest.fn(async () => ({
            model: 'gemini-3.5-flash-lite',
            rawText: '{}',
            parsed: {
              suspectedIssue: 'Komoditas dan gangguan visual belum dapat dipastikan dari foto ini',
              visualSymptoms: ['Pencahayaan kurang jelas'],
              possibleCauses: ['Kualitas foto buram atau sudut pengambilan terlalu jauh'],
              followUpAdvice:
                'Mohon konfirmasi jenis komoditas perkebunan dan unggah foto daun yang lebih fokus.',
              limitations:
                'Analisis tidak dapat memastikan komoditas maupun diagnosis pasti; tidak ada rekomendasi pestisida.',
            },
          })),
      } as unknown as GeminiService;
      const orchestrator = {} as AgentOrchestratorService;

      return {
        imageService: new ImageAnalysisService(farm, activity, supabase, gemini, orchestrator),
        supabase,
        gemini,
        activity,
      };
    };

    const makeRegistry = (imageService: ImageAnalysisService) => {
      const legacy = { executeTool: jest.fn() } as unknown as FunctionCallingService;
      return new ToolRegistryService(legacy, undefined, {
        analyzePlantImage: (input) => imageService.analyzeOwnedPlantImageForTool(input),
      });
    };

    it('registers analyze_plant_image as INTEGRATED and analyzes owned detectionId', async () => {
      const { imageService } = makeImageService();
      const registry = makeRegistry(imageService);

      const catalog = registry.getCatalog().find((t) => t.name === 'analyze_plant_image');
      expect(catalog?.integrationStatus).toBe('INTEGRATED');

      const res = await registry.executeTool(OWNER_A, 'analyze_plant_image', {
        detectionId: DET_A,
      });
      expect(res.ok).toBe(true);
      expect(res.status).toBe('SUCCESS');
      const data = res.data as { detectionId: string; suspectedIssue: string; limitations: string };
      expect(data.detectionId).toBe(DET_A);
      expect(data.suspectedIssue).toContain('Kemungkinan');
      expect(data.limitations).toContain('bukan diagnosis pasti');
    });

    it('rejects analyzing another owner detectionId or storagePath', async () => {
      const { imageService } = makeImageService();
      const registry = makeRegistry(imageService);

      const otherDet = await registry.executeTool(OWNER_A, 'analyze_plant_image', {
        detectionId: DET_B,
      });
      expect(otherDet.ok).toBe(false);
      expect(otherDet.error).toMatch(/bukan milik akun Anda/i);

      const otherPath = await registry.executeTool(OWNER_A, 'analyze_plant_image', {
        storagePath: `${OWNER_B}/general/secret.jpg`,
      });
      expect(otherPath.ok).toBe(false);
      expect(otherPath.error).toMatch(/bukan milik akun Anda/i);
    });

    it('rejects arbitrary URLs and path traversal in storagePath', async () => {
      const { imageService } = makeImageService();
      const registry = makeRegistry(imageService);

      for (const badPath of [
        'https://evil.example/image.jpg',
        'http://127.0.0.1/secret.jpg',
        '../other/file.jpg',
        '/etc/passwd',
        `${OWNER_A}\\general\\leaf.jpg`,
      ]) {
        const res = await registry.executeTool(OWNER_A, 'analyze_plant_image', {
          storagePath: badPath,
        });
        expect(res.ok).toBe(false);
        expect(res.status).toBe('ERROR');
      }
    });

    it('analyzes owned storagePath via GeminiService and returns honest uncertainty for unknown commodity', async () => {
      const { imageService, supabase, gemini } = makeImageService();
      const registry = makeRegistry(imageService);

      const res = await registry.executeTool(OWNER_A, 'analyze_plant_image', {
        storagePath: `${OWNER_A}/general/leaf.jpg`,
        notes: 'Mohon cek kondisi daun',
      });
      expect(res.ok).toBe(true);
      expect(supabase.downloadPrivateObject).toHaveBeenCalledWith(
        `${OWNER_A}/general/leaf.jpg`,
        OWNER_A,
      );
      expect(gemini.analyzePlantImage).toHaveBeenCalledTimes(1);
      const data = res.data as { suspectedIssue: string; followUpAdvice: string; limitations: string };
      expect(data.suspectedIssue).toMatch(/belum dapat dipastikan/i);
      expect(data.followUpAdvice).toMatch(/konfirmasi jenis komoditas/i);
      expect(data.limitations).toMatch(/tidak ada rekomendasi pestisida/i);
    });

    it('returns honest error when Gemini fails or no photo reference is provided', async () => {
      const { imageService } = makeImageService({
        analyzePlantImage: jest.fn(async () => {
          throw new Error('Gemini layanan sementara tidak tersedia');
        }),
      });
      const registry = makeRegistry(imageService);

      const missingRef = await registry.executeTool(OWNER_A, 'analyze_plant_image', {});
      expect(missingRef.ok).toBe(false);
      expect(missingRef.error).toMatch(/unggah foto/i);

      const failedGemini = await registry.executeTool(OWNER_A, 'analyze_plant_image', {
        storagePath: `${OWNER_A}/general/leaf.jpg`,
      });
      expect(failedGemini.ok).toBe(false);
      expect(failedGemini.error).toContain('sementara tidak tersedia');
    });
  });

  describe('Concurrency & Owner Isolation (AsyncLocalStorage)', () => {
    it('never leaks confirmation flags across concurrent requests (different users OR same user)', async () => {
      const adjustCalls: Array<{ ownerId: string; confirmed: boolean; itemId: string }> = [];
      const capturedLocations: Array<{ ownerId: string; lat?: number; lon?: number; label?: string }> = [];

      const legacyBridge = {
        executeTool: jest.fn(async (ownerId: string, toolName: string, args: Record<string, unknown>) => {
          if (toolName === 'get_weather_forecast') {
            await new Promise((r) => setTimeout(r, ownerId === OWNER_A ? 40 : 10));
            capturedLocations.push({
              ownerId,
              lat: args.latitude as number | undefined,
              lon: args.longitude as number | undefined,
              label: args.locationLabel as string | undefined,
            });
            return { ok: true, data: { ownerId, args } };
          }
          return { ok: true, data: {} };
        }),
      } as unknown as FunctionCallingService;

      const dataTools = {
        adjustInventoryStock: jest.fn(
          async (
            ownerId: string,
            args: { itemId: string; movementType: 'IN' | 'ADJUSTMENT'; quantityChange: number },
            isConfirmed: boolean,
          ) => {
            await new Promise((r) => setTimeout(r, isConfirmed ? 45 : 15));
            adjustCalls.push({ ownerId, confirmed: isConfirmed, itemId: args.itemId });
            if (!isConfirmed) {
              throw new Error('CONFIRMATION_REQUIRED_TEST');
            }
            return { ok: true, id: `mv-${ownerId}-${args.itemId}` };
          },
        ),
      } as unknown as AiDataToolsService;

      const registry = new ToolRegistryService(
        legacyBridge,
        undefined,
        undefined,
        undefined,
        dataTools,
      );

      // Run 3 concurrent turns:
      // 1. OWNER_A confirmed (Bandung)
      // 2. OWNER_B unconfirmed (Malang)
      // 3. OWNER_A unconfirmed (no location)
      const [resAConfirmed, resBUnconfirmed, resAUnconfirmed] = await Promise.all([
        registry.runWithTurnContext(
          {
            ownerId: OWNER_A,
            requestId: 'req-a-1',
            confirmPendingAction: true,
            userLocation: { latitude: -6.9175, longitude: 107.6191, label: 'Bandung', source: 'device_gps' },
          },
          async () => {
            const w = await registry.executeTool(OWNER_A, 'get_weather_data', {});
            const a = await registry.executeTool(OWNER_A, 'adjust_inventory_stock', {
              itemId: ITEM_A,
              movementType: 'IN',
              quantityChange: 5,
            });
            return { w, a };
          },
        ),
        registry.runWithTurnContext(
          {
            ownerId: OWNER_B,
            requestId: 'req-b-1',
            confirmPendingAction: false,
            userLocation: { latitude: -7.9666, longitude: 112.6326, label: 'Malang', source: 'device_gps' },
          },
          async () => {
            const w = await registry.executeTool(OWNER_B, 'get_weather_data', {});
            const a = await registry.executeTool(OWNER_B, 'adjust_inventory_stock', {
              itemId: ITEM_B,
              movementType: 'IN',
              quantityChange: 10,
            });
            return { w, a };
          },
        ),
        registry.runWithTurnContext(
          {
            ownerId: OWNER_A,
            requestId: 'req-a-2',
            confirmPendingAction: false,
          },
          async () => {
            const w = await registry.executeTool(OWNER_A, 'get_weather_data', {});
            const a = await registry.executeTool(OWNER_A, 'adjust_inventory_stock', {
              itemId: ITEM_A,
              movementType: 'IN',
              quantityChange: 20,
            });
            return { w, a };
          },
        ),
      ]);

      expect(resAConfirmed.a.ok).toBe(true);
      expect(resBUnconfirmed.a.ok).toBe(false);
      expect(resBUnconfirmed.a.error).toContain('CONFIRMATION_REQUIRED_TEST');
      expect(resAUnconfirmed.a.ok).toBe(false);
      expect(resAUnconfirmed.a.error).toContain('CONFIRMATION_REQUIRED_TEST');

      expect(capturedLocations).toEqual(
        expect.arrayContaining([
          { ownerId: OWNER_A, lat: -6.9175, lon: 107.6191, label: 'Bandung' },
          { ownerId: OWNER_B, lat: -7.9666, lon: 112.6326, label: 'Malang' },
          { ownerId: OWNER_A, lat: undefined, lon: undefined, label: undefined },
        ]),
      );

      // Calling outside any context must have confirmPendingAction = false and no location
      const outside = await registry.executeTool(OWNER_A, 'adjust_inventory_stock', {
        itemId: ITEM_A,
        movementType: 'IN',
        quantityChange: 1,
      });
      expect(outside.ok).toBe(false);
      expect(adjustCalls.filter((c) => c.confirmed)).toHaveLength(1);
    });
  });
});

import { NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AiConfigService } from '../ai/ai.config';
import { AiErrorHandler } from '../ai/ai-error.handler';
import { AgentOrchestratorService } from '../ai/agent-orchestrator.service';
import { GeminiProvider } from '../ai/gemini.provider';
import { GeminiService } from '../ai/gemini.service';
import { ImageAnalysisService } from '../ai/image-analysis.service';
import { CropType } from '../common/domain.enums';
import { SupabaseService } from '../common/supabase.service';
import { ActivityRepository } from '../database/repositories/activity.repository';
import { FarmRepository } from '../database/repositories/farm.repository';
import { KnowledgeBaseService, loadKnowledgeBaseDataset } from './knowledge-base.service';

const makeConfig = (values: Record<string, string | undefined>) =>
  ({
    get: jest.fn((key: string) => values[key]),
  }) as unknown as ConfigService;

describe('Agricultural Knowledge Base (RAG) & Enhanced Plant Analysis', () => {
  let kb: KnowledgeBaseService;

  beforeEach(() => {
    kb = new KnowledgeBaseService();
  });

  it('loads 40+ verified citrus entries with complete required metadata', () => {
    const info = kb.getDatasetInfo();
    expect(info.defaultFocusCrop).toBe(CropType.CITRUS);
    expect(info.totalEntries).toBeGreaterThanOrEqual(40);
    expect(info.totalEntries).toBe(44);

    const entries = kb.listEntries(CropType.CITRUS);
    expect(entries.length).toBe(info.totalEntries);

    for (const entry of entries) {
      expect(entry.id).toBeTruthy();
      expect(entry.title).toBeTruthy();
      expect(entry.source).toBeTruthy();
      expect(entry.url).toMatch(/^https:\/\//);
      expect(entry.documentId).toBeTruthy();
      expect(entry.cropTypes).toContain(CropType.CITRUS);
      expect(entry.topic).toBeTruthy();
      expect(entry.accessedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(entry.licenseAndAccess).toBeTruthy();
      expect(entry.summary.length).toBeGreaterThan(20);
      expect(entry.limitations).toBeTruthy();
    }

    const sourcesSummary = kb.getSourcesSummary();
    expect(sourcesSummary.sources.length).toBeGreaterThanOrEqual(2);
    for (const src of sourcesSummary.sources) {
      expect(src.accessStatus).toBe('VERIFIED_HTTP_200');
    }
  });

  it('throws loudly in production when citrus-knowledge.json is missing or empty', () => {
    expect(() =>
      loadKnowledgeBaseDataset(['/non-existent/citrus-knowledge.json'], true),
    ).toThrow(/citrus-knowledge\.json/);

    const fallback = loadKnowledgeBaseDataset(['/non-existent/citrus-knowledge.json'], false);
    expect(fallback.entries).toEqual([]);
  });

  it('retrieves relevant citrus references by symptoms, issue name, and environment', () => {
    const leafminer = kb.retrieve_agricultural_knowledge({
      cropType: CropType.CITRUS,
      symptoms: ['alur perak berkelok di daun muda', 'daun menggulung'],
    });
    expect(leafminer.found).toBe(true);
    expect(leafminer.results[0].id).toBe('citrus-leafminer-ucipm');
    expect(leafminer.results[0].url).toContain('ipm.ucanr.edu');

    const hlb = kb.retrieve_agricultural_knowledge({
      cropType: CropType.CITRUS,
      issue: 'Huanglongbing CVPD',
      symptoms: ['belang kuning tidak simetris', 'buah miring'],
    });
    expect(hlb.found).toBe(true);
    expect(hlb.results[0].id).toBe('citrus-hlb-ucipm');

    const sootyMold = kb.retrieve_agricultural_knowledge({
      cropType: CropType.CITRUS,
      query: 'lapisan hitam embun jelaga lengket embun madu',
    });
    expect(sootyMold.found).toBe(true);
    expect(sootyMold.results[0].id).toBe('citrus-sooty-mold-ucipm');

    const brownRot = kb.retrieve_agricultural_knowledge({
      cropType: CropType.CITRUS,
      symptoms: ['bercak cokelat bau menyengat di buah rendah'],
      environment: 'musim hujan dan percikan tanah',
    });
    expect(brownRot.found).toBe(true);
    expect(brownRot.results[0].id).toBe('citrus-brown-rot-ucipm');

    const canker = kb.retrieve_agricultural_knowledge({
      cropType: CropType.CITRUS,
      query: 'Xanthomonas citri kanker jeruk',
    });
    expect(canker.found).toBe(true);
    expect(canker.results[0].id).toBe('citrus-canker-eppo');

    const redMite = kb.retrieve_agricultural_knowledge({
      cropType: CropType.CITRUS,
      symptoms: ['bintik pucat halus di permukaan atas daun', 'stippling'],
      environment: 'panas dan kering stres air',
    });
    expect(redMite.found).toBe(true);
    expect(redMite.results[0].id).toBe('citrus-red-mite-ucipm');

    const whitefly = kb.retrieve_agricultural_knowledge({
      cropType: CropType.CITRUS,
      query: 'serangga kecil bersayap putih bertepung kutu kebul',
    });
    expect(whitefly.found).toBe(true);
    expect(whitefly.results[0].id).toBe('citrus-whiteflies-ucipm');

    const def = kb.retrieve_agricultural_knowledge({
      cropType: CropType.CITRUS,
      topic: 'nutrient_deficiency',
      symptoms: ['daun pucat klorosis', 'defisiensi seng magnesium mangan'],
    });
    expect(def.found).toBe(true);
    expect(def.results[0].id).toBe('citrus-mineral-deficiencies-ucipm');

    const sunburn = kb.retrieve_agricultural_knowledge({
      cropType: CropType.CITRUS,
      topic: 'physiological_disorder',
      query: 'kulit batang retak cekung terbakar matahari',
    });
    expect(sunburn.found).toBe(true);
    expect(sunburn.results[0].id).toBe('citrus-sunburn-ucipm');

    const fruitFly = kb.retrieve_agricultural_knowledge({
      cropType: CropType.CITRUS,
      query: 'lalat buah bactrocera dorsalis',
    });
    expect(fruitFly.found).toBe(true);
    expect(fruitFly.results[0].id).toBe('citrus-oriental-fruit-fly-eppo');

    const cankerAndScab = kb.retrieve_agricultural_knowledge({
      cropType: CropType.CITRUS,
      issue:
        'Kemungkinan infeksi patogen jamur atau bakteri yang menimbulkan gejala bercak pada buah dan daun jeruk (seperti kudis atau kanker jeruk).',
      symptoms: [
        'Bercak cokelat pada permukaan buah',
        'Bercak melingkar dengan tepi atau halo kuning pada daun dan buah',
      ],
    });
    expect(cankerAndScab.found).toBe(true);
    expect(cankerAndScab.results.map((r) => r.id).slice(0, 2)).toEqual(
      expect.arrayContaining(['citrus-canker-eppo', 'citrus-scab-eppo']),
    );

    const penicillium = kb.retrieve_agricultural_knowledge({
      cropType: CropType.CITRUS,
      issue: 'Kemungkinan infeksi jamur patogen pascapanen Penicillium digitatum (jamur hijau).',
      symptoms: ['Pertumbuhan spora jamur berwarna hijau di permukaan buah', 'Buah membusuk pascapanen'],
    });
    expect(penicillium.found).toBe(true);
    expect(penicillium.results[0].id).toBe('citrus-green-mold-eppo');

    const anthracnose = kb.retrieve_agricultural_knowledge({
      cropType: CropType.CITRUS,
      topic: 'disease',
      symptoms: ['coretan cokelat hitam pada kulit buah tear stains', 'mati ranting'],
      environment: 'periode basah berkepanjangan dan berkabut',
    });
    expect(anthracnose.found).toBe(true);
    expect(anthracnose.results[0].id).toBe('citrus-anthracnose-ucipm');

    const blackSpot = kb.retrieve_agricultural_knowledge({
      cropType: CropType.CITRUS,
      query: 'citrus black spot phyllosticta citricarpa',
    });
    expect(blackSpot.found).toBe(true);
    expect(blackSpot.results[0].id).toBe('citrus-black-spot-eppo');

    const greasySpot = kb.retrieve_agricultural_knowledge({
      cropType: CropType.CITRUS,
      query: 'greasy spot bercak berminyak zasmidium',
    });
    expect(greasySpot.found).toBe(true);
    expect(greasySpot.results[0].id).toBe('citrus-greasy-spot-eppo');

    const leafMinerPhrase = kb.retrieve_agricultural_knowledge({
      cropType: CropType.CITRUS,
      issue: 'Kemungkinan serangan hama pengorok daun (leaf miner).',
      symptoms: [
        'Pola garis atau terowongan meliuk-liuk berwarna perak keabu-abuan pada permukaan daun',
        'Daun sedikit mengeriting di bagian tepi akibat kerusakan jaringan dalam',
      ],
    });
    expect(leafMinerPhrase.found).toBe(true);
    expect(leafMinerPhrase.results[0].id).toBe('citrus-leafminer-ucipm');
  });

  it('returns honest found=false when no reference matches or crop is not yet covered', () => {
    const unrelated = kb.retrieve_agricultural_knowledge({
      cropType: CropType.CITRUS,
      query: 'harga solar traktor mesin potong rumput',
    });
    expect(unrelated.found).toBe(false);
    expect(unrelated.results).toEqual([]);
    expect(unrelated.limitationMessage).toContain('tidak ditemukan');

    const mango = kb.retrieve_agricultural_knowledge({
      cropType: CropType.MANGO,
      symptoms: ['bercak hitam daun'],
    });
    expect(mango.found).toBe(false);
    expect(mango.results).toEqual([]);
    expect(mango.limitationMessage).toContain('CITRUS');

    const empty = kb.retrieve_agricultural_knowledge({ cropType: CropType.CITRUS });
    expect(empty.found).toBe(false);

    const healthyGeneric = kb.retrieve_agricultural_knowledge({
      cropType: CropType.CITRUS,
      query: 'daun hijau segar buah jeruk sehat normal tanpa gejala penyakit',
    });
    expect(healthyGeneric.found).toBe(false);
    expect(healthyGeneric.results).toEqual([]);

    expect(() => kb.getEntryById('tidak-ada')).toThrow(NotFoundException);
  });

  it('GeminiService handles unclear photo, non-plant photo, unknown crop, and plain-text blur fallback', async () => {
    const cfg = new AiConfigService(
      makeConfig({ GEMINI_API_KEY: 'dummy-key', GEMINI_MODEL: 'gemini-3.5-flash-lite' }),
    );
    const providerMock = {
      isConfigured: () => true,
      generateContent: jest
        .fn()
        .mockResolvedValueOnce({
          text: JSON.stringify({
            imageQuality: 'UNCLEAR',
            needsRetake: true,
            retakeGuidance: 'Foto buram. Ambil ulang dengan fokus jelas.',
            detectedCropType: 'UNKNOWN',
            visualCondition: 'Tidak terbaca karena buram',
            suspectedIssue: 'Tidak dapat diidentifikasi',
            visualSymptoms: ['seharusnya dikosongkan'],
            possibleCauses: ['seharusnya dikosongkan'],
            confidenceLevel: 'MEDIUM',
            confidenceRationale: 'Uji',
            followUpAdvice: 'Ambil foto ulang.',
            limitations: 'Foto buram.',
          }),
        })
        .mockResolvedValueOnce({
          text: JSON.stringify({
            imageQuality: 'NOT_A_PLANT',
            needsRetake: true,
            visualCondition: 'Objek bukan tanaman',
            suspectedIssue: 'Bukan bagian tanaman',
            visualSymptoms: [],
            possibleCauses: [],
            confidenceLevel: 'UNKNOWN',
            confidenceRationale: 'Bukan objek daun/buah/batang.',
            followUpAdvice: 'Unggah foto tanaman.',
            limitations: 'Objek tidak sesuai.',
          }),
        })
        .mockResolvedValueOnce({
          text: JSON.stringify({
            imageQuality: 'CLEAR',
            needsRetake: false,
            detectedCropType: 'UNKNOWN',
            needsCropInfo: true,
            visualCondition: 'Ada bercak daun',
            suspectedIssue: 'Kemungkinan gangguan daun awal',
            visualSymptoms: ['Bercak kuning tidak simetris'],
            possibleCauses: ['Kemungkinan HLB atau defisiensi nutrisi'],
            confidenceLevel: 'LOW',
            confidenceRationale: 'Jenis tanaman belum pasti.',
            followUpAdvice: 'Konfirmasi jenis tanaman dan cek langsung.',
            limitations: 'Bukan diagnosis pasti.',
          }),
        })
        .mockResolvedValueOnce({
          text: 'Gambar terlalu gelap dan buram untuk diamati.',
        }),
    } as unknown as GeminiProvider;

    const gemini = new GeminiService(providerMock, cfg, new AiErrorHandler());

    const unclear = await gemini.analyzePlantImage({
      buffer: Buffer.from('x'),
      mimeType: 'image/jpeg',
      cropType: 'CITRUS',
      blockName: 'Blok A',
      orchardName: 'Kebun A',
    });
    expect(unclear.parsed.imageQuality).toBe('UNCLEAR');
    expect(unclear.parsed.needsRetake).toBe(true);
    expect(unclear.parsed.confidenceLevel).toBe('UNKNOWN');
    expect(unclear.parsed.visualSymptoms).toEqual([]);
    expect(unclear.parsed.possibleCauses).toEqual([]);
    expect(unclear.parsed.retakeGuidance).toContain('Foto buram');

    const notPlant = await gemini.analyzePlantImage({
      buffer: Buffer.from('x'),
      mimeType: 'image/jpeg',
      cropType: 'CITRUS',
      blockName: 'Blok A',
      orchardName: 'Kebun A',
    });
    expect(notPlant.parsed.imageQuality).toBe('NOT_A_PLANT');
    expect(notPlant.parsed.needsRetake).toBe(true);
    expect(notPlant.parsed.retakeGuidance).toContain('bagian tanaman');

    const unknownCrop = await gemini.analyzePlantImage({
      buffer: Buffer.from('x'),
      mimeType: 'image/jpeg',
      cropType: 'OTHER',
      blockName: 'Blok B',
      orchardName: 'Kebun A',
    });
    expect(unknownCrop.parsed.needsRetake).toBe(false);
    expect(unknownCrop.parsed.needsCropInfo).toBe(true);
    expect(unknownCrop.parsed.cropInfoPrompt).toBeTruthy();

    const fallbackBlur = await gemini.analyzePlantImage({
      buffer: Buffer.from('x'),
      mimeType: 'image/jpeg',
      cropType: 'CITRUS',
      blockName: 'Blok A',
      orchardName: 'Kebun A',
    });
    expect(fallbackBlur.parsed.imageQuality).toBe('UNCLEAR');
    expect(fallbackBlur.parsed.needsRetake).toBe(true);
  });

  it('ImageAnalysisService.analyze_plant_image enriches clear detection with RAG citations and skips RAG on blurry photo', async () => {
    const blockId = '22222222-2222-4222-8222-222222222222';
    const savedDetections: Array<Record<string, unknown>> = [];

    const farmMock = {
      requireBlockWithOrchard: jest.fn().mockResolvedValue({
        id: blockId,
        ownerId: 'owner-a',
        orchardId: '11111111-1111-4111-8111-111111111111',
        name: 'Blok Jeruk A1',
        cropType: 'CITRUS',
        orchard: { name: 'Kebun Jeruk Utama' },
      }),
      getBlocksByIds: jest.fn().mockResolvedValue(
        new Map([
          [
            blockId,
            {
              id: blockId,
              name: 'Blok Jeruk A1',
              cropType: 'CITRUS',
              orchardId: '11111111-1111-4111-8111-111111111111',
            },
          ],
        ]),
      ),
      getOrchardsByIds: jest.fn().mockResolvedValue(
        new Map([
          [
            '11111111-1111-4111-8111-111111111111',
            { id: '11111111-1111-4111-8111-111111111111', name: 'Kebun Jeruk Utama' },
          ],
        ]),
      ),
    } as unknown as FarmRepository;

    const activityMock = {
      createDetection: jest.fn(async (_ownerId: string, payload: Record<string, unknown>) => {
        const record = { id: 'det-1', ownerId: 'owner-a', createdAt: new Date(), ...payload };
        savedDetections.push(record);
        return record;
      }),
      appendAuditLog: jest.fn().mockResolvedValue({ id: 'log-1' }),
      listDetections: jest.fn(async () => savedDetections),
      listStandaloneDetections: jest.fn(async () => []),
    } as unknown as ActivityRepository;

    const supabaseMock = {
      uploadPrivateObject: jest.fn().mockResolvedValue({
        storagePath: 'owner-a/block/file.jpg',
        bucket: 'plant-detections',
      }),
      deletePrivateObject: jest.fn().mockResolvedValue(undefined),
      createSignedUrl: jest.fn().mockResolvedValue('https://signed.example/img'),
    } as unknown as SupabaseService;

    const geminiMock = {
      isConfigured: () => true,
      analyzePlantImage: jest
        .fn()
        .mockResolvedValueOnce({
          model: 'gemini-3.5-flash-lite',
          rawText: '{}',
          parsed: {
            imageQuality: 'CLEAR',
            needsRetake: false,
            retakeGuidance: null,
            detectedCropType: 'CITRUS',
            needsCropInfo: false,
            cropInfoPrompt: null,
            visualCondition: 'Daun muda tampak menggulung dengan garis keperakan',
            suspectedIssue: 'Kemungkinan serangan ulat peliang daun (citrus leafminer)',
            visualSymptoms: ['alur perak berkelok pada daun muda', 'daun menggulung'],
            possibleCauses: ['Aktivitas larva Phyllocnistis citrella pada tunas baru'],
            confidenceLevel: 'MEDIUM',
            confidenceRationale: 'Pola liang keperakan tampak jelas, namun perlu cek lapangan.',
            followUpAdvice: 'Periksa bagian bawah daun muda secara langsung.',
            limitations: 'Indikasi visual awal, bukan diagnosis pasti.',
          },
        })
        .mockResolvedValueOnce({
          model: 'gemini-3.5-flash-lite',
          rawText: '{}',
          parsed: {
            imageQuality: 'UNCLEAR',
            needsRetake: true,
            retakeGuidance: 'Ambil foto ulang lebih fokus.',
            detectedCropType: 'UNKNOWN',
            needsCropInfo: false,
            cropInfoPrompt: null,
            visualCondition: 'Gambar buram',
            suspectedIssue: 'Foto belum cukup jelas untuk analisis awal',
            visualSymptoms: [],
            possibleCauses: [],
            confidenceLevel: 'UNKNOWN',
            confidenceRationale: 'Foto terlalu buram.',
            followUpAdvice: 'Ambil foto ulang di bawah cahaya cukup.',
            limitations: 'Kualitas foto tidak memadai.',
          },
        }),
    } as unknown as GeminiService;

    const orchMock = { enforceRateLimit: jest.fn() } as unknown as AgentOrchestratorService;

    const service = new ImageAnalysisService(
      farmMock,
      activityMock,
      supabaseMock,
      geminiMock,
      orchMock,
      kb,
    );

    const file = {
      mimetype: 'image/jpeg',
      size: 2048,
      buffer: Buffer.from('fake-jpeg-bytes'),
      originalname: 'leaf.jpg',
    };

    const clearResult = await service.analyze_plant_image('owner-a', {
      blockId,
      file,
      notes: 'Tunas baru muncul minggu ini',
    });
    // Legacy compatibility
    expect(clearResult.detection.confidenceScore).toBeNull();
    expect(clearResult.possibleCauses.length).toBeGreaterThan(0);
    expect(clearResult.limitations).toBeTruthy();
    expect(clearResult.signedImageUrl).toBe('https://signed.example/img');
    // RAG & enhanced fields
    expect(clearResult.analysis.imageQuality).toBe('CLEAR');
    expect(clearResult.analysis.needsRetake).toBe(false);
    expect(clearResult.analysis.confidenceLevel).toBe('MEDIUM');
    expect(clearResult.ragMeta.found).toBe(true);
    expect(clearResult.references[0].id).toBe('citrus-leafminer-ucipm');
    expect(clearResult.recommendedActions.length).toBeGreaterThan(0);
    expect(clearResult.recommendedActions[0].sourceUrl).toContain('ipm.ucanr.edu');

    // listDetections exposes enriched RAG metadata
    const listed = await service.listDetections('owner-a');
    expect(listed).toHaveLength(1);
    expect(listed[0].imageQuality).toBe('CLEAR');
    expect(listed[0].references).toHaveLength(clearResult.references.length);
    expect(listed[0].recommendedActions.length).toBeGreaterThan(0);

    // Blurry photo skips RAG and asks for retake
    const blurryResult = await service.analyze_plant_image('owner-a', { blockId, file });
    expect(blurryResult.analysis.needsRetake).toBe(true);
    expect(blurryResult.analysis.retakeGuidance).toContain('fokus');
    expect(blurryResult.references).toEqual([]);
    expect(blurryResult.recommendedActions).toEqual([]);
    expect(blurryResult.ragMeta.found).toBe(false);

    // Healthy photo skips disease RAG so it doesn't return false-positive pests/diseases
    (geminiMock.analyzePlantImage as jest.Mock).mockResolvedValueOnce({
      model: 'gemini-3.5-flash-lite',
      rawText: '{}',
      parsed: {
        imageQuality: 'CLEAR',
        needsRetake: false,
        retakeGuidance: null,
        detectedCropType: 'CITRUS',
        needsCropInfo: false,
        cropInfoPrompt: null,
        visualCondition: 'Daun jeruk tampak segar dan hijau.',
        suspectedIssue: 'Tidak tampak gejala penyakit atau hama yang signifikan pada foto ini.',
        visualSymptoms: [
          'Warna daun hijau cerah dan sehat',
          'Permukaan daun utuh tanpa bercak atau lubang',
        ],
        possibleCauses: ['Kondisi tanaman normal dan sehat'],
        confidenceLevel: 'MEDIUM',
        confidenceRationale: 'Sampel daun jelas namun terisolasi.',
        followUpAdvice: 'Pantau pohon secara berkala di lapangan.',
        limitations: 'Analisis terbatas pada foto yang diunggah.',
      },
    });
    const healthyResult = await service.analyze_plant_image('owner-a', { blockId, file });
    expect(healthyResult.analysis.needsRetake).toBe(false);
    expect(healthyResult.references).toEqual([]);
    expect(healthyResult.recommendedActions).toEqual([]);
    expect(healthyResult.ragMeta.found).toBe(false);
    expect(healthyResult.ragMeta.limitationMessage).toContain('Tidak tampak gejala');
  });
});

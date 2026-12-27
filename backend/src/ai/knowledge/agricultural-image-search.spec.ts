import { ConfigService } from '@nestjs/config';
import { AgentOrchestratorService } from '../agent-orchestrator.service';
import { AiConfigService } from '../ai.config';
import { ConversationMemoryService } from '../conversation-memory.service';
import { FunctionCallingService } from '../function-calling.service';
import { GeminiService } from '../gemini.service';
import { TaskPlannerService } from '../task-planner.service';
import { ToolRegistryService } from '../tools/tool-registry.service';
import { AgriculturalKnowledgeService } from './agricultural-knowledge.service';
import {
  AgriculturalImageSearchService,
  canonicalSourceIdentity,
  classifyMediaType,
  classifySourceDomain,
  matchesExactSpeciesOrTokens,
  validateImageCandidate,
} from './agricultural-image-search.service';
import {
  detectPlantationCommodity,
  getCommodityCatalogSummary,
} from './plantation-commodities.registry';

const OWNER_A = '11111111-1111-4111-8111-111111111111';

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

describe('Agricultural Image Reference Search (search_agricultural_images)', () => {
  const service = new AgriculturalImageSearchService();

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('URL & Domain Trust Validation', () => {
    it('accepts trusted institutional, Wikimedia Commons, and iNaturalist HTTPS image URLs', () => {
      expect(
        validateImageCandidate({
          imageUrl: 'https://ipm.ucanr.edu/PMG/IMAGES/C/D-CI-CAND-FO.002.jpg',
          pageUrl: 'https://ipm.ucanr.edu/agriculture/citrus/huanglongbing/',
          mimeType: 'image/jpeg',
          title: 'HLB blotchy mottle',
        }).ok,
      ).toBe(true);

      expect(
        validateImageCandidate({
          imageUrl: 'https://upload.wikimedia.org/wikipedia/commons/1/1e/Huanglongbing.jpg',
          pageUrl: 'https://commons.wikimedia.org/wiki/File:Huanglongbing.jpg',
          mimeType: 'image/jpeg',
          title: 'Huanglongbing',
        }).ok,
      ).toBe(true);

      expect(classifySourceDomain('https://brmp.pertanian.go.id/artikel').tier).toBe(
        'INSTITUTIONAL',
      );
      expect(classifySourceDomain('https://www.fao.org/documents/card/en').tier).toBe(
        'INSTITUTIONAL',
      );
    });

    it('rejects invalid URLs, non-HTTPS, local hosts, and dangerous extensions', () => {
      expect(
        validateImageCandidate({
          imageUrl: 'http://ipm.ucanr.edu/a.jpg',
          pageUrl: 'https://ipm.ucanr.edu/',
        }).ok,
      ).toBe(false);
      expect(
        validateImageCandidate({
          imageUrl: 'javascript:alert(1)',
          pageUrl: 'https://ipm.ucanr.edu/',
        }).ok,
      ).toBe(false);
      expect(
        validateImageCandidate({
          imageUrl: 'https://localhost/evil.jpg',
          pageUrl: 'https://ipm.ucanr.edu/',
        }).ok,
      ).toBe(false);
      expect(
        validateImageCandidate({
          imageUrl: 'https://upload.wikimedia.org/wikipedia/commons/a/a1/test.svg',
          pageUrl: 'https://commons.wikimedia.org/wiki/File:test.svg',
          mimeType: 'image/svg+xml',
        }).ok,
      ).toBe(false);
      expect(
        validateImageCandidate({
          imageUrl: 'https://upload.wikimedia.org/wikipedia/commons/a/a1/doc.pdf',
          pageUrl: 'https://commons.wikimedia.org/wiki/File:doc.pdf',
          mimeType: 'application/pdf',
        }).ok,
      ).toBe(false);
    });

    it('rejects stock photo domains and untrusted external sources', () => {
      for (const bad of [
        'https://image.shutterstock.com/leaf.jpg',
        'https://media.gettyimages.com/citrus.jpg',
        'https://example-random-blog.xyz/photo.jpg',
        'https://i.pinimg.com/originals/leaf.jpg',
      ]) {
        const res = validateImageCandidate({
          imageUrl: bad,
          pageUrl: bad,
          mimeType: 'image/jpeg',
        });
        expect(res.ok).toBe(false);
      }
    });
  });

  describe('Curated & Filtered Search Scenarios', () => {
    it('finds verified pest images for citrus (kutu daun & lalat buah)', async () => {
      const aphid = await service.searchImages({
        ownerId: OWNER_A,
        query: 'Tampilkan gambar daun jeruk yang terkena kutu daun',
        cropType: 'CITRUS',
        pestOrDisease: 'kutu daun',
        limit: 2,
      });
      expect(aphid.count).toBeGreaterThanOrEqual(1);
      expect(aphid.items.every((i) => i.imageUrl.startsWith('https://'))).toBe(true);
      expect(aphid.items.some((i) => /aphis|kutu daun/i.test(i.title))).toBe(true);

      const fly = await service.searchImages({
        ownerId: OWNER_A,
        query: 'Seperti apa bentuk serangan lalat buah pada jeruk?',
        cropType: 'CITRUS',
        pestOrDisease: 'lalat buah',
        limit: 2,
      });
      expect(fly.count).toBeGreaterThanOrEqual(1);
      expect(fly.items.some((i) => /bactrocera|lalat buah/i.test(i.title))).toBe(true);
    });

    it('finds verified disease images for citrus (CVPD/HLB & embun jelaga)', async () => {
      const cvpd = await service.searchImages({
        ownerId: OWNER_A,
        query: 'Berikan contoh gambar penyakit CVPD pada tanaman jeruk',
        cropType: 'CITRUS',
        pestOrDisease: 'CVPD',
        limit: 3,
      });
      expect(cvpd.count).toBeGreaterThanOrEqual(2);
      expect(cvpd.items.some((i) => i.sourceDomain === 'ipm.ucanr.edu')).toBe(true);
      expect(cvpd.items.every((i) => i.mediaType === 'FIELD_PHOTO')).toBe(true);

      const sooty = await service.searchImages({
        ownerId: OWNER_A,
        query: 'Saya ingin melihat gambar gejala embun jelaga pada daun jeruk',
        cropType: 'CITRUS',
        pestOrDisease: 'embun jelaga',
        limit: 2,
      });
      expect(sooty.count).toBeGreaterThanOrEqual(1);
      expect(sooty.items.some((i) => /embun jelaga|sooty mold|fumago/i.test(i.title))).toBe(true);
    });

    it('returns BOTH healthy and diseased leaves in comparison mode', async () => {
      const comparison = await service.searchImages({
        ownerId: OWNER_A,
        query: 'Tampilkan perbandingan daun jeruk sehat dan daun yang terkena penyakit',
        cropType: 'CITRUS',
        comparisonMode: true,
        limit: 4,
      });
      expect(comparison.comparisonMode).toBe(true);
      expect(comparison.items.some((i) => i.comparisonRole === 'HEALTHY')).toBe(true);
      expect(comparison.items.some((i) => i.comparisonRole === 'DISEASED')).toBe(true);
    });

    it('returns empty results honestly when no verified images match (with mocked empty live APIs)', async () => {
      jest.spyOn(global, 'fetch').mockResolvedValue({
        ok: true,
        json: async () => ({ query: { pages: {} }, results: [] }),
      } as Response);

      const empty = await service.searchImages({
        ownerId: OWNER_A,
        query: 'penyakit fiktif planet mars xyz999',
        limit: 4,
      });
      expect(empty.count).toBe(0);
      expect(empty.items).toHaveLength(0);
      expect(empty.disclaimer).toContain('Jangan mengarang');
    });
  });

  describe('TaskPlannerService & AgentOrchestratorService integration', () => {
    const planner = new TaskPlannerService();

    it('routes image reference queries to search_plantation_images, NOT analyze_plant_image', () => {
      for (const msg of [
        'Tampilkan gambar daun jeruk yang terkena kutu daun.',
        'Seperti apa bentuk serangan lalat buah pada jeruk?',
        'Berikan contoh gambar penyakit CVPD pada tanaman jeruk.',
        'Tampilkan perbandingan daun jeruk sehat dan daun yang terkena penyakit.',
        'Saya ingin melihat gambar gejala embun jelaga pada daun jeruk.',
      ]) {
        const plan = planner.createPlan({ userMessage: msg });
        expect(plan.intent).toBe('IMAGE_REFERENCE_SEARCH');
        const tools = plan.steps.flatMap((s) => s.suggestedTools);
        expect(tools).toContain('search_plantation_images');
        expect(tools).not.toContain('analyze_plant_image');
      }
    });

    it('returns verified referenceImages through ToolRegistry and Orchestrator without mixing upload analysis', async () => {
      const legacyMock = {
        getToolDeclarations: () => [],
        executeTool: jest.fn(),
      } as unknown as FunctionCallingService;
      const registry = new ToolRegistryService(
        legacyMock,
        undefined,
        undefined,
        undefined,
        undefined,
        service,
      );

      const gemini = {
        generateChatTurn: jest
          .fn()
          .mockResolvedValueOnce({
            functionCalls: [
              {
                id: 'img-1',
                name: 'search_plantation_images',
                args: {
                  query: 'CVPD daun jeruk',
                  cropType: 'CITRUS',
                  pestOrDisease: 'CVPD',
                  limit: 2,
                },
              },
            ],
          })
          .mockResolvedValueOnce({
            functionCalls: [],
            text: 'Berikut gambar referensi gejala CVPD pada daun jeruk untuk membantu pengamatan visual Anda.',
          }),
      } as unknown as GeminiService;

      const orchestrator = new AgentOrchestratorService(
        gemini,
        legacyMock,
        makeAiConfig(),
        registry,
        planner,
        new ConversationMemoryService(),
      );

      const out = await orchestrator.runChatTurn({
        ownerId: OWNER_A,
        history: [],
        userMessage: 'Berikan contoh gambar penyakit CVPD pada tanaman jeruk.',
      });

      expect(out.referenceImages.length).toBeGreaterThanOrEqual(1);
      expect(out.referenceImages.every((img) => img.imageUrl.startsWith('https://'))).toBe(true);
      expect(out.toolExecutions.map((e) => e.toolName)).toContain('search_plantation_images');
      expect(out.toolExecutions.map((e) => e.toolName)).not.toContain('analyze_plant_image');
    });

    it('supports legacy alias search_agricultural_images and plantation_knowledge_search and separates 4 capability groups', async () => {
      const legacyMock = { executeTool: jest.fn() } as unknown as FunctionCallingService;
      const kb = new AgriculturalKnowledgeService();
      const registry = new ToolRegistryService(
        legacyMock,
        undefined,
        undefined,
        kb,
        undefined,
        service,
      );

      const groups = registry.getCapabilityGroups();
      expect(Object.keys(groups).sort()).toEqual([
        'analyze_plant_image',
        'plantation_knowledge_search',
        'plantation_management_tools',
        'search_plantation_images',
      ]);

      const viaLegacyImg = await registry.executeTool(OWNER_A, 'search_agricultural_images', {
        query: 'embun jelaga jeruk',
        cropType: 'CITRUS',
        limit: 1,
      });
      expect(viaLegacyImg.ok).toBe(true);

      const viaAliasKb = await registry.executeTool(OWNER_A, 'plantation_knowledge_search', {
        query: 'daun jeruk menguning HLB',
        cropType: 'CITRUS',
      });
      expect(viaAliasKb.ok).toBe(true);
    });
  });

  describe('Multi-commodity plantation domain & honest knowledge boundaries', () => {
    const kb = new AgriculturalKnowledgeService();
    const planner = new TaskPlannerService();

    it('distinguishes kelapa sawit from kelapa and lists honest knowledgeStatus per commodity', () => {
      expect(detectPlantationCommodity('busuk pangkal batang kelapa sawit')?.code).toBe('OIL_PALM');
      expect(detectPlantationCommodity('kumbang tanduk pada kelapa')?.code).toBe('COCONUT');
      expect(detectPlantationCommodity('karat daun kopi arabika')?.code).toBe('COFFEE');
      expect(detectPlantationCommodity('penggerek buah kakao')?.code).toBe('COCOA');
      expect(detectPlantationCommodity('jamur akar putih karet')?.code).toBe('RUBBER');
      expect(detectPlantationCommodity('cacar daun teh')?.code).toBe('TEA');
      expect(detectPlantationCommodity('penggerek batang tebu')?.code).toBe('SUGARCANE');

      const summary = getCommodityCatalogSummary();
      const citrus = summary.find((c) => c.code === 'CITRUS');
      const palm = summary.find((c) => c.code === 'OIL_PALM');
      const coffee = summary.find((c) => c.code === 'COFFEE');
      expect(citrus?.knowledgeStatus).toBe('CURATED_REFERENCES_AVAILABLE');
      expect(palm?.knowledgeStatus).toBe('PLANNED_EXPANSION');
      expect(coffee?.knowledgeStatus).toBe('PLANNED_EXPANSION');
    });

    it('never leaks citrus knowledge or citrus images into unsupported plantation commodities', async () => {
      const palmKb = await kb.retrieveKnowledge({
        ownerId: OWNER_A,
        query: 'Apa penyebab daun menguning pada kelapa sawit?',
      });
      expect(palmKb.count).toBe(0);
      expect(palmKb.items).toHaveLength(0);
      expect(palmKb.disclaimer).toContain('Kelapa Sawit');
      expect(palmKb.disclaimer).toContain('BELUM tersedia');

      jest.spyOn(global, 'fetch').mockResolvedValue({
        ok: true,
        json: async () => ({ query: { pages: {} }, results: [] }),
      } as Response);
      const palmImg = await service.searchImages({
        ownerId: OWNER_A,
        query: 'Tampilkan gambar penyakit ganoderma pada kelapa sawit',
        cropType: 'OIL_PALM',
      });
      expect(palmImg.count).toBe(0);
      expect(palmImg.items).toHaveLength(0);
    });

    it('asks for plantation commodity clarification when pest/symptom/image query omits commodity', () => {
      const symptomPlan = planner.createPlan({
        userMessage: 'Kenapa daun tanaman saya menguning dan layu?',
      });
      expect(symptomPlan.detectedCommodity).toBeNull();
      expect(
        symptomPlan.clarificationCandidates.some((q) => /komoditas perkebunan/i.test(q)),
      ).toBe(true);

      const imgPlan = planner.createPlan({
        userMessage: 'Tampilkan gambar gejala bercak daun.',
      });
      expect(imgPlan.intent).toBe('IMAGE_REFERENCE_SEARCH');
      expect(
        imgPlan.clarificationCandidates.some((q) => /komoditas perkebunan/i.test(q)),
      ).toBe(true);
    });
  });

  describe('Audit Regression Tests (Accuracy, Media Classification, KB Isolation, Approval Intent)', () => {
    const kb = new AgriculturalKnowledgeService();
    const planner = new TaskPlannerService();

    it('rejects healthy oil palm photos for Ganoderma disease requests and returns empty honestly', async () => {
      jest.spyOn(global, 'fetch').mockResolvedValue({
        ok: true,
        json: async () => ({
          query: {
            pages: {
              '101': {
                pageid: 101,
                title: 'File:Elaeis guineensis oil palm fruit.jpg',
                imageinfo: [
                  {
                    url: 'https://upload.wikimedia.org/wikipedia/commons/e/eb/Elaeis_guineensis_oil_palm_fruit.jpg',
                    descriptionurl: 'https://commons.wikimedia.org/wiki/File:Elaeis_guineensis_oil_palm_fruit.jpg',
                    mime: 'image/jpeg',
                    extmetadata: {
                      ImageDescription: { value: 'Healthy oil palm fruit bunch in Ecuador' },
                    },
                  },
                ],
              },
            },
          },
        }),
      } as Response);

      const res = await service.searchImages({
        ownerId: OWNER_A,
        query: 'penyakit ganoderma kelapa sawit',
        cropType: 'OIL_PALM',
        limit: 3,
      });
      expect(res.count).toBe(0);
      expect(res.items).toHaveLength(0);
    });

    it('does NOT leak citrus aphid images (curated or iNaturalist) into coffee or oil palm', async () => {
      const fetchSpy = jest.spyOn(global, 'fetch').mockResolvedValue({
        ok: true,
        json: async () => ({
          query: { pages: {} },
          results: [
            {
              id: 421065365,
              taxon: { name: 'Aphis spiraecola', preferred_common_name: 'Spiraea Aphid' },
              photos: [
                {
                  url: 'https://inaturalist-open-data.s3.amazonaws.com/photos/776286050/square.jpg',
                },
              ],
            },
          ],
        }),
      } as Response);

      const coffeeAphid = await service.searchImages({
        ownerId: OWNER_A,
        query: 'kutu daun kopi',
        cropType: 'COFFEE',
        limit: 3,
      });
      expect(coffeeAphid.count).toBe(0);
      expect(coffeeAphid.items).toHaveLength(0);

      const palmAphid = await service.searchImages({
        ownerId: OWNER_A,
        query: 'kutu daun kelapa sawit',
        cropType: 'OIL_PALM',
        limit: 3,
      });
      expect(palmAphid.count).toBe(0);
      expect(fetchSpy).not.toHaveBeenCalledWith(
        expect.stringContaining('api.inaturalist.org'),
        expect.anything(),
      );
    });

    it('rejects generic sugarcane / Köhler botanical illustration for penggerek batang tebu', async () => {
      jest.spyOn(global, 'fetch').mockResolvedValue({
        ok: true,
        json: async () => ({
          query: {
            pages: {
              '255452': {
                pageid: 255452,
                title: 'File:Saccharum officinarum - Köhler–s Medizinal-Pflanzen-125.jpg',
                imageinfo: [
                  {
                    url: 'https://upload.wikimedia.org/wikipedia/commons/7/74/Saccharum_officinarum_-_K%C3%B6hler%E2%80%93s_Medizinal-Pflanzen-125.jpg',
                    descriptionurl:
                      'https://commons.wikimedia.org/wiki/File:Saccharum_officinarum_-_K%C3%B6hler%E2%80%93s_Medizinal-Pflanzen-125.jpg',
                    mime: 'image/jpeg',
                    extmetadata: {
                      ImageDescription: { value: 'Botanical plate of sugarcane' },
                      Artist: { value: "Franz Eugen Köhler, Köhler's Medizinal-Pflanzen" },
                    },
                  },
                ],
              },
            },
          },
        }),
      } as Response);

      const res = await service.searchImages({
        ownerId: OWNER_A,
        query: 'penggerek batang tebu',
        cropType: 'SUGARCANE',
        limit: 3,
      });
      expect(res.count).toBe(0);
    });

    it('labels general crop images as GENERAL_CROP_REFERENCE and botanical plates as SCIENTIFIC_ILLUSTRATION', async () => {
      expect(
        classifyMediaType("Saccharum officinarum - Köhler–s Medizinal-Pflanzen-125"),
      ).toBe('SCIENTIFIC_ILLUSTRATION');
      expect(classifyMediaType('Botanical lithograph plate engraving of Coffea')).toBe(
        'SCIENTIFIC_ILLUSTRATION',
      );
      expect(classifyMediaType('Citrus leaf field photo Florida')).toBe('FIELD_PHOTO');

      jest.spyOn(global, 'fetch').mockResolvedValue({
        ok: true,
        json: async () => ({
          query: {
            pages: {
              '255452': {
                pageid: 255452,
                title: 'File:Saccharum officinarum - Köhler–s Medizinal-Pflanzen-125.jpg',
                imageinfo: [
                  {
                    url: 'https://upload.wikimedia.org/wikipedia/commons/7/74/Saccharum_officinarum_-_K%C3%B6hler%E2%80%93s_Medizinal-Pflanzen-125.jpg',
                    descriptionurl:
                      'https://commons.wikimedia.org/wiki/File:Saccharum_officinarum_-_K%C3%B6hler%E2%80%93s_Medizinal-Pflanzen-125.jpg',
                    mime: 'image/jpeg',
                    extmetadata: {
                      ImageDescription: { value: 'Sugarcane botanical illustration' },
                      Artist: { value: "Franz Eugen Köhler" },
                    },
                  },
                ],
              },
            },
          },
        }),
      } as Response);

      const genericCrop = await service.searchImages({
        ownerId: OWNER_A,
        query: 'gambar tanaman tebu',
        cropType: 'SUGARCANE',
        limit: 2,
      });
      expect(genericCrop.count).toBe(1);
      expect(genericCrop.items[0].mediaType).toBe('SCIENTIFIC_ILLUSTRATION');
      expect(genericCrop.items[0].referenceType).toBe('GENERAL_CROP_REFERENCE');
      expect(genericCrop.items[0].pestOrDisease).toMatch(/bukan gejala penyakit/i);
    });

    it('keeps Jeruk CVPD curated results labeled as DISEASE_SYMPTOM_REFERENCE & FIELD_PHOTO', async () => {
      const cvpd = await service.searchImages({
        ownerId: OWNER_A,
        query: 'penyakit CVPD daun jeruk',
        cropType: 'CITRUS',
        limit: 2,
      });
      expect(cvpd.count).toBe(2);
      expect(cvpd.items.every((i) => i.mediaType === 'FIELD_PHOTO')).toBe(true);
      expect(cvpd.items.every((i) => i.referenceType === 'DISEASE_SYMPTOM_REFERENCE')).toBe(true);
    });

    it('enforces strict KB isolation for ambiguous queries, PLANNED_EXPANSION crops, and FAO safety scope', async () => {
      const ambiguous = await kb.retrieveKnowledge({
        ownerId: OWNER_A,
        query: 'Kenapa daun tanaman saya menguning?',
      });
      expect(ambiguous.count).toBe(0);
      expect(ambiguous.items).toHaveLength(0);

      const palmDisease = await kb.retrieveKnowledge({
        ownerId: OWNER_A,
        query: 'cara mengatasi penyakit ganoderma pada kelapa sawit',
      });
      expect(palmDisease.count).toBe(0);
      expect(palmDisease.disclaimer).toContain('BELUM tersedia');

      const coffeeDisease = await kb.retrieveKnowledge({
        ownerId: OWNER_A,
        query: 'penanganan karat daun pada kopi',
      });
      expect(coffeeDisease.count).toBe(0);
      expect(coffeeDisease.disclaimer).toContain('Kopi');

      const citrusCvpd = await kb.retrieveKnowledge({
        ownerId: OWNER_A,
        query: 'daun jeruk menguning belang asimetris CVPD',
      });
      expect(citrusCvpd.count).toBeGreaterThanOrEqual(2);
      expect(citrusCvpd.items[0].topicGroup).toBe('PEST_AND_DISEASE');

      const palmSafety = await kb.retrieveKnowledge({
        ownerId: OWNER_A,
        query: 'Bagaimana keselamatan penyemprotan pestisida pada kelapa sawit saat angin kencang?',
      });
      expect(palmSafety.count).toBe(1);
      expect(palmSafety.items[0].id).toBe('fao-good-practice-ground-application');
      expect(palmSafety.items[0].topicGroup).toBe('PESTICIDE_APPLICATION_SAFETY');
      expect(palmSafety.disclaimer).toMatch(/BUKAN.*diagnosis.*dosis spesifik/i);

      const irrelevant = await kb.retrieveKnowledge({
        ownerId: OWNER_A,
        query: 'cara merawat ikan koi di kolam',
      });
      expect(irrelevant.count).toBe(0);
    });

    it('classifies approval/reject/cancel-approval commands as APPROVAL_STATUS (never DRAFT_PLANNING)', () => {
      for (const msg of [
        'Setujui jadwal kerja yang sudah dibuat tadi',
        'Tolak jadwal penyemprotan Blok A',
        'Approve pekerjaan ini sekarang',
        'Reject pekerjaan yang diusulkan AI',
        'Batalkan persetujuan jadwal pemupukan',
      ]) {
        const plan = planner.createPlan({ userMessage: msg });
        expect(plan.intent).toBe('APPROVAL_STATUS');
        expect(plan.requiresHumanApprovalNotice).toBe(true);
        const tools = plan.steps.flatMap((s) => s.suggestedTools);
        expect(tools).not.toContain('create_draft_work_plan');
        expect(tools).toContain('get_approval_status');
      }
    });
  });

  describe('Final Polish Regression Tests (Exact Species, Wikimedia Classifier, Curated Organisms)', () => {
    it('accepts Oryctes rhinoceros and rejects Oryctes nasicornis or other same-genus species', async () => {
      const ruleOpts = {
        exactScientificNames: ['oryctes rhinoceros'],
        exactCommonNames: ['coconut rhinoceros beetle', 'asiatic rhinoceros beetle', 'kumbang tanduk kelapa'],
        excludedNames: ['oryctes nasicornis', 'oryctes monoceros', 'oryctes boas', 'european rhinoceros beetle'],
      };

      expect(matchesExactSpeciesOrTokens('Oryctes rhinoceros feeding on coconut', ruleOpts)).toBe(true);
      expect(matchesExactSpeciesOrTokens('Oryctes_rhinoceros_197671744', ruleOpts)).toBe(true);
      expect(matchesExactSpeciesOrTokens('Coconut rhinoceros beetle larva', ruleOpts)).toBe(true);
      expect(matchesExactSpeciesOrTokens('Oryctes nasicornis Thailand', ruleOpts)).toBe(false);
      expect(matchesExactSpeciesOrTokens('Oryctes nasicornis male 2012 G1', ruleOpts)).toBe(false);
      expect(matchesExactSpeciesOrTokens('Oryctes monoceros palm pest', ruleOpts)).toBe(false);
      expect(matchesExactSpeciesOrTokens('Oryctes boas specimen', ruleOpts)).toBe(false);
      expect(matchesExactSpeciesOrTokens('Oryctes gigas beetle', ruleOpts)).toBe(false);
      expect(matchesExactSpeciesOrTokens('European rhinoceros beetle', ruleOpts)).toBe(false);

      // Chilo sacchariphagus must reject Diatraea saccharalis
      expect(
        matchesExactSpeciesOrTokens('Diatraea saccharalis female dorsal', {
          exactScientificNames: ['chilo sacchariphagus'],
          excludedNames: ['diatraea saccharalis'],
        }),
      ).toBe(false);
      expect(
        matchesExactSpeciesOrTokens('Chilo sacchariphagus indicus observation', {
          exactScientificNames: ['chilo sacchariphagus'],
          excludedNames: ['diatraea saccharalis'],
        }),
      ).toBe(true);

      jest.spyOn(global, 'fetch').mockResolvedValue({
        ok: true,
        json: async () => ({
          query: {
            pages: {
              '1': {
                pageid: 1,
                title: 'File:Oryctes nasicornis Thailand.jpg',
                imageinfo: [
                  {
                    url: 'https://upload.wikimedia.org/wikipedia/commons/8/8e/Oryctes_nasicornis_Thailand.jpg',
                    descriptionurl: 'https://commons.wikimedia.org/wiki/File:Oryctes_nasicornis_Thailand.jpg',
                    mime: 'image/jpeg',
                    extmetadata: { ImageDescription: { value: 'European rhinoceros beetle' } },
                  },
                ],
              },
              '2': {
                pageid: 2,
                title: 'File:Oryctes rhinoceros feeding.png',
                imageinfo: [
                  {
                    url: 'https://upload.wikimedia.org/wikipedia/commons/a/a6/Oryctes_rhinoceros_feeding.png',
                    descriptionurl: 'https://commons.wikimedia.org/wiki/File:Oryctes_rhinoceros_feeding.png',
                    mime: 'image/png',
                    extmetadata: {
                      ImageDescription: { value: 'Oryctes rhinoceros adult feeding on coconut palm' },
                      Categories: { value: 'Oryctes rhinoceros|Pests of Cocos nucifera' },
                    },
                  },
                ],
              },
            },
          },
          results: [],
        }),
      } as Response);

      const coconut = await service.searchImages({
        ownerId: OWNER_A,
        query: 'kumbang tanduk kelapa',
        cropType: 'COCONUT',
        limit: 4,
      });
      expect(coconut.count).toBe(1);
      expect(coconut.items[0].title).toContain('Oryctes rhinoceros');
      expect(coconut.items.some((i) => /nasicornis/i.test(i.title))).toBe(false);
    });

    it('classifies Elaeis guineensis MS 3467 field photo as FIELD_PHOTO (not SCIENTIFIC_ILLUSTRATION)', () => {
      expect(
        classifyMediaType({
          title: 'Elaeis guineensis MS 3467',
          objectName: 'Elaeis guineensis MS 3467',
          description: 'Oil palm plantation on the slopes of Mt. Cameroon',
          artist: 'Marco Schmidt',
          categories:
            'Elaeis guineensis|Taken with Canon EOS 350D|Flora of Cameroon|Self-published work|Oil palm plantations',
        }),
      ).toBe('FIELD_PHOTO');

      expect(
        classifyMediaType({
          title: 'Saccharum officinarum - Köhler–s Medizinal-Pflanzen-125',
          description: 'Botanical plate of sugarcane',
          artist: "Franz Eugen Köhler, Köhler's Medizinal-Pflanzen",
          categories: 'Botanical illustrations|Saccharum officinarum',
        }),
      ).toBe('SCIENTIFIC_ILLUSTRATION');

      expect(
        classifyMediaType({
          title: 'Coffea arabica',
          categories: 'Drawings of Coffea arabica|Botanical illustrations',
        }),
      ).toBe('SCIENTIFIC_ILLUSTRATION');

      expect(
        classifyMediaType({
          title: 'Disease cycle diagram of Hemileia vastatrix',
        }),
      ).toBe('DIAGRAM');
    });

    it('returns deduplicated curated Rigidoporus microporus fixtures without live-search dependence', async () => {
      jest.spyOn(global, 'fetch').mockResolvedValue({
        ok: true,
        json: async () => ({
          query: {
            pages: {
              'museum-original': {
                pageid: 100,
                title: 'File:Rigidoporus_microporus_-_Jardim_Botânico_de_São_Paulo_-_IMG_0313.jpg',
                imageinfo: [{
                  url: 'https://upload.wikimedia.org/wikipedia/commons/a/af/Rigidoporus_microporus_-_Jardim_Bot%C3%A2nico_de_S%C3%A3o_Paulo_-_IMG_0313.jpg',
                  thumburl: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/af/Rigidoporus_microporus_-_Jardim_Bot%C3%A2nico_de_S%C3%A3o_Paulo_-_IMG_0313.jpg/960px-Rigidoporus_microporus_-_Jardim_Bot%C3%A2nico_de_S%C3%A3o_Paulo_-_IMG_0313.jpg',
                  descriptionurl: 'https://commons.wikimedia.org/wiki/File:Rigidoporus_microporus_-_Jardim_Botânico_de_São_Paulo_-_IMG_0313.jpg',
                  mime: 'image/jpeg',
                  extmetadata: {
                    ImageDescription: { value: 'Rigidoporus microporus specimen' },
                    Categories: { value: 'Rigidoporus microporus' },
                  },
                }],
              },
            },
          },
        }),
      } as Response);

      const rubber = await service.searchImages({
        ownerId: OWNER_A,
        query: 'jamur akar putih karet Rigidoporus microporus',
        cropType: 'RUBBER',
        limit: 3,
      });
      expect(rubber.count).toBe(2);
      expect(rubber.items.every((i) => /rigidoporus microporus/i.test(i.title))).toBe(true);
      expect(rubber.items.every((i) => i.referenceType === 'DISEASE_SYMPTOM_REFERENCE')).toBe(true);
      expect(rubber.items.every((i) => i.cropName.includes('Karet'))).toBe(true);

      expect(
        canonicalSourceIdentity(
          'https://commons.wikimedia.org/wiki/File:Rigidoporus_microporus_-_Jardim_Botânico_de_São_Paulo_-_IMG_0313.jpg',
          'https://upload.wikimedia.org/wikipedia/commons/a/af/Rigidoporus_microporus_-_Jardim_Bot%C3%A2nico_de_S%C3%A3o_Paulo_-_IMG_0313.jpg',
        ),
      ).toBe(
        canonicalSourceIdentity(
          'https://commons.wikimedia.org/wiki/File:Rigidoporus_microporus_-_Jardim_Botânico_de_São_Paulo_-_IMG_0313.jpg',
          'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/af/Rigidoporus_microporus_-_Jardim_Bot%C3%A2nico_de_S%C3%A3o_Paulo_-_IMG_0313.jpg/960px-Rigidoporus_microporus_-_Jardim_Bot%C3%A2nico_de_S%C3%A3o_Paulo_-_IMG_0313.jpg',
        ),
      );

      // Registry status must honestly keep knowledgeStatus as PLANNED_EXPANSION
      const summary = getCommodityCatalogSummary();
      const rubberMeta = summary.find((c) => c.code === 'RUBBER');
      const cocoaMeta = summary.find((c) => c.code === 'COCOA');
      expect(rubberMeta?.imageReferenceStatus).toBe('CURATED_AND_LIVE_SEARCH');
      expect(rubberMeta?.knowledgeStatus).toBe('PLANNED_EXPANSION');
      expect(cocoaMeta?.imageReferenceStatus).toBe('CURATED_AND_LIVE_SEARCH');
      expect(cocoaMeta?.knowledgeStatus).toBe('PLANNED_EXPANSION');

      // Cross-commodity leak guard
      jest.spyOn(global, 'fetch').mockResolvedValue({
        ok: true,
        json: async () => ({ query: { pages: {} }, results: [] }),
      } as Response);
      const leakTest = await service.searchImages({
        ownerId: OWNER_A,
        query: 'Rigidoporus microporus',
        cropType: 'CITRUS',
        limit: 3,
      });
      expect(leakTest.count).toBe(0);
    });

    it('returns deterministic Conopomorpha cramerella fixtures without cross-commodity leakage', async () => {
      jest.spyOn(global, 'fetch').mockResolvedValue({
        ok: true,
        json: async () => ({
          query: {
            pages: {
              'cacao-pod': {
                pageid: 200,
                title: 'File:Broken_cacao_pod_Pj_DSC_1589.jpg',
                imageinfo: [{
                  url: 'https://upload.wikimedia.org/wikipedia/commons/6/6c/Broken_cacao_pod_Pj_DSC_1589.jpg',
                  descriptionurl: 'https://commons.wikimedia.org/wiki/File:Broken_cacao_pod_Pj_DSC_1589.jpg',
                  mime: 'image/jpeg',
                  extmetadata: {
                    ImageDescription: { value: 'Cacao pod damaged by Conopomorpha cramerella' },
                    Categories: { value: 'Conopomorpha cramerella|Cacao' },
                  },
                }],
              },
            },
          },
        }),
      } as Response);

      const cocoa = await service.searchImages({
        ownerId: OWNER_A,
        query: 'penggerek buah kakao Conopomorpha cramerella',
        cropType: 'COCOA',
        limit: 3,
      });

      expect(cocoa.count).toBe(2);
      expect(cocoa.items.every((i) => /conopomorpha cramerella/i.test(i.title))).toBe(true);
      expect(cocoa.items.every((i) => i.referenceType === 'DISEASE_SYMPTOM_REFERENCE')).toBe(true);
      expect(cocoa.items.every((i) => i.cropName.includes('Kakao'))).toBe(true);
      expect(cocoa.items.some((i) => /karet|rubber|jeruk|citrus/i.test(i.cropName))).toBe(false);
    });

    it('retains only Chilo sacchariphagus images with explicit scientific identity', async () => {
      jest.spyOn(global, 'fetch').mockResolvedValue({
        ok: true,
        json: async () => ({
          query: {
            pages: {
              'explicit-1': {
                pageid: 300,
                title: 'File:Chilo_sacchariphagus_1.jpg',
                imageinfo: [{
                  url: 'https://upload.wikimedia.org/wikipedia/commons/a/a1/Chilo_sacchariphagus_1.jpg',
                  descriptionurl: 'https://commons.wikimedia.org/wiki/File:Chilo_sacchariphagus_1.jpg',
                  mime: 'image/jpeg',
                  extmetadata: {
                    ImageDescription: { value: 'Chilo sacchariphagus adult moth' },
                    Categories: { value: 'Chilo sacchariphagus' },
                  },
                }],
              },
              'explicit-2': {
                pageid: 301,
                title: 'File:Chilo_sacchariphagus_2.jpg',
                imageinfo: [{
                  url: 'https://upload.wikimedia.org/wikipedia/commons/a/a2/Chilo_sacchariphagus_2.jpg',
                  descriptionurl: 'https://commons.wikimedia.org/wiki/File:Chilo_sacchariphagus_2.jpg',
                  mime: 'image/jpeg',
                  extmetadata: {
                    ObjectName: { value: 'Chilo sacchariphagus' },
                    ImageDescription: { value: 'Sugarcane stem borer specimen' },
                    Categories: { value: 'Chilo sacchariphagus|Sugarcane pests' },
                  },
                }],
              },
              'ambiguous-1': {
                pageid: 302,
                title: 'File:White_moth_with_small_two_points_-_2.jpg',
                imageinfo: [{
                  url: 'https://upload.wikimedia.org/wikipedia/commons/a/a9/White_moth_with_small_two_points_-_2.jpg',
                  descriptionurl: 'https://commons.wikimedia.org/wiki/File:White_moth_with_small_two_points_-_2.jpg',
                  mime: 'image/jpeg',
                  extmetadata: {
                    ImageDescription: { value: 'スジツトガではと思われます。愛知県小牧市で撮影。' },
                  },
                }],
              },
              'ambiguous-2': {
                pageid: 303,
                title: 'File:White_moth_with_small_two_points_-_1.jpg',
                imageinfo: [{
                  url: 'https://upload.wikimedia.org/wikipedia/commons/c/c2/White_moth_with_small_two_points_-_1.jpg',
                  descriptionurl: 'https://commons.wikimedia.org/wiki/File:White_moth_with_small_two_points_-_1.jpg',
                  mime: 'image/jpeg',
                  extmetadata: {
                    ImageDescription: { value: 'スジツトガではと思われます。愛知県小牧市で撮影。' },
                  },
                }],
              },
            },
          },
        }),
      } as Response);

      const chilo = await service.searchImages({
        ownerId: OWNER_A,
        query: 'Chilo sacchariphagus',
        cropType: 'SUGARCANE',
        limit: 4,
      });

      expect(chilo.count).toBe(2);
      expect(chilo.items.every((i) => /chilo sacchariphagus/i.test(`${i.title} ${i.description}`))).toBe(true);
      expect(chilo.items.some((i) => /white moth/i.test(i.title))).toBe(false);
    });
  });
});

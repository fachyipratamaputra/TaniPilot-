import { BadRequestException, ConflictException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  AgentOrchestratorService,
  hasAffirmativeDataSaveClaim,
} from '../agent-orchestrator.service';
import { AiConfigService } from '../ai.config';
import { ConversationMemoryService } from '../conversation-memory.service';
import { FunctionCallingService } from '../function-calling.service';
import { GeminiService } from '../gemini.service';
import { TaskPlannerService } from '../task-planner.service';
import { BlocksService } from '../../blocks/blocks.service';
import { DoseRulesRepository } from '../../database/repositories/dose-rules.repository';
import { FarmRepository } from '../../database/repositories/farm.repository';
import { InventoryRepository } from '../../database/repositories/inventory.repository';
import { DoseRulesService } from '../../dose-rules/dose-rules.service';
import { InventoryService } from '../../inventory/inventory.service';
import { OrchardsService } from '../../orchards/orchards.service';
import { AiDataToolsService, ConfirmationRequiredError } from './ai-data-tools.service';
import { ToolRegistryService } from './tool-registry.service';

const OWNER_A = '11111111-1111-4111-8111-111111111111';
const ORCHARD_A = '22222222-2222-4222-8222-222222222222';
const BLOCK_A = '33333333-3333-4333-8333-333333333333';
const ITEM_A = '44444444-4444-4444-8444-444444444444';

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

describe('AI CREATE/UPDATE Data Tools, Planner & HITL Guards (Unit)', () => {
  describe('TaskPlannerService DATA_MANAGEMENT intent', () => {
    const planner = new TaskPlannerService();

    it('decomposes multi-step orchard + block + inventory setup request', () => {
      const plan = planner.createPlan({
        userMessage:
          'Siapkan kebun jeruk baru, buat satu blok di dalamnya, lalu tambahkan pupuk organik 100 kg dan NPK 50 kg.',
      });

      expect(plan.intent).toBe('DATA_MANAGEMENT');
      expect(plan.complexity).toBe('MULTI_STEP');
      const tools = plan.steps.flatMap((s) => s.suggestedTools);
      expect(tools).toContain('get_orchard_data');
      expect(tools).toContain('create_orchard');
      expect(tools).toContain('create_block');
      expect(tools).toContain('create_inventory_item');
    });

    it('recognizes single create/update prompts without misclassifying health or stock checks', () => {
      expect(
        planner.createPlan({ userMessage: 'Buatkan kebun baru bernama Kebun Jeruk Demo Putra.' })
          .intent,
      ).toBe('DATA_MANAGEMENT');
      expect(
        planner.createPlan({ userMessage: 'Ubah luas blok Jeruk A menjadi 1,5 hektare.' }).intent,
      ).toBe('DATA_MANAGEMENT');
      expect(
        planner.createPlan({
          userMessage: 'Apakah pupuk yang dibutuhkan tersedia di stok kebun saya?',
        }).intent,
      ).toBe('INVENTORY_CHECK');
      expect(
        planner.createPlan({ userMessage: 'Buatkan draft rencana pemupukan untuk tanaman jeruk.' })
          .intent,
      ).toBe('DRAFT_PLANNING');
    });
  });

  describe('hasAffirmativeDataSaveClaim helper', () => {
    it('flags false data creation claims and ignores honest negations', () => {
      expect(
        hasAffirmativeDataSaveClaim('Kebun Jeruk Demo Putra berhasil disimpan ke sistem.'),
      ).toBe(true);
      expect(
        hasAffirmativeDataSaveClaim('Luas blok Jeruk A telah diperbarui menjadi 1,5 ha.'),
      ).toBe(true);
      expect(
        hasAffirmativeDataSaveClaim('Kebun belum disimpan karena lokasi belum diberikan.'),
      ).toBe(false);
      expect(
        hasAffirmativeDataSaveClaim('Item inventaris gagal ditambahkan ke sistem.'),
      ).toBe(false);
      // Draft plan mentioning "Blok A1" inside a quoted title must NOT trigger master-data false positive
      expect(
        hasAffirmativeDataSaveClaim(
          '1 draft "Hari 1 - Inspeksi daun Blok A1" telah disimpan sebagai DRAFT.',
        ),
      ).toBe(false);
    });
  });

  describe('AiDataToolsService safety & duplicate checks', () => {
    it('blocks duplicate orchard, forces PENDING_REVIEW dose rule, and gates adjust_inventory_stock behind confirmation', async () => {
      const orchardsService = {
        create: jest.fn(),
        update: jest.fn(),
      } as unknown as OrchardsService;
      const blocksService = {
        create: jest.fn(),
        update: jest.fn(),
      } as unknown as BlocksService;
      const inventoryService = {
        create: jest.fn(),
        update: jest.fn(),
        recordMovement: jest.fn().mockResolvedValue({
          item: { id: ITEM_A, productName: 'NPK', currentStock: 75, unit: 'kg' },
          movement: { id: 'mov-1', quantityChange: 25, balanceAfter: 75 },
        }),
      } as unknown as InventoryService;
      const doseRulesService = {
        create: jest.fn().mockImplementation(async (_owner, dto) => ({
          id: 'rule-1',
          ...dto,
        })),
      } as unknown as DoseRulesService;
      const farm = {
        listOrchards: jest.fn().mockResolvedValue([
          { id: ORCHARD_A, name: 'Kebun Jeruk Demo Putra', location: 'Batu', primaryCrop: 'CITRUS' },
        ]),
        getOrchard: jest.fn(),
        listBlocks: jest.fn().mockResolvedValue([]),
        getBlock: jest.fn(),
      } as unknown as FarmRepository;
      const inventory = {
        listItems: jest.fn().mockResolvedValue([]),
        getItem: jest.fn().mockResolvedValue({
          id: ITEM_A,
          productName: 'NPK',
          currentStock: 50,
          unit: 'kg',
        }),
      } as unknown as InventoryRepository;
      const doseRules = {
        listRules: jest.fn().mockResolvedValue([]),
      } as unknown as DoseRulesRepository;

      const service = new AiDataToolsService(
        orchardsService,
        blocksService,
        inventoryService,
        doseRulesService,
        farm,
        inventory,
        doseRules,
      );

      // Duplicate orchard rejected (case-insensitive)
      await expect(
        service.createOrchard(OWNER_A, {
          name: 'kebun jeruk demo putra',
          location: 'Batu',
        }),
      ).rejects.toThrow(ConflictException);

      // Dose rule created by AI is ALWAYS PENDING_REVIEW
      const ruleRes = await service.createDoseRule(OWNER_A, {
        targetCrop: 'CITRUS',
        targetPestOrDisease: 'Kutu daun',
        productName: 'Abamektin',
        doseAmount: 0.5,
        doseUnit: 'ml/L',
        applicationMethod: 'Semprot bawah daun',
        sourceReference: 'Label resmi',
      });
      expect(ruleRes.createdDoseRule.verificationStatus).toBe('PENDING_REVIEW');
      expect(ruleRes.createdDoseRule.isSimulation).toBe(false);

      // Stock adjustment WITHOUT server confirmation throws ConfirmationRequiredError
      await expect(
        service.adjustInventoryStock(
          OWNER_A,
          {
            itemId: ITEM_A,
            movementType: 'IN',
            quantityChange: 25,
            referenceNote: 'Beli baru',
          },
          false,
        ),
      ).rejects.toThrow(ConfirmationRequiredError);
      expect(inventoryService.recordMovement).not.toHaveBeenCalled();

      // Negative resulting stock rejected
      await expect(
        service.adjustInventoryStock(
          OWNER_A,
          {
            itemId: ITEM_A,
            movementType: 'ADJUSTMENT',
            quantityChange: -999,
            referenceNote: 'Koreksi salah',
          },
          true,
        ),
      ).rejects.toThrow(BadRequestException);

      // Confirmed adjustment executes recordMovement
      const adjusted = await service.adjustInventoryStock(
        OWNER_A,
        {
          itemId: ITEM_A,
          movementType: 'IN',
          quantityChange: 25,
          referenceNote: 'Beli baru',
        },
        true,
      );
      expect(adjusted.movement.balanceAfter).toBe(75);
      expect(inventoryService.recordMovement).toHaveBeenCalledTimes(1);
    });
  });

  describe('ToolRegistryService permissions & validation', () => {
    it('allows update_inventory_item, blocks delete/approve/update_inventory_stock, and accepts comma decimal area', async () => {
      const legacyMock = { executeTool: jest.fn() } as unknown as FunctionCallingService;
      const dataToolsMock = {
        updateInventoryItem: jest.fn().mockResolvedValue({ id: ITEM_A }),
        updateBlock: jest.fn().mockResolvedValue({ id: BLOCK_A }),
      } as unknown as AiDataToolsService;

      const registry = new ToolRegistryService(
        legacyMock,
        undefined,
        undefined,
        undefined,
        dataToolsMock,
      );

      // Blocked dangerous operations remain blocked
      for (const bad of ['update_inventory_stock', 'delete_orchard', 'delete_block', 'approve_work']) {
        const res = await registry.executeTool(OWNER_A, bad, {});
        expect(res.ok).toBe(false);
        expect(res.status).toBe('BLOCKED');
      }

      // update_inventory_item allowed (metadata only)
      const invUpdate = await registry.executeTool(OWNER_A, 'update_inventory_item', {
        itemId: ITEM_A,
        minimumStock: 10,
      });
      expect(invUpdate.ok).toBe(true);

      // Comma decimal ("1,5") accepted & spoofed ownerId stripped
      const blkUpdate = await registry.executeTool(OWNER_A, 'update_block_data', {
        blockId: BLOCK_A,
        areaHa: '1,5',
        ownerId: 'spoofed-owner-id',
      });
      expect(blkUpdate.ok).toBe(true);
      expect(dataToolsMock.updateBlock).toHaveBeenCalledWith(
        OWNER_A,
        expect.objectContaining({ blockId: BLOCK_A, areaHa: 1.5 }),
      );
      expect(
        (dataToolsMock.updateBlock as jest.Mock).mock.calls[0][1].ownerId,
      ).toBeUndefined();
    });
  });

  describe('AgentOrchestratorService false data save claim guard', () => {
    it('corrects hallucinated orchard/block save claim when mutatedRecords=0', async () => {
      const gemini = {
        generateChatTurn: jest
          .fn()
          .mockResolvedValueOnce({
            functionCalls: [],
            text: 'Kebun Jeruk Demo Putra berhasil disimpan ke Firestore.',
          }),
      } as unknown as GeminiService;
      const fcMock = { getToolDeclarations: () => [], executeTool: jest.fn() } as unknown as FunctionCallingService;

      const orchestrator = new AgentOrchestratorService(
        gemini,
        fcMock,
        makeAiConfig(),
        undefined,
        new TaskPlannerService(),
        new ConversationMemoryService(),
      );

      const output = await orchestrator.runChatTurn({
        ownerId: OWNER_A,
        history: [],
        userMessage: 'Buatkan kebun baru bernama Kebun Jeruk Demo Putra di Malang',
      });

      expect(output.mutatedRecords).toHaveLength(0);
      expect(output.replyText).toContain('BELUM tersimpan');
      expect(output.dataGaps.some((g) => g.includes('0 dokumen ditulis'))).toBe(true);
    });

    it('adds partial-failure notice when orchard succeeds but block fails and model omits failure', async () => {
      const gemini = {
        generateChatTurn: jest
          .fn()
          .mockResolvedValueOnce({
            functionCalls: [
              {
                id: 'c-1',
                name: 'create_orchard',
                args: { name: 'Kebun Baru', location: 'Batu' },
              },
              {
                id: 'c-2',
                name: 'create_block',
                args: { orchardId: ORCHARD_A, name: 'Blok Gagal', areaHa: 1 },
              },
            ],
          })
          .mockResolvedValueOnce({
            functionCalls: [],
            text: 'Seluruh persiapan kebun Anda telah selesai.',
          }),
      } as unknown as GeminiService;

      const legacyMock = {
        getToolDeclarations: () => [],
        executeTool: jest.fn(),
      } as unknown as FunctionCallingService;
      const dataToolsMock = {
        createOrchard: jest.fn().mockResolvedValue({
          id: ORCHARD_A,
          createdOrchard: { id: ORCHARD_A, name: 'Kebun Baru' },
          mutatedRecord: {
            entityType: 'Orchard',
            action: 'CREATED',
            id: ORCHARD_A,
            label: 'Kebun Baru',
          },
        }),
        createBlock: jest.fn().mockRejectedValue(new Error('Kebun induk tidak ditemukan.')),
      } as unknown as AiDataToolsService;

      const registry = new ToolRegistryService(
        legacyMock,
        undefined,
        undefined,
        undefined,
        dataToolsMock,
      );

      const orchestrator = new AgentOrchestratorService(
        gemini,
        legacyMock,
        makeAiConfig(),
        registry,
        new TaskPlannerService(),
        new ConversationMemoryService(),
      );

      const output = await orchestrator.runChatTurn({
        ownerId: OWNER_A,
        history: [],
        userMessage: 'Siapkan kebun baru di Batu beserta blok Blok Gagal 1 ha.',
      });

      expect(output.mutatedRecords).toHaveLength(1);
      expect(output.replyText).toContain('Catatan Hasil Sebagian');
      expect(output.replyText).toContain(ORCHARD_A);
      expect(output.replyText).toContain('1 tahap gagal diproses');
    });
  });
});

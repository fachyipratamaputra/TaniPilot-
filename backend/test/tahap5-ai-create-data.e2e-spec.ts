import 'dotenv/config';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { randomUUID } from 'crypto';
import { AppModule } from '../src/app.module';
import { AgentOrchestratorService } from '../src/ai/agent-orchestrator.service';
import { GeminiChatService } from '../src/ai/gemini-chat.service';
import { GeminiService } from '../src/ai/gemini.service';
import { ToolRegistryService } from '../src/ai/tools/tool-registry.service';
import { SupabaseService, VerifiedSupabaseUser } from '../src/common/supabase.service';
import { ActivityRepository } from '../src/database/repositories/activity.repository';
import { DoseRulesRepository } from '../src/database/repositories/dose-rules.repository';
import { FarmRepository } from '../src/database/repositories/farm.repository';
import { InventoryRepository } from '../src/database/repositories/inventory.repository';
import { clearFirestore } from './emulator';

describe('Tahap 5 AI Agent CREATE/UPDATE Data & Confirmed Stock (Firestore Emulator)', () => {
  let app: INestApplication;
  let orchestrator: AgentOrchestratorService;
  let chatService: GeminiChatService;
  let geminiService: GeminiService;
  let toolRegistry: ToolRegistryService;
  let farm: FarmRepository;
  let inventory: InventoryRepository;
  let doseRules: DoseRulesRepository;
  let activity: ActivityRepository;

  const userAId = randomUUID();
  const userBId = randomUUID();

  beforeAll(async () => {
    const testSupabaseUsers: Record<string, VerifiedSupabaseUser> = {};
    const supabaseTestStub = {
      getStatus: () => ({
        configured: true,
        hasServiceRole: false,
        storageBucket: 'plant-detections',
      }),
      isStorageConfigured: () => false,
      verifyAccessToken: async (token: string) => testSupabaseUsers[token] ?? null,
      uploadPrivateObject: async () => {
        throw new Error('Supabase Storage test stub.');
      },
      deletePrivateObject: async () => undefined,
      createSignedUrl: async () => null,
    };

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(SupabaseService)
      .useValue(supabaseTestStub)
      .compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );

    await clearFirestore();
    await app.init();

    orchestrator = app.get(AgentOrchestratorService);
    chatService = app.get(GeminiChatService);
    geminiService = app.get(GeminiService);
    toolRegistry = app.get(ToolRegistryService);
    farm = app.get(FarmRepository);
    inventory = app.get(InventoryRepository);
    doseRules = app.get(DoseRulesRepository);
    activity = app.get(ActivityRepository);
  });

  afterAll(async () => {
    await app?.close();
  });

  it('creates orchard -> block -> inventory items in sequence, verifies via GET, prevents duplicates, updates block, and enforces owner isolation', async () => {
    // 1. Create orchard (real Firestore document)
    const orchardRes = await toolRegistry.executeTool(userAId, 'create_orchard', {
      name: 'Kebun Jeruk Demo Putra',
      location: 'Batu, Jawa Timur',
      primaryCrop: 'CITRUS',
      totalAreaHa: 3,
      ownerId: userBId, // Attempted spoof MUST be ignored
    });
    expect(orchardRes.ok).toBe(true);
    const orchardId = (orchardRes.data as { id: string }).id;
    expect(orchardId).toBeTruthy();

    // Verify stored under userAId (not spoofed userBId)
    const storedOrchard = await farm.getOrchard(userAId, orchardId);
    expect(storedOrchard.ownerId).toBe(userAId);
    expect(storedOrchard.name).toBe('Kebun Jeruk Demo Putra');

    // Duplicate orchard rejected
    const dupOrchard = await toolRegistry.executeTool(userAId, 'create_orchard', {
      name: 'kebun jeruk demo putra',
      location: 'Batu',
    });
    expect(dupOrchard.ok).toBe(false);
    expect(dupOrchard.error).toContain(orchardId);

    // 2. Create block linked to real orchardId
    const blockRes = await toolRegistry.executeTool(userAId, 'create_block', {
      orchardId,
      name: 'Jeruk A',
      areaHa: 1,
      plantCount: 250,
    });
    expect(blockRes.ok).toBe(true);
    const blockId = (blockRes.data as { id: string }).id;
    expect(blockId).toBeTruthy();

    // Duplicate block in same orchard rejected
    const dupBlock = await toolRegistry.executeTool(userAId, 'create_block', {
      orchardId,
      name: 'jeruk a',
      areaHa: 2,
    });
    expect(dupBlock.ok).toBe(false);

    // 3. Create inventory items: Pupuk Organik 100 kg & NPK 50 kg
    const orgRes = await toolRegistry.executeTool(userAId, 'create_inventory_item', {
      productName: 'Pupuk Organik',
      category: 'FERTILIZER',
      unit: 'kg',
      initialStock: 100,
      minimumStock: 20,
    });
    expect(orgRes.ok).toBe(true);
    const orgItemId = (orgRes.data as { id: string }).id;

    const npkRes = await toolRegistry.executeTool(userAId, 'create_inventory_item', {
      productName: 'NPK',
      category: 'FERTILIZER',
      unit: 'kg',
      initialStock: 50,
      minimumStock: 10,
    });
    expect(npkRes.ok).toBe(true);
    const npkItemId = (npkRes.data as { id: string }).id;

    // Duplicate inventory rejected
    const dupInv = await toolRegistry.executeTool(userAId, 'create_inventory_item', {
      productName: 'npk',
      category: 'FERTILIZER',
      unit: 'kg',
      initialStock: 10,
    });
    expect(dupInv.ok).toBe(false);

    // 4. Read back via GET tools
    const getOrchards = await toolRegistry.executeTool(userAId, 'get_orchard_data', {});
    expect(getOrchards.ok).toBe(true);
    const orchards = (getOrchards.data as { orchards: Array<{ id: string; blocks: Array<{ id: string }> }> }).orchards;
    expect(orchards.some((o) => o.id === orchardId && o.blocks.some((b) => b.id === blockId))).toBe(true);

    const getInv = await toolRegistry.executeTool(userAId, 'get_inventory_data', {});
    const invItems = (getInv.data as { items: Array<{ id: string; currentStock: number }> }).items;
    expect(invItems.find((i) => i.id === orgItemId)?.currentStock).toBe(100);
    expect(invItems.find((i) => i.id === npkItemId)?.currentStock).toBe(50);

    // 5. Update block area 1 -> 1.5 ha & inventory metadata (stock untouched!)
    const updBlock = await toolRegistry.executeTool(userAId, 'update_block_data', {
      blockId,
      areaHa: '1,5',
    });
    expect(updBlock.ok).toBe(true);
    expect((await farm.getBlock(userAId, blockId)).areaHa).toBe(1.5);

    const updInv = await toolRegistry.executeTool(userAId, 'update_inventory_item', {
      itemId: npkItemId,
      minimumStock: 15,
      notes: 'Simpan di tempat kering',
    });
    expect(updInv.ok).toBe(true);
    const npkAfterMeta = await inventory.getItem(userAId, npkItemId);
    expect(npkAfterMeta.minimumStock).toBe(15);
    expect(npkAfterMeta.currentStock).toBe(50); // Stock unchanged!

    // 6. Create dose rule -> strictly PENDING_REVIEW
    const ruleRes = await toolRegistry.executeTool(userAId, 'create_dose_rule', {
      targetCrop: 'CITRUS',
      targetPestOrDisease: 'Kutu daun',
      productName: 'Insektisida Uji',
      doseAmount: 0.5,
      doseUnit: 'ml/liter air',
      applicationMethod: 'Semprot bawah daun',
      sourceReference: 'Label resmi produk',
    });
    expect(ruleRes.ok).toBe(true);
    const ruleId = (ruleRes.data as { id: string }).id;
    expect(ruleId).toBeTruthy();
    expect((ruleRes.data as { createdDoseRule: { verificationStatus: string } }).createdDoseRule.verificationStatus).toBe('PENDING_REVIEW');

    // Stored in Firestore as PENDING_REVIEW and NOT leaked as VERIFIED in get_dose_rules
    const storedRule = await doseRules.getRule(userAId, ruleId);
    expect(storedRule.verificationStatus).toBe('PENDING_REVIEW');
    const verifiedRulesRes = await toolRegistry.executeTool(userAId, 'get_dose_rules', {
      targetCrop: 'CITRUS',
    });
    expect(verifiedRulesRes.ok).toBe(true);
    const verifiedRules = (verifiedRulesRes.data as { rules: Array<{ id: string }> }).rules;
    expect(verifiedRules.some((r) => r.id === ruleId)).toBe(false);

    // Log real emulator Firestore IDs for verification report
    console.info('[E2E-CREATED-IDS]', {
      orchardId,
      blockId,
      orgItemId,
      npkItemId,
      ruleId,
    });

    // 7. Owner isolation: User B cannot modify or create inside User A's records
    expect((await toolRegistry.executeTool(userBId, 'update_orchard_data', { orchardId, name: 'Bajakan' })).ok).toBe(false);
    expect((await toolRegistry.executeTool(userBId, 'create_block', { orchardId, name: 'Blok B', areaHa: 1 })).ok).toBe(false);
    expect((await toolRegistry.executeTool(userBId, 'update_block_data', { blockId, areaHa: 9 })).ok).toBe(false);
    expect((await toolRegistry.executeTool(userBId, 'update_inventory_item', { itemId: npkItemId, notes: 'x' })).ok).toBe(false);

    // 8. Audit logs written for created documents
    const orchardLogs = await activity.listAuditLogsForEntity(userAId, 'Orchard', orchardId);
    expect(orchardLogs.some((l) => l.action === 'CREATE_ORCHARD' && l.actorType === 'AI_AGENT')).toBe(true);
    const blockLogs = await activity.listAuditLogsForEntity(userAId, 'Block', blockId);
    expect(blockLogs.some((l) => l.action === 'CREATE_BLOCK')).toBe(true);
    expect(blockLogs.some((l) => l.action === 'UPDATE_BLOCK')).toBe(true);
  });

  it('requires explicit confirmation for adjust_inventory_stock via GeminiChatService and executes safely after confirmation', async () => {
    const item = await inventory.createItem(userAId, {
      productName: 'Pupuk Urea Konfirmasi',
      category: 'FERTILIZER',
      activeIngredient: null,
      currentStock: 40,
      unit: 'kg',
      minimumStock: 10,
      notes: null,
      isSimulation: false,
    });

    const generateSpy = jest
      .spyOn(geminiService, 'generateChatTurnWithMeta')
      .mockResolvedValueOnce({
        model: 'gemini-e2e-stub',
        response: {
          functionCalls: [
            {
              id: 'stk-1',
              name: 'adjust_inventory_stock',
              args: {
                itemId: item.id,
                movementType: 'IN',
                quantityChange: 25,
                referenceNote: 'Pembelian batch Desember',
              },
            },
          ],
        } as never,
      })
      .mockResolvedValueOnce({
        model: 'gemini-e2e-stub',
        response: {
          functionCalls: [],
          text: 'Mohon konfirmasi penambahan stok 25 kg Pupuk Urea Konfirmasi terlebih dahulu.',
        } as never,
      });

    try {
      // Turn 1: AI proposes stock adjustment -> server HOLDS with CONFIRMATION_REQUIRED
      const turn1 = await chatService.sendMessage(userAId, {
        message: 'Tambahkan stok Pupuk Urea Konfirmasi sebanyak 25 kg',
      });
      expect(turn1.pendingConfirmation).toBeTruthy();
      expect(turn1.pendingConfirmation?.toolName).toBe('adjust_inventory_stock');
      expect((await inventory.getItem(userAId, item.id)).currentStock).toBe(40); // Unchanged!

      // Turn 2: User clicks Confirm -> executes Firestore transaction deterministically
      const turn2 = await chatService.sendMessage(userAId, {
        conversationId: turn1.conversationId,
        message: 'Ya, konfirmasi dan jalankan perubahan stok ini.',
        confirmPendingAction: true,
      });
      expect(turn2.pendingConfirmation).toBeNull();
      expect(turn2.mutatedRecords).toHaveLength(1);
      expect(turn2.mutatedRecords[0].action).toBe('STOCK_ADJUSTED');
      expect((await inventory.getItem(userAId, item.id)).currentStock).toBe(65);

      const movements = await inventory.listMovements(userAId, { itemId: item.id, limit: 10 });
      expect(movements.some((m) => m.quantityChange === 25 && m.balanceAfter === 65)).toBe(true);

      const logs = await activity.listAuditLogsForEntity(userAId, 'InventoryItem', item.id);
      expect(logs.some((l) => l.action === 'ADJUST_INVENTORY_STOCK' && l.actorType === 'USER_CONFIRMED_AI')).toBe(true);
    } finally {
      generateSpy.mockRestore();
    }
  });

  it('orchestrates partial failure honestly (orchard saved, block failed -> reports both without false claim)', async () => {
    const generateSpy = jest
      .spyOn(geminiService, 'generateChatTurnWithMeta')
      .mockResolvedValueOnce({
        model: 'gemini-e2e-stub',
        response: {
          functionCalls: [
            {
              id: 'c-o1',
              name: 'create_orchard',
              args: {
                name: 'Kebun Parsial E2E',
                location: 'Malang',
                primaryCrop: 'CITRUS',
              },
            },
          ],
        } as never,
      })
      .mockResolvedValueOnce({
        model: 'gemini-e2e-stub',
        response: {
          functionCalls: [
            {
              id: 'c-b1',
              name: 'create_block',
              args: {
                orchardId: randomUUID(), // non-existent orchard -> fails
                name: 'Blok Gagal',
                areaHa: 1,
              },
            },
          ],
        } as never,
      })
      .mockResolvedValueOnce({
        model: 'gemini-e2e-stub',
        response: {
          functionCalls: [],
          text: 'Kebun Parsial E2E berhasil disimpan, namun Blok Gagal belum berhasil dibuat karena kebun induk tidak ditemukan.',
        } as never,
      });

    try {
      const result = await orchestrator.runChatTurn({
        ownerId: userAId,
        history: [],
        userMessage: 'Siapkan Kebun Parsial E2E di Malang dan buat Blok Gagal 1 ha.',
      });

      expect(result.mutatedRecords).toHaveLength(1);
      expect(result.mutatedRecords[0].entityType).toBe('Orchard');
      expect(result.dataGaps.some((g) => g.includes('tidak ditemukan'))).toBe(true);
      // Already-saved orchard is preserved (not silently deleted)
      const persisted = await farm.getOrchard(userAId, result.mutatedRecords[0].id);
      expect(persisted.name).toBe('Kebun Parsial E2E');
    } finally {
      generateSpy.mockRestore();
    }
  });

  it('catches hallucinated CREATE save claim when tool fails or is not invoked', async () => {
    const generateSpy = jest
      .spyOn(geminiService, 'generateChatTurnWithMeta')
      .mockResolvedValueOnce({
        model: 'gemini-e2e-stub',
        response: {
          functionCalls: [],
          text: 'Kebun Baru Halusinasi telah berhasil disimpan ke database.',
        } as never,
      });

    try {
      const guarded = await orchestrator.runChatTurn({
        ownerId: userAId,
        history: [],
        userMessage: 'Buatkan kebun baru bernama Kebun Baru Halusinasi di Batu',
      });
      expect(guarded.mutatedRecords).toHaveLength(0);
      expect(guarded.replyText).toContain('BELUM tersimpan');
    } finally {
      generateSpy.mockRestore();
    }
  });
});

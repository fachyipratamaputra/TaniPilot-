import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { randomUUID } from 'crypto';
import { FunctionCallingService } from '../src/ai/function-calling.service';
import { ApprovalWorkflowRepository } from '../src/approvals/approval-workflow.repository';
import { BlocksService } from '../src/blocks/blocks.service';
import { VerificationStatus, WorkType } from '../src/common/domain.enums';
import { DatabaseModule } from '../src/database/database.module';
import { TaniPilotDataService } from '../src/database/repositories/tanipilot-data.service';
import { DoseRulesService } from '../src/dose-rules/dose-rules.service';
import { InventoryService } from '../src/inventory/inventory.service';
import { OrchardsService } from '../src/orchards/orchards.service';
import { WeatherService } from '../src/weather/weather.service';
import { clearFirestore } from './emulator';

describe('Domain services di atas Firestore (ownership, stok, dosis, AI draft)', () => {
  let moduleRef: TestingModule;
  let orchards: OrchardsService;
  let blocks: BlocksService;
  let inventory: InventoryService;
  let doseRules: DoseRulesService;
  let tools: FunctionCallingService;
  let data: TaniPilotDataService;
  const ownerA = randomUUID();
  const ownerB = randomUUID();

  beforeAll(async () => {
    await clearFirestore();
    moduleRef = await Test.createTestingModule({
      imports: [DatabaseModule],
      providers: [
        OrchardsService,
        BlocksService,
        InventoryService,
        DoseRulesService,
        WeatherService,
        ApprovalWorkflowRepository,
        FunctionCallingService,
      ],
    }).compile();
    await moduleRef.init();
    orchards = moduleRef.get(OrchardsService);
    blocks = moduleRef.get(BlocksService);
    inventory = moduleRef.get(InventoryService);
    doseRules = moduleRef.get(DoseRulesService);
    tools = moduleRef.get(FunctionCallingService);
    data = moduleRef.get(TaniPilotDataService);
  });

  afterAll(async () => {
    await moduleRef?.close();
  });

  const ruleDto = {
    targetCrop: 'CITRUS' as const,
    targetPestOrDisease: 'Kutu daun',
    productName: 'Produk',
    doseAmount: 1,
    doseUnit: 'ml/L',
    applicationMethod: 'Semprot',
    sourceReference: 'Label resmi',
  };

  it('menegakkan kepemilikan kebun dan blok', async () => {
    const orchard = await orchards.create(ownerA, { name: 'Kebun A', location: 'Batu' });
    const block = await blocks.create(ownerA, { orchardId: orchard.id, name: 'A1', areaHa: 1 });

    await expect(orchards.findOneOwned(ownerB, orchard.id)).rejects.toThrow(ForbiddenException);
    await expect(blocks.findOneOwned(ownerB, block.id)).rejects.toThrow(ForbiddenException);
    await expect(
      blocks.create(ownerB, { orchardId: orchard.id, name: 'Blok Ilegal', areaHa: 1.2 }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('mencatat StockMovement dan menolak stok negatif', async () => {
    const item = await inventory.create(ownerA, {
      productName: 'NPK',
      category: 'FERTILIZER',
      initialStock: 20,
      unit: 'kg',
      minimumStock: 25,
    });
    const moved = await inventory.recordMovement(ownerA, {
      itemId: item.id,
      movementType: 'IN',
      quantityChange: 30,
    });
    expect(moved.item.currentStock).toBe(50);
    expect(moved.item.isLowStock).toBe(false);
    await expect(
      inventory.recordMovement(ownerA, {
        itemId: item.id,
        movementType: 'ADJUSTMENT',
        quantityChange: -51,
      }),
    ).rejects.toThrow(BadRequestException);
    await expect(
      inventory.recordMovement(ownerB, {
        itemId: item.id,
        movementType: 'IN',
        quantityChange: 10,
      }),
    ).rejects.toThrow(ForbiddenException);
    expect(await inventory.listMovements(ownerA, item.id)).toHaveLength(2);
  });

  it('mencegah aturan dosis simulasi menjadi VERIFIED', async () => {
    await expect(
      doseRules.create(ownerA, {
        ...ruleDto,
        verificationStatus: VerificationStatus.VERIFIED,
        isSimulation: true,
      }),
    ).rejects.toThrow(BadRequestException);
    const sim = await doseRules.create(ownerA, { ...ruleDto, isSimulation: true });
    await expect(
      doseRules.update(ownerA, sim.id, { verificationStatus: VerificationStatus.VERIFIED }),
    ).rejects.toThrow(BadRequestException);
    await expect(
      doseRules.update(ownerA, sim.id, {
        isSimulation: false,
        verificationStatus: VerificationStatus.SIMULATION_ONLY,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('urutan aturan dosis mengikuti urutan enum PostgreSQL lama', async () => {
    await doseRules.create(ownerA, { ...ruleDto, verificationStatus: 'PENDING_REVIEW' });
    await doseRules.create(ownerA, { ...ruleDto, verificationStatus: 'VERIFIED' });
    const statuses = (await doseRules.findAllByOwner(ownerA)).map((r) => r.verificationStatus);
    expect(statuses).toEqual(['VERIFIED', 'PENDING_REVIEW', 'SIMULATION_ONLY']);
  });

  it('tool AI: tolak tool liar, lintas akun, dosis simulasi; draft tidak mengurangi stok', async () => {
    const orchard = await orchards.create(ownerA, { name: 'Kebun AI', location: 'Batu' });
    const block = await blocks.create(ownerA, { orchardId: orchard.id, name: 'AI-1', areaHa: 1 });
    const item = await inventory.create(ownerA, {
      productName: 'Stok AI',
      category: 'FERTILIZER',
      initialStock: 10,
      unit: 'kg',
      minimumStock: 1,
    });
    const sim = await doseRules.create(ownerA, { ...ruleDto, isSimulation: true });
    const verified = await doseRules.create(ownerA, {
      ...ruleDto,
      verificationStatus: 'VERIFIED',
    });
    const base = {
      blockId: block.id,
      title: 'Inspeksi rutin',
      workType: WorkType.INSPECTION,
      scheduledAt: '2026-12-25T08:00:00Z',
      recommendationReason: 'Berdasarkan histori pengamatan.',
    };

    const unknown = await tools.executeTool(ownerA, 'approve_and_deduct_stock', {});
    expect(unknown.error).toContain('tidak diizinkan');
    expect((await tools.executeTool(ownerB, 'create_draft_work_plan', base)).ok).toBe(false);
    const bad = await tools.executeTool(ownerA, 'create_draft_work_plan', {
      ...base,
      doseRuleId: sim.id,
    });
    expect(bad.error).toContain('simulasi');

    const created = await tools.executeTool(ownerA, 'create_draft_work_plan', {
      ...base,
      doseRuleId: verified.id,
      inventoryItemId: item.id,
      plannedQuantity: 3,
      plannedUnit: 'kg',
    });
    expect(created.ok).toBe(true);
    const draft = (created.data as { createdDraft: { inventoryItem: { currentStock: number } } }).createdDraft;
    expect(draft).toMatchObject({ status: 'DRAFT', generatedByAi: true, isSimulation: false });
    expect(draft.inventoryItem.currentStock).toBe(10);
    expect((await data.getInventoryItem(ownerA, item.id)).currentStock).toBe(10);
    const logs = await data.listAuditLogs(ownerA);
    expect(logs[0]).toMatchObject({ action: 'CREATE_DRAFT_WORK_PLAN', actorType: 'AI_AGENT' });

    const listed = await tools.executeTool(ownerA, 'get_work_schedule', {});
    expect((listed.data as { count: number }).count).toBe(1);
    const report = await tools.executeTool(ownerA, 'generate_work_report', { periodDays: 7 });
    expect(report.ok).toBe(true);
  });
});

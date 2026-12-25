import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { randomUUID } from 'crypto';
import { DatabaseModule } from '../src/database/database.module';
import { FirestoreService } from '../src/database/firestore/firestore.service';
import { FarmRepository } from '../src/database/repositories/farm.repository';
import { DoseRulesRepository } from '../src/database/repositories/dose-rules.repository';
import { InventoryRepository } from '../src/database/repositories/inventory.repository';
import { TaniPilotDataService } from '../src/database/repositories/tanipilot-data.service';
import { UsersRepository } from '../src/database/repositories/users.repository';
import { clearFirestore } from './emulator';

describe('Kontrak data Firestore: relasi, approval, realisasi, audit', () => {
  let moduleRef: TestingModule;
  let data: TaniPilotDataService;
  let farm: FarmRepository;
  let inventory: InventoryRepository;
  let doseRules: DoseRulesRepository;
  let users: UsersRepository;
  let firestore: FirestoreService;
  const ownerA = randomUUID();
  const ownerB = randomUUID();

  beforeAll(async () => {
    await clearFirestore();
    moduleRef = await Test.createTestingModule({ imports: [DatabaseModule] }).compile();
    await moduleRef.init();
    data = moduleRef.get(TaniPilotDataService);
    farm = moduleRef.get(FarmRepository);
    inventory = moduleRef.get(InventoryRepository);
    doseRules = moduleRef.get(DoseRulesRepository);
    users = moduleRef.get(UsersRepository);
    firestore = moduleRef.get(FirestoreService);
  });

  afterAll(async () => {
    await moduleRef?.close();
  });

  async function scenario(stock = 100) {
    const orchard = await farm.createOrchard(ownerA, {
      name: 'Kebun',
      location: 'Batu',
      latitude: null,
      longitude: null,
      totalAreaHa: 1.25,
      primaryCrop: 'CITRUS',
      conditionNotes: null,
      isSimulation: false,
    });
    const block = await farm.createBlock(ownerA, {
      orchardId: orchard.id,
      name: 'Blok',
      areaHa: 0.1 + 0.2,
      cropType: 'CITRUS',
      plantCount: 10,
      plantAgeMonths: null,
      plantedAt: new Date('2024-06-15T00:00:00.000Z'),
      latitude: null,
      longitude: null,
      conditionNotes: null,
      isSimulation: false,
    });
    const item = await inventory.createItem(ownerA, {
      productName: 'NPK',
      category: 'FERTILIZER',
      activeIngredient: null,
      currentStock: stock,
      unit: 'kg',
      minimumStock: 1,
      notes: null,
      isSimulation: false,
    });
    const draft = await data.saveDraft(ownerA, {
      blockId: block.id,
      inventoryItemId: item.id,
      title: 'Pupuk',
      workType: 'FERTILIZATION',
      scheduledAt: new Date('2026-12-26T01:00:00.000Z'),
      plannedQuantity: 15,
      plannedUnit: 'kg',
    });
    return { orchard, block, item, draft };
  }

  const approve = (scheduleId: string) =>
    data.saveApproval(ownerA, {
      workScheduleId: scheduleId,
      decision: 'APPROVED',
      nextStatus: 'APPROVED',
    });

  const realize = (scheduleId: string, idempotencyKey: string, quantity = 15) =>
    data.confirmRealization(ownerA, {
      workScheduleId: scheduleId,
      idempotencyKey,
      actualDate: new Date('2026-12-26T03:00:00.000Z'),
      actualQuantityUsed: quantity,
      quantityUnit: 'kg',
    });

  const stockOf = async (id: string) => (await data.getInventoryItem(ownerA, id)).currentStock;

  const outMovements = async (itemId: string) =>
    (await inventory.listMovements(ownerA, { itemId, limit: 100 })).filter(
      (m) => m.movementType === 'OUT_REALIZATION',
    );

  it('mempertahankan tanggal, presisi angka, dan referensi', async () => {
    const { block, orchard } = await scenario();
    const stored = await data.getBlock(ownerA, block.id.toUpperCase());
    expect(stored.plantedAt).toEqual(new Date('2024-06-15T00:00:00.000Z'));
    expect(stored.areaHa).toBe(0.1 + 0.2);
    expect(stored.orchardId).toBe(orchard.id);
    expect(stored).toEqual(block);
  });

  it('menolak akses pengguna lain lewat ID di seluruh kontrak', async () => {
    const { orchard, block, item, draft } = await scenario();
    const conversation = await data.createConversation(ownerA, 'Obrolan');
    for (const attempt of [
      () => data.getOrchard(ownerB, orchard.id),
      () => data.getBlock(ownerB, block.id),
      () => data.getInventoryItem(ownerB, item.id),
      () => data.getWorkSchedule(ownerB, draft.id),
      () => data.listApprovals(ownerB, draft.id),
      () => data.getRealization(ownerB, draft.id),
      () => data.listMessages(ownerB, conversation.id),
      () => data.appendMessage(ownerB, conversation.id, { role: 'USER', content: 'x' }),
      () => data.saveApproval(ownerB, { workScheduleId: draft.id, decision: 'APPROVED' }),
      () =>
        data.confirmRealization(ownerB, {
          workScheduleId: draft.id,
          idempotencyKey: 'kunci-b',
          actualDate: new Date(),
          actualQuantityUsed: 1,
        }),
      () =>
        data.saveDraft(ownerB, {
          blockId: block.id,
          title: 'x',
          workType: 'PRUNING',
          scheduledAt: new Date(),
        }),
    ]) {
      await expect(attempt()).rejects.toThrow(ForbiddenException);
    }
    expect(await data.listOrchards(ownerB)).toEqual([]);
    expect(await data.listAuditLogs(ownerB)).toEqual([]);
    await expect(data.getBlock(ownerA, randomUUID())).rejects.toThrow(NotFoundException);
    await expect(data.getBlock(ownerA, 'a/b')).rejects.toThrow(NotFoundException);
  });

  it('approval tidak mengurangi stok dan mencatat audit log', async () => {
    const { item, draft } = await scenario();
    await approve(draft.id);
    expect(await stockOf(item.id)).toBe(100);
    expect(await outMovements(item.id)).toHaveLength(0);
    expect((await data.getWorkSchedule(ownerA, draft.id)).status).toBe('APPROVED');
    expect(await data.listApprovals(ownerA, draft.id)).toHaveLength(1);
    expect((await data.listAuditLogs(ownerA))[0].action).toBe('RECORD_APPROVAL');
  });

  it('menolak realisasi untuk jadwal yang belum APPROVED', async () => {
    const { item, draft } = await scenario();
    await expect(realize(draft.id, randomUUID())).rejects.toThrow(ConflictException);
    expect(await stockOf(item.id)).toBe(100);
  });

  it('retry dengan idempotencyKey sama hanya mengurangi stok sekali', async () => {
    const { item, draft } = await scenario();
    await approve(draft.id);
    const key = randomUUID();
    const first = await realize(draft.id, key);
    const second = await realize(draft.id, key);
    expect(first.replayed).toBe(false);
    expect(second.replayed).toBe(true);
    expect(second.realization.id).toBe(first.realization.id);
    expect(second.stockMovement?.id).toBe(first.stockMovement?.id);
    expect(first.stockMovement).toMatchObject({ quantityChange: -15, balanceAfter: 85 });
    expect(await stockOf(item.id)).toBe(85);
    expect((await data.getWorkSchedule(ownerA, draft.id)).status).toBe('COMPLETED');
    await expect(realize(draft.id, key, 1)).rejects.toThrow(ConflictException);
    await expect(realize(draft.id, randomUUID())).rejects.toThrow(ConflictException);
    const logs = (await data.listAuditLogs(ownerA, 100)).filter(
      (l) => l.entityId === draft.id && l.action === 'CONFIRM_REALIZATION',
    );
    expect(logs).toHaveLength(1);
  });

  it('request bersamaan (key sama dan key berbeda) hanya mengurangi stok sekali', async () => {
    for (const sameKey of [true, false]) {
      const { item, draft } = await scenario();
      await approve(draft.id);
      const key = randomUUID();
      const results = await Promise.allSettled(
        Array.from({ length: 5 }, () => realize(draft.id, sameKey ? key : randomUUID())),
      );
      const ok = results.filter((r) => r.status === 'fulfilled');
      expect(ok).toHaveLength(sameKey ? 5 : 1);
      for (const r of results) {
        if (r.status === 'rejected') expect(r.reason).toBeInstanceOf(ConflictException);
      }
      expect(await stockOf(item.id)).toBe(85);
      expect(await outMovements(item.id)).toHaveLength(1);
    }
  });

  it('menolak stok negatif tanpa menulis apa pun', async () => {
    const { item, draft } = await scenario(10);
    await approve(draft.id);
    await expect(realize(draft.id, 'kurang-stok')).rejects.toThrow(BadRequestException);
    await expect(realize(draft.id, 'negatif', -1)).rejects.toThrow(BadRequestException);
    expect(await stockOf(item.id)).toBe(10);
    expect(await outMovements(item.id)).toHaveLength(0);
    expect(await data.getRealization(ownerA, draft.id)).toBeNull();
    expect((await data.getWorkSchedule(ownerA, draft.id)).status).toBe('APPROVED');
    // Kunci dari percobaan gagal tetap bisa dipakai.
    expect((await realize(draft.id, 'kurang-stok', 10)).stockMovement?.balanceAfter).toBe(0);
  });

  it('pengurangan stok manual yang bersamaan tidak membuat stok negatif', async () => {
    const { item } = await scenario(10);
    const results = await Promise.allSettled(
      Array.from({ length: 4 }, () =>
        inventory.applyMovement(ownerA, {
          itemId: item.id,
          movementType: 'ADJUSTMENT',
          quantityChange: -4,
          referenceNote: null,
        }),
      ),
    );
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(2);
    expect(await stockOf(item.id)).toBe(2);
  });

  it('hapus kebun meng-cascade anak dan mempertahankan mutasi stok (SET NULL)', async () => {
    const { orchard, block, item, draft } = await scenario();
    await approve(draft.id);
    await realize(draft.id, 'cascade-key');
    await farm.deleteOrchard(ownerA, orchard.id);
    await expect(data.getBlock(ownerA, block.id)).rejects.toThrow(NotFoundException);
    await expect(data.getWorkSchedule(ownerA, draft.id)).rejects.toThrow(NotFoundException);
    for (const collection of ['approvals', 'work_realizations']) {
      const left = await firestore.db
        .collection(collection)
        .where('workScheduleId', '==', draft.id)
        .get();
      expect(left.size).toBe(0);
    }
    const movements = await outMovements(item.id);
    expect(movements).toHaveLength(1);
    expect(movements[0].realizationId).toBeNull();
    expect(await stockOf(item.id)).toBe(85);
  });

  it('hapus aturan dosis mengosongkan referensi jadwal', async () => {
    const { block } = await scenario();
    const rule = await doseRules.createRule(ownerA, {
      targetCrop: 'CITRUS',
      targetPestOrDisease: 'Kutu',
      productName: 'P',
      activeIngredient: null,
      doseAmount: 1,
      doseUnit: 'ml',
      applicationMethod: 'Semprot',
      sourceReference: 'Label',
      safetyNotes: null,
      verificationStatus: 'VERIFIED',
      isSimulation: false,
    });
    const draft = await data.saveDraft(ownerA, {
      blockId: block.id,
      doseRuleId: rule.id,
      title: 'Semprot',
      workType: 'SPRAYING',
      scheduledAt: new Date(),
    });
    await doseRules.deleteRule(ownerA, rule.id);
    expect((await data.getWorkSchedule(ownerA, draft.id)).doseRuleId).toBeNull();
  });

  it('riwayat percakapan berurutan; metadata JSON dengan array bersarang tetap utuh', async () => {
    const conversation = await data.createConversation(ownerA, 'JSON');
    const metadata = { grid: [[1, 2], [3]], __x__: 'y', at: new Date('2026-01-02T03:04:05.000Z') };
    await data.appendMessage(ownerA, conversation.id, { role: 'USER', content: 'satu' });
    await data.appendMessage(ownerA, conversation.id, {
      role: 'ASSISTANT',
      content: 'dua',
      metadata,
    });
    const messages = await data.listMessages(ownerA, conversation.id);
    expect(messages.map((m) => m.content)).toEqual(['satu', 'dua']);
    expect(messages[1].metadata).toEqual({
      grid: [[1, 2], [3]],
      __x__: 'y',
      at: '2026-01-02T03:04:05.000Z',
    });
    const [latest] = await data.listConversations(ownerA);
    expect(latest.id).toBe(conversation.id);
    expect(latest.updatedAt).toEqual(messages[1].createdAt);
  });

  it('email profil unik antar pengguna dan bisa dipakai ulang setelah diganti', async () => {
    const identity = (id: string, email: string) => ({ id, email, fallbackName: 'N' });
    await users.upsertFromIdentity(identity(ownerA, 'a@test.local'));
    await expect(users.upsertFromIdentity(identity(ownerB, 'a@test.local'))).rejects.toThrow(
      ConflictException,
    );
    await users.upsertFromIdentity(identity(ownerA, 'a2@test.local'));
    await expect(users.upsertFromIdentity(identity(ownerB, 'a@test.local'))).resolves.toMatchObject(
      { id: ownerB },
    );
  });

  it('laporan: simpan, baca, urutan terbaru dahulu, dan tertutup untuk pengguna lain', async () => {
    const report = (title: string) => ({
      title,
      periodStart: new Date('2026-12-01T00:00:00.000Z'),
      periodEnd: null,
      summaryData: { total: 1.25, baris: [[1, 2]] },
      generatedByAi: false,
    });
    const first = await data.saveReport(ownerA, report('Pertama'));
    await new Promise((resolve) => setTimeout(resolve, 20));
    const second = await data.saveReport(ownerA, report('Kedua'));

    await expect(data.getReport(ownerA, first.id)).resolves.toEqual(first);
    expect((await data.listReports(ownerA)).map((r) => r.id)).toEqual([second.id, first.id]);
    expect(await data.listReports(ownerB)).toEqual([]);
    await expect(data.getReport(ownerB, first.id)).rejects.toThrow(ForbiddenException);
    await expect(data.getReport(ownerA, randomUUID())).rejects.toThrow(NotFoundException);
  });

  it('Security Rules menolak akses langsung dari client', async () => {
    const base = `http://${process.env.FIRESTORE_EMULATOR_HOST}/v1/projects/demo-tanipilot/databases/(default)/documents`;
    expect((await fetch(`${base}/users/${ownerA}`)).status).toBe(403);
    expect((await fetch(`${base}/inventory`)).status).toBe(403);
    const write = await fetch(`${base}/inventory`, {
      method: 'POST',
      body: JSON.stringify({ fields: {} }),
    });
    expect(write.status).toBe(403);
  });
});

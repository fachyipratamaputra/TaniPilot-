import { Test, TestingModule } from '@nestjs/testing';
import { randomUUID } from 'crypto';
import { buildDocuments, migrate, SourceData, verify } from '../scripts/migration/core';
import { DatabaseModule } from '../src/database/database.module';
import { FirestoreService } from '../src/database/firestore/firestore.service';
import { TaniPilotDataService } from '../src/database/repositories/tanipilot-data.service';
import { clearFirestore } from './emulator';

describe('Migrasi PostgreSQL → Firestore (data fixture)', () => {
  let moduleRef: TestingModule;
  let firestore: FirestoreService;
  let data: TaniPilotDataService;

  const at = new Date('2026-12-17T11:14:11.123Z');
  const [userId, orchardId, blockId, itemId, scheduleId, realizationId, movementId, convId] =
    Array.from({ length: 8 }, () => randomUUID());

  const source = (): SourceData => ({
    UserProfile: [
      {
        id: userId,
        email: 'lama@test.local',
        fullName: 'Lama',
        phone: null,
        role: 'ORCHARD_MANAGER',
        avatarUrl: null,
        preferences: { units: 'metric' },
        createdAt: at,
        updatedAt: at,
      },
    ],
    Orchard: [{ id: orchardId, ownerId: userId, name: 'K', createdAt: at, updatedAt: at }],
    Block: [{ id: blockId, ownerId: userId, orchardId, areaHa: 1.5, createdAt: at }],
    InventoryItem: [{ id: itemId, ownerId: userId, currentStock: 85.5, unit: 'kg' }],
    WorkSchedule: [
      {
        id: scheduleId,
        ownerId: userId,
        blockId,
        inventoryItemId: itemId,
        doseRuleId: null,
        status: 'COMPLETED',
        weatherContext: null,
        scheduledAt: at,
      },
    ],
    WorkRealization: [
      {
        id: realizationId,
        ownerId: userId,
        workScheduleId: scheduleId,
        idempotencyKey: 'kunci-lama',
        actualQuantityUsed: 15,
        actualDate: at,
      },
    ],
    StockMovement: [
      { id: movementId, ownerId: userId, itemId, realizationId, quantityChange: -15, createdAt: at },
    ],
    AIConversation: [{ id: convId, ownerId: userId, title: 'T', createdAt: at, updatedAt: at }],
    AIMessage: [
      {
        id: randomUUID(),
        conversationId: convId,
        role: 'USER',
        content: 'halo',
        metadata: { nested: [[1]] },
        createdAt: at,
      },
    ],
  });

  beforeAll(async () => {
    await clearFirestore();
    moduleRef = await Test.createTestingModule({ imports: [DatabaseModule] }).compile();
    await moduleRef.init();
    firestore = moduleRef.get(FirestoreService);
    data = moduleRef.get(TaniPilotDataService);
  });

  afterAll(async () => {
    await moduleRef?.close();
  });

  it('dry-run tidak menulis; commit memverifikasi; pengulangan aman', async () => {
    const { docs, problems } = buildDocuments(source());
    expect(problems).toEqual([]);

    const dry = await migrate(firestore.db, docs, { commit: false });
    expect(dry.written).toBe(0);
    expect((await firestore.db.collection('users').get()).size).toBe(0);

    const first = await migrate(firestore.db, docs, { commit: true });
    expect(first.written).toBe(docs.length);
    expect((await verify(firestore.db, docs)).ok).toBe(true);

    const again = await migrate(firestore.db, docs, { commit: true });
    expect(again.written).toBe(0);
    expect(again.conflicts).toEqual([]);
  });

  it('data hasil migrasi terbaca lewat repository dengan ID, tanggal, dan aturan unik', async () => {
    expect((await data.getOrchard(userId, orchardId)).createdAt).toEqual(at);
    expect((await data.getInventoryItem(userId, itemId)).currentStock).toBe(85.5);
    expect((await data.listMessages(userId, convId))[0].metadata).toEqual({ nested: [[1]] });
    const replay = await data.confirmRealization(userId, {
      workScheduleId: scheduleId,
      idempotencyKey: 'kunci-lama',
      actualDate: at,
      actualQuantityUsed: 15,
    });
    expect(replay.replayed).toBe(true);
    expect(replay.stockMovement?.id).toBe(movementId);
  });

  it('tidak menimpa dokumen yang sudah berubah tanpa overwrite', async () => {
    const { docs } = buildDocuments(source());
    await firestore.db.collection('inventory').doc(itemId).update({ currentStock: 1 });
    const rerun = await migrate(firestore.db, docs, { commit: true });
    expect(rerun.conflicts).toEqual([`inventory/${itemId}`]);
    expect((await data.getInventoryItem(userId, itemId)).currentStock).toBe(1);
    const report = await verify(firestore.db, docs);
    expect(report.ok).toBe(false);
    expect(report.mismatched).toEqual([`inventory/${itemId}`]);
  });

  it('melaporkan referensi rusak dan duplikat unik pada sumber', () => {
    const broken = source();
    broken.Block[0].orchardId = randomUUID();
    broken.UserProfile.push({ ...broken.UserProfile[0], id: randomUUID() });
    const { problems } = buildDocuments(broken);
    expect(problems.some((p) => p.includes('orchardId'))).toBe(true);
    expect(problems.some((p) => p.includes('email'))).toBe(true);
  });
});

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'crypto';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { encodeReportCursor, reportPageScope } from '../src/common/report-pagination';
import { SupabaseService } from '../src/common/supabase.service';
import { COLLECTIONS } from '../src/database/firestore/collections';
import { FirestoreService } from '../src/database/firestore/firestore.service';
import { DoseRulesRepository } from '../src/database/repositories/dose-rules.repository';
import { FarmRepository } from '../src/database/repositories/farm.repository';
import { InventoryRepository } from '../src/database/repositories/inventory.repository';
import { clearFirestore } from './emulator';

describe('Backend Report Pagination (Firestore Emulator)', () => {
  let app: INestApplication<App>;
  let firestore: FirestoreService;
  let farm: FarmRepository;
  let inventory: InventoryRepository;
  let doseRules: DoseRulesRepository;

  const ownerA = randomUUID();
  const ownerB = randomUUID();

  let blockAId: string;
  let blockBId: string;
  let itemAId: string;
  let itemBId: string;
  let ruleAId: string;

  const schedAIds: string[] = [];
  let simSchedAId: string;
  let schedBId: string;
  const realAIds: string[] = [];
  let realBId: string;
  const movAIds: string[] = [];
  let movBId: string;
  const auditAIds: string[] = [];
  let auditBId: string;

  const SAME_SCHEDULE_TIME = new Date('2026-07-10T08:00:00.000Z');
  const SAME_ACTUAL_TIME = new Date('2026-07-11T09:00:00.000Z');
  const SAME_EVENT_TIME = new Date('2026-07-12T10:00:00.000Z');

  beforeAll(async () => {
    const users: Record<string, string> = {
      'token-owner-a': ownerA,
      'token-owner-b': ownerB,
    };
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SupabaseService)
      .useValue({
        getStatus: () => ({ configured: true, hasServiceRole: false, storageBucket: 'x' }),
        isStorageConfigured: () => false,
        verifyAccessToken: async (token: string) =>
          users[token]
            ? {
                id: users[token],
                email: `${token}@test.local`,
                fullName: token,
                verificationMethod: 'getClaims',
              }
            : null,
        createSignedUrl: async () => null,
      })
      .compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();

    firestore = app.get(FirestoreService);
    farm = app.get(FarmRepository);
    inventory = app.get(InventoryRepository);
    doseRules = app.get(DoseRulesRepository);

    await clearFirestore();

    const orchardA = await farm.createOrchard(ownerA, {
      name: 'Kebun A',
      primaryCrop: 'CITRUS',
      location: 'Malang',
      latitude: null,
      longitude: null,
      totalAreaHa: 2,
      conditionNotes: null,
      isSimulation: false,
    });
    const blockA = await farm.createBlock(ownerA, {
      orchardId: orchardA.id,
      name: 'Blok A1',
      cropType: 'CITRUS',
      areaHa: 1,
      plantCount: 100,
      plantAgeMonths: 24,
      plantedAt: null,
      latitude: null,
      longitude: null,
      conditionNotes: null,
      isSimulation: false,
    });
    blockAId = blockA.id;

    const orchardB = await farm.createOrchard(ownerB, {
      name: 'Kebun B',
      primaryCrop: 'COFFEE',
      location: 'Gayo',
      latitude: null,
      longitude: null,
      totalAreaHa: 3,
      conditionNotes: null,
      isSimulation: false,
    });
    const blockB = await farm.createBlock(ownerB, {
      orchardId: orchardB.id,
      name: 'Blok B1',
      cropType: 'COFFEE',
      areaHa: 1.5,
      plantCount: 150,
      plantAgeMonths: 36,
      plantedAt: null,
      latitude: null,
      longitude: null,
      conditionNotes: null,
      isSimulation: false,
    });
    blockBId = blockB.id;

    const itemA = await inventory.createItem(ownerA, {
      productName: 'NPK A',
      category: 'FERTILIZER',
      activeIngredient: 'NPK',
      currentStock: 50,
      unit: 'kg',
      minimumStock: 5,
      notes: null,
      isSimulation: false,
    });
    itemAId = itemA.id;

    const itemB = await inventory.createItem(ownerB, {
      productName: 'NPK B',
      category: 'FERTILIZER',
      activeIngredient: 'NPK',
      currentStock: 40,
      unit: 'kg',
      minimumStock: 5,
      notes: null,
      isSimulation: false,
    });
    itemBId = itemB.id;

    const ruleA = await doseRules.createRule(ownerA, {
      targetCrop: 'CITRUS',
      targetPestOrDisease: 'Nutrisi rutin',
      productName: 'NPK A',
      activeIngredient: 'NPK',
      doseAmount: 2,
      doseUnit: 'kg/pohon',
      applicationMethod: 'Tugal',
      sourceReference: 'SOP Uji',
      safetyNotes: null,
      verificationStatus: 'VERIFIED',
      isSimulation: false,
    });
    ruleAId = ruleA.id;

    // 4 real schedules for ownerA (3 share identical scheduledAt to test deterministic tie-breaking)
    const scheduleDates = [
      SAME_SCHEDULE_TIME,
      SAME_SCHEDULE_TIME,
      SAME_SCHEDULE_TIME,
      new Date('2026-07-15T08:00:00.000Z'),
    ];
    for (let i = 0; i < scheduleDates.length; i += 1) {
      const id = randomUUID();
      schedAIds.push(id);
      await firestore.db.collection(COLLECTIONS.workSchedules).doc(id).set({
        id,
        ownerId: ownerA,
        blockId: blockAId,
        inventoryItemId: itemAId,
        doseRuleId: ruleAId,
        title: `Jadwal A-${i + 1}`,
        workType: 'FERTILIZATION',
        status: 'COMPLETED',
        scheduledAt: scheduleDates[i],
        plannedQuantity: 2 + i,
        plannedUnit: 'kg',
        weatherContext: null,
        generatedByAi: i === 0,
        recommendationReason: i === 0 ? 'Rekomendasi uji' : null,
        isSimulation: false,
        createdAt: scheduleDates[i],
        updatedAt: scheduleDates[i],
      });
    }

    // 1 simulation schedule for ownerA (must be excluded and rejected as cursor)
    simSchedAId = randomUUID();
    await firestore.db.collection(COLLECTIONS.workSchedules).doc(simSchedAId).set({
      id: simSchedAId,
      ownerId: ownerA,
      blockId: blockAId,
      inventoryItemId: itemAId,
      doseRuleId: ruleAId,
      title: 'Simulasi A',
      workType: 'FERTILIZATION',
      status: 'DRAFT',
      scheduledAt: SAME_SCHEDULE_TIME,
      plannedQuantity: 1,
      plannedUnit: 'kg',
      weatherContext: null,
      generatedByAi: false,
      recommendationReason: null,
      isSimulation: true,
      createdAt: SAME_SCHEDULE_TIME,
      updatedAt: SAME_SCHEDULE_TIME,
    });

    // 1 schedule for ownerB
    schedBId = randomUUID();
    await firestore.db.collection(COLLECTIONS.workSchedules).doc(schedBId).set({
      id: schedBId,
      ownerId: ownerB,
      blockId: blockBId,
      inventoryItemId: itemBId,
      doseRuleId: null,
      title: 'Jadwal B',
      workType: 'FERTILIZATION',
      status: 'COMPLETED',
      scheduledAt: SAME_SCHEDULE_TIME,
      plannedQuantity: 1,
      plannedUnit: 'kg',
      weatherContext: null,
      generatedByAi: false,
      recommendationReason: null,
      isSimulation: false,
      createdAt: SAME_SCHEDULE_TIME,
      updatedAt: SAME_SCHEDULE_TIME,
    });

    // 4 realizations for ownerA (3 share identical actualDate)
    const actualDates = [
      SAME_ACTUAL_TIME,
      SAME_ACTUAL_TIME,
      SAME_ACTUAL_TIME,
      new Date('2026-07-16T09:00:00.000Z'),
    ];
    for (let i = 0; i < actualDates.length; i += 1) {
      const id = randomUUID();
      realAIds.push(id);
      await firestore.db.collection(COLLECTIONS.workRealizations).doc(id).set({
        id,
        ownerId: ownerA,
        workScheduleId: schedAIds[i],
        idempotencyKey: `idem-a-${i}`,
        actualDate: actualDates[i],
        actualQuantityUsed: 2,
        quantityUnit: 'kg',
        observations: `Obs ${i}`,
        notes: null,
        photoStoragePath: null,
        createdAt: actualDates[i],
      });
    }

    realBId = randomUUID();
    await firestore.db.collection(COLLECTIONS.workRealizations).doc(realBId).set({
      id: realBId,
      ownerId: ownerB,
      workScheduleId: schedBId,
      idempotencyKey: 'idem-b-0',
      actualDate: SAME_ACTUAL_TIME,
      actualQuantityUsed: 1,
      quantityUnit: 'kg',
      observations: 'Obs B',
      notes: null,
      photoStoragePath: null,
      createdAt: SAME_ACTUAL_TIME,
    });

    // 4 stock movements for ownerA (3 share identical createdAt)
    const movDates = [
      SAME_EVENT_TIME,
      SAME_EVENT_TIME,
      SAME_EVENT_TIME,
      new Date('2026-07-17T10:00:00.000Z'),
    ];
    for (let i = 0; i < movDates.length; i += 1) {
      const id = randomUUID();
      movAIds.push(id);
      await firestore.db.collection(COLLECTIONS.stockMovements).doc(id).set({
        id,
        ownerId: ownerA,
        itemId: itemAId,
        realizationId: realAIds[i],
        movementType: 'OUT_REALIZATION',
        quantityChange: -2,
        balanceAfter: 48 - i * 2,
        referenceNote: `Mov A-${i}`,
        createdAt: movDates[i],
      });
    }

    movBId = randomUUID();
    await firestore.db.collection(COLLECTIONS.stockMovements).doc(movBId).set({
      id: movBId,
      ownerId: ownerB,
      itemId: itemBId,
      realizationId: realBId,
      movementType: 'OUT_REALIZATION',
      quantityChange: -1,
      balanceAfter: 39,
      referenceNote: 'Mov B',
      createdAt: SAME_EVENT_TIME,
    });

    // 4 audit logs for ownerA (3 share identical createdAt)
    const auditDates = [
      SAME_EVENT_TIME,
      SAME_EVENT_TIME,
      SAME_EVENT_TIME,
      new Date('2026-07-18T10:00:00.000Z'),
    ];
    for (let i = 0; i < auditDates.length; i += 1) {
      const id = randomUUID();
      auditAIds.push(id);
      await firestore.db.collection(COLLECTIONS.auditLogs).doc(id).set({
        id,
        ownerId: ownerA,
        actorType: 'USER',
        action: `TEST_EVENT_${i}`,
        entityType: 'WorkSchedule',
        entityId: schedAIds[i],
        details: null,
        createdAt: auditDates[i],
      });
    }

    auditBId = randomUUID();
    await firestore.db.collection(COLLECTIONS.auditLogs).doc(auditBId).set({
      id: auditBId,
      ownerId: ownerB,
      actorType: 'USER',
      action: 'FOREIGN_EVENT',
      entityType: 'WorkSchedule',
      entityId: schedBId,
      details: null,
      createdAt: SAME_EVENT_TIME,
    });
  });

  afterAll(async () => {
    await app.close();
  });

  async function collectAllPages<T extends { id: string }>(
    basePath: string,
    token: string,
    limit: number,
  ) {
    const collected: T[] = [];
    let cursor: string | undefined;
    let firstCursor: string | null = null;
    let pages = 0;
    do {
      const sep = basePath.includes('?') ? '&' : '?';
      const url = `${basePath}${sep}limit=${limit}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
      const res = await request(app.getHttpServer())
        .get(url)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(res.body.items.length).toBeLessThanOrEqual(limit);
      collected.push(...res.body.items);
      if (pages === 0) firstCursor = res.body.nextCursor;
      cursor = res.body.hasMore ? res.body.nextCursor : undefined;
      pages += 1;
      if (pages > 20) throw new Error('Pagination loop did not terminate');
    } while (cursor);
    return { items: collected, firstCursor, pages };
  }

  async function countAllCollections() {
    const cols = [
      COLLECTIONS.workSchedules,
      COLLECTIONS.workRealizations,
      COLLECTIONS.stockMovements,
      COLLECTIONS.auditLogs,
    ];
    const counts: Record<string, number> = {};
    for (const col of cols) {
      counts[col] = (await firestore.db.collection(col).count().get()).data().count;
    }
    return counts;
  }

  it('requires authentication on all four report pagination endpoints', async () => {
    const paths = [
      '/api/v1/work-schedules/report-page',
      '/api/v1/realizations/report-page',
      '/api/v1/inventory/movements/report-page',
      '/api/v1/reports/audit-logs/page',
    ];
    for (const path of paths) {
      await request(app.getHttpServer()).get(path).expect(401);
    }
  });

  it('paginates all four endpoints deterministically with duplicate timestamps, zero duplicates/skips, owner isolation, and enriched relations', async () => {
    const countsBefore = await countAllCollections();
    const itemBefore = await inventory.getItem(ownerA, itemAId);

    // 1. work-schedules/report-page
    const schedRes = await collectAllPages<{
      id: string;
      isSimulation: boolean;
      block: { id: string; name: string } | null;
      inventoryItem: { id: string; productName: string } | null;
      doseRule: { id: string; productName: string } | null;
    }>('/api/v1/work-schedules/report-page?fromDate=2026-07-01&toDate=2026-07-31', 'token-owner-a', 2);

    expect(schedRes.pages).toBe(2);
    expect(schedRes.items.map((item) => item.id).sort()).toEqual([...schedAIds].sort());
    expect(new Set(schedRes.items.map((item) => item.id)).size).toBe(4);
    expect(schedRes.items.some((item) => item.id === simSchedAId || item.id === schedBId)).toBe(false);
    expect(schedRes.items.every((item) => item.block?.name === 'Blok A1')).toBe(true);
    expect(schedRes.items.every((item) => item.inventoryItem?.productName === 'NPK A')).toBe(true);
    expect(schedRes.items.every((item) => item.doseRule?.id === ruleAId)).toBe(true);

    // 2. realizations/report-page (schedule must ALSO be enriched for ReportsPage.tsx)
    const realRes = await collectAllPages<{
      id: string;
      realization: { id: string; ownerId: string };
      schedule: {
        id: string;
        block: { id: string; name: string } | null;
        inventoryItem: { id: string; productName: string } | null;
        doseRule: { id: string; productName: string } | null;
      } | null;
    }>('/api/v1/realizations/report-page?fromDate=2026-07-01&toDate=2026-07-31', 'token-owner-a', 2);

    expect(realRes.pages).toBe(2);
    expect(realRes.items.map((item) => item.id).sort()).toEqual([...realAIds].sort());
    expect(new Set(realRes.items.map((item) => item.id)).size).toBe(4);
    expect(realRes.items.some((item) => item.id === realBId)).toBe(false);
    expect(realRes.items.every((item) => item.schedule?.block?.name === 'Blok A1')).toBe(true);
    expect(realRes.items.every((item) => item.schedule?.inventoryItem?.productName === 'NPK A')).toBe(true);
    expect(realRes.items.every((item) => item.schedule?.doseRule?.id === ruleAId)).toBe(true);

    // 3. inventory/movements/report-page
    const movRes = await collectAllPages<{
      id: string;
      ownerId: string;
      item: { id: string; productName: string } | null;
    }>('/api/v1/inventory/movements/report-page?fromDate=2026-07-01&toDate=2026-07-31', 'token-owner-a', 2);

    expect(movRes.pages).toBe(2);
    expect(movRes.items.map((item) => item.id).sort()).toEqual([...movAIds].sort());
    expect(new Set(movRes.items.map((item) => item.id)).size).toBe(4);
    expect(movRes.items.some((item) => item.id === movBId)).toBe(false);
    expect(movRes.items.every((item) => item.item?.productName === 'NPK A')).toBe(true);

    // 4. reports/audit-logs/page
    const auditRes = await collectAllPages<{ id: string; ownerId: string }>(
      '/api/v1/reports/audit-logs/page?fromDate=2026-07-01&toDate=2026-07-31',
      'token-owner-a',
      2,
    );

    expect(auditRes.pages).toBe(2);
    expect(auditRes.items.map((item) => item.id).sort()).toEqual([...auditAIds].sort());
    expect(new Set(auditRes.items.map((item) => item.id)).size).toBe(4);
    expect(auditRes.items.some((item) => item.id === auditBId)).toBe(false);

    // Read-only invariant: no mutations in Firestore counts or stock
    const countsAfter = await countAllCollections();
    const itemAfter = await inventory.getItem(ownerA, itemAId);
    expect(countsAfter).toEqual(countsBefore);
    expect(itemAfter.currentStock).toBe(itemBefore.currentStock);
  });

  it('rejects cross-owner cursors, simulation cursors, changed filters, invalid dates, and invalid limits', async () => {
    const first = await request(app.getHttpServer())
      .get('/api/v1/work-schedules/report-page?fromDate=2026-07-01&toDate=2026-07-31&limit=1')
      .set('Authorization', 'Bearer token-owner-a')
      .expect(200);
    expect(first.body.nextCursor).toBeTruthy();

    // Cross-owner cursor reuse rejected immediately
    await request(app.getHttpServer())
      .get(
        `/api/v1/work-schedules/report-page?fromDate=2026-07-01&toDate=2026-07-31&limit=1&cursor=${encodeURIComponent(first.body.nextCursor)}`,
      )
      .set('Authorization', 'Bearer token-owner-b')
      .expect(400);

    // Changed filter rejected
    await request(app.getHttpServer())
      .get(
        `/api/v1/work-schedules/report-page?fromDate=2026-07-02&toDate=2026-07-31&limit=1&cursor=${encodeURIComponent(first.body.nextCursor)}`,
      )
      .set('Authorization', 'Bearer token-owner-a')
      .expect(400);

    // Forged cursor pointing to ownerA simulation schedule rejected
    const simScope = reportPageScope(ownerA, COLLECTIONS.workSchedules, 'scheduledAt:asc', {
      fromDate: new Date('2026-07-01T00:00:00.000Z'),
      toDate: new Date('2026-07-31T23:59:59.999Z'),
      limit: 1,
    });
    const simCursor = encodeReportCursor(simSchedAId, simScope);
    await request(app.getHttpServer())
      .get(
        `/api/v1/work-schedules/report-page?fromDate=2026-07-01&toDate=2026-07-31&limit=1&cursor=${encodeURIComponent(simCursor)}`,
      )
      .set('Authorization', 'Bearer token-owner-a')
      .expect(400);

    // Forged cursor pointing to ownerB doc with ownerA scope rejected
    const foreignDocCursor = encodeReportCursor(schedBId, simScope);
    await request(app.getHttpServer())
      .get(
        `/api/v1/work-schedules/report-page?fromDate=2026-07-01&toDate=2026-07-31&limit=1&cursor=${encodeURIComponent(foreignDocCursor)}`,
      )
      .set('Authorization', 'Bearer token-owner-a')
      .expect(400);

    // Malformed cursor, invalid dates, rollover dates, reversed range, and invalid limits
    await request(app.getHttpServer())
      .get('/api/v1/reports/audit-logs/page?cursor=invalid-cursor')
      .set('Authorization', 'Bearer token-owner-a')
      .expect(400);
    await request(app.getHttpServer())
      .get('/api/v1/reports/audit-logs/page?fromDate=2025-02-31')
      .set('Authorization', 'Bearer token-owner-a')
      .expect(400);
    await request(app.getHttpServer())
      .get('/api/v1/reports/audit-logs/page?fromDate=2026-08-01&toDate=2026-07-01')
      .set('Authorization', 'Bearer token-owner-a')
      .expect(400);
    await request(app.getHttpServer())
      .get('/api/v1/reports/audit-logs/page?limit=101')
      .set('Authorization', 'Bearer token-owner-a')
      .expect(400);
    await request(app.getHttpServer())
      .get('/api/v1/reports/audit-logs/page?limit=1e1')
      .set('Authorization', 'Bearer token-owner-a')
      .expect(400);
  });

  it('returns empty pages cleanly when no documents match the period', async () => {
    const paths = [
      '/api/v1/work-schedules/report-page?fromDate=2099-01-01&toDate=2099-01-31',
      '/api/v1/realizations/report-page?fromDate=2099-01-01&toDate=2099-01-31',
      '/api/v1/inventory/movements/report-page?fromDate=2099-01-01&toDate=2099-01-31',
      '/api/v1/reports/audit-logs/page?fromDate=2099-01-01&toDate=2099-01-31',
    ];
    for (const path of paths) {
      const res = await request(app.getHttpServer())
        .get(path)
        .set('Authorization', 'Bearer token-owner-a')
        .expect(200);
      expect(res.body).toEqual({ items: [], nextCursor: null, hasMore: false });
    }
  });

  it('sanitizes Firestore query errors without leaking internal details', async () => {
    const rawError = Object.assign(new Error('https://console.firebase.google.com/secret-index'), {
      code: 9,
    });
    const originalCollection = firestore.db.collection.bind(firestore.db);
    const spy = jest.spyOn(firestore.db, 'collection').mockImplementation((name: string) => {
      const col = originalCollection(name);
      if (name !== COLLECTIONS.auditLogs) {
        return col;
      }
      return {
        ...col,
        where: () => ({
          orderBy: () => ({
            limit: () => ({
              get: async () => {
                throw rawError;
              },
            }),
          }),
        }),
      } as unknown as ReturnType<typeof originalCollection>;
    });

    try {
      const res = await request(app.getHttpServer())
        .get('/api/v1/reports/audit-logs/page')
        .set('Authorization', 'Bearer token-owner-a')
        .expect(503);

      expect(res.body.message).toBe(
        'Indeks laporan belum siap di database. Silakan coba beberapa saat lagi.',
      );
      expect(JSON.stringify(res.body)).not.toContain('console.firebase.google.com');
      expect(res.body.statusCode).toBe(503);
    } finally {
      spy.mockRestore();
    }
  });
});

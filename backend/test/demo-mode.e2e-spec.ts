import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'crypto';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { demoDocId, demoSeedStateKey, DEMO_SEED_VERSION, seedCompetitionDemoData } from '../src/auth/demo-seed';
import { COLLECTIONS } from '../src/database/firestore/collections';
import { SupabaseService } from '../src/common/supabase.service';
import { FirestoreService } from '../src/database/firestore/firestore.service';
import { FarmRepository } from '../src/database/repositories/farm.repository';
import { InventoryRepository } from '../src/database/repositories/inventory.repository';
import { clearFirestore } from './emulator';

describe('Mode Demo Agrowana — isolasi, HITL, reset aman, dan 8 komoditas (Firestore Emulator)', () => {
  let app: INestApplication<App>;
  let firestore: FirestoreService;
  let farm: FarmRepository;
  let inventory: InventoryRepository;
  const demoUserId = randomUUID();
  const realUserId = randomUUID();
  const demoEmail = 'panitia-demo@agrowana.test';
  const realEmail = 'pengelola-asli@agrowana.test';

  beforeAll(async () => {
    const users: Record<string, { id: string; email: string; fullName: string }> = {
      'token-demo': { id: demoUserId, email: demoEmail, fullName: 'Panitia Demo' },
      'token-real': { id: realUserId, email: realEmail, fullName: 'Pengelola Asli' },
    };
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SupabaseService)
      .useValue({
        getStatus: () => ({
          configured: true,
          hasServiceRole: false,
          storageBucket: 'plant-detections',
        }),
        isStorageConfigured: () => false,
        verifyAccessToken: async (token: string) =>
          users[token] ? { ...users[token], verificationMethod: 'getClaims' } : null,
        createSignedUrl: async () => null,
      })
      .overrideProvider(ConfigService)
      .useValue({
        get: (key: string) => {
          if (key === 'DEMO_MODE_ENABLED') return 'true';
          if (key === 'DEMO_ACCOUNT_EMAIL') return demoEmail;
          if (key === 'DEMO_ACCOUNT_PASSWORD') return '';
          return process.env[key];
        },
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
    await clearFirestore();
  });

  afterAll(async () => {
    await clearFirestore();
    await app.close();
  });

  it('memisahkan isDemo di /auth/session, menolak POST /auth/demo bila kredensial server kosong, dan mengisolasi data antar akun', async () => {
    const demoSession = await request(app.getHttpServer())
      .get('/api/v1/auth/session')
      .set('Authorization', 'Bearer token-demo')
      .expect(200);
    expect(demoSession.body.isDemo).toBe(true);

    const realSession = await request(app.getHttpServer())
      .get('/api/v1/auth/session')
      .set('Authorization', 'Bearer token-real')
      .expect(200);
    expect(realSession.body.isDemo).toBe(false);

    // Pastikan endpoint status non-rahasia tidak membocorkan email/password
    const demoStatus = await request(app.getHttpServer())
      .get('/api/v1/auth/demo/status')
      .expect(200);
    expect(demoStatus.body).toEqual({ enabled: true, configured: false });

    // Kredensial server kosong -> wajib fail-closed 503
    await request(app.getHttpServer()).post('/api/v1/auth/demo').expect(503);

    // Seed data demo (idempoten) dan data pengguna asli
    const firstSeed = await seedCompetitionDemoData(firestore.db, demoUserId);
    expect(firstSeed.orchards).toBe(3);
    expect(firstSeed.blocks).toBe(8);
    const secondSeed = await seedCompetitionDemoData(firestore.db, demoUserId);
    expect(secondSeed.created).toBe(0);

    // Pastikan seluruh 3 kebun demo memiliki kode wilayah ADM4 valid untuk BMKG
    const demoOrchards = await request(app.getHttpServer())
      .get('/api/v1/orchards')
      .set('Authorization', 'Bearer token-demo')
      .expect(200);
    expect(demoOrchards.body).toHaveLength(3);
    expect(
      demoOrchards.body.every(
        (o: { adm4Code?: string | null }) =>
          typeof o.adm4Code === 'string' && /^\d{2}\.\d{2}\.\d{2}\.\d{4}$/.test(o.adm4Code),
      ),
    ).toBe(true);

    const realOrchard = await farm.createOrchard(realUserId, {
      name: 'Kebun Asli Rahasia',
      location: 'Garut',
      latitude: null,
      longitude: null,
      totalAreaHa: 4,
      primaryCrop: 'COFFEE',
      conditionNotes: null,
      isSimulation: false,
    });
    const realItem = await inventory.createItem(realUserId, {
      productName: 'Pupuk Asli Rahasia',
      category: 'FERTILIZER',
      activeIngredient: null,
      currentStock: 50,
      unit: 'kg',
      minimumStock: 5,
      notes: null,
      isSimulation: false,
    });

    // Pastikan seluruh 8 komoditas wajib tersedia di blok akun demo dan ditandai DATA DEMO
    const demoBlocks = await request(app.getHttpServer())
      .get('/api/v1/blocks')
      .set('Authorization', 'Bearer token-demo')
      .expect(200);
    const demoCrops = new Set(demoBlocks.body.map((b: { cropType: string }) => b.cropType));
    for (const crop of [
      'OIL_PALM',
      'RUBBER',
      'COFFEE',
      'COCOA',
      'TEA',
      'COCONUT',
      'SUGARCANE',
      'CITRUS',
    ]) {
      expect(demoCrops.has(crop)).toBe(true);
    }
    expect(demoBlocks.body.every((b: { name: string }) => b.name.includes('DATA DEMO'))).toBe(true);

    // Demo tidak bisa membaca data pengguna asli
    await request(app.getHttpServer())
      .get(`/api/v1/orchards/${realOrchard.id}`)
      .set('Authorization', 'Bearer token-demo')
      .expect(403);
    await request(app.getHttpServer())
      .get(`/api/v1/inventory/${realItem.id}`)
      .set('Authorization', 'Bearer token-demo')
      .expect(403);

    // Pengguna asli tidak bisa membaca data demo
    const demoOrchardId = demoDocId(demoUserId, 'orchard-bogor');
    await request(app.getHttpServer())
      .get(`/api/v1/orchards/${demoOrchardId}`)
      .set('Authorization', 'Bearer token-real')
      .expect(403);
    const realRecommendations = await request(app.getHttpServer())
      .get('/api/v1/recommendations')
      .set('Authorization', 'Bearer token-real')
      .expect(200);
    expect(realRecommendations.body).toEqual([]);

    // Rekomendasi demo tersedia & ditandai isSimulation: true
    const demoRecs = await request(app.getHttpServer())
      .get('/api/v1/recommendations')
      .set('Authorization', 'Bearer token-demo')
      .expect(200);
    expect(demoRecs.body).toHaveLength(3);
    expect(demoRecs.body.every((r: { isSimulation: boolean }) => r.isSimulation === true)).toBe(true);

    // HITL lengkap: edit draft -> ajukan persetujuan -> tolak (stok tidak berubah)
    const draftId = demoDocId(demoUserId, 'sched-draft');
    const approvedId = demoDocId(demoUserId, 'sched-approved');
    await request(app.getHttpServer())
      .patch(`/api/v1/approvals/${draftId}`)
      .set('Authorization', 'Bearer token-demo')
      .send({ title: 'Pemupukan susulan Blok Sawit A1 Revisi (DATA DEMO)' })
      .expect(200);

    // HITL: realisasi pada jadwal DRAFT ditolak
    await request(app.getHttpServer())
      .post('/api/v1/realizations')
      .set('Authorization', 'Bearer token-demo')
      .send({
        workScheduleId: draftId,
        idempotencyKey: 'try-realize-draft',
        actualDate: new Date().toISOString(),
        actualQuantityUsed: 5,
      })
      .expect(409);

    await request(app.getHttpServer())
      .post(`/api/v1/approvals/${draftId}/submit`)
      .set('Authorization', 'Bearer token-demo')
      .expect(200);
    await request(app.getHttpServer())
      .post(`/api/v1/approvals/${draftId}/reject`)
      .set('Authorization', 'Bearer token-demo')
      .send({ notes: 'Ditolak uji panitia demo' })
      .expect(200);

    // Realisasi pada APPROVED memotong hanya stok demo dan bersifat idempoten
    const realized = await request(app.getHttpServer())
      .post('/api/v1/realizations')
      .set('Authorization', 'Bearer token-demo')
      .send({
        workScheduleId: approvedId,
        idempotencyKey: 'demo-realize-approved',
        actualDate: new Date().toISOString(),
        actualQuantityUsed: 10,
        quantityUnit: 'kg',
      })
      .expect(201);
    expect(realized.body.stockMovement.balanceAfter).toBe(70);
    const realizedReplay = await request(app.getHttpServer())
      .post('/api/v1/realizations')
      .set('Authorization', 'Bearer token-demo')
      .send({
        workScheduleId: approvedId,
        idempotencyKey: 'demo-realize-approved',
        actualDate: new Date().toISOString(),
        actualQuantityUsed: 10,
        quantityUnit: 'kg',
      })
      .expect(201);
    expect(realizedReplay.body.replayed).toBe(true);
    expect((await inventory.getItem(demoUserId, demoDocId(demoUserId, 'inv-urea'))).currentStock).toBe(70);
    expect((await inventory.getItem(realUserId, realItem.id)).currentStock).toBe(50);

    // Feedback rekomendasi demo (terpisah dari percakapan AI)
    const waitingRecId = demoDocId(demoUserId, 'rec-waiting');
    const feedbackRes = await request(app.getHttpServer())
      .post(`/api/v1/recommendations/${waitingRecId}/feedback`)
      .set('Authorization', 'Bearer token-demo')
      .send({
        feedbackId: 'demo-fb-e2e-1',
        type: 'CONFIRM',
        note: 'Kondisi sesuai observasi demo.',
      })
      .expect(201);
    expect(feedbackRes.body.session.status).toBe('FEEDBACK_RECEIVED');

    // Akses AI tool registry dan deteksi tanaman oleh sesi demo (tanpa tool bypass persetujuan)
    const toolRegistry = await request(app.getHttpServer())
      .get('/api/v1/ai/tools/registry')
      .set('Authorization', 'Bearer token-demo')
      .expect(200);
    const toolNames = (toolRegistry.body.tools ?? []).map((t: { name: string }) => t.name);
    expect(toolNames).not.toContain('approve_work_schedule');
    expect(toolNames).not.toContain('confirm_realization');

    const demoDetections = await request(app.getHttpServer())
      .get('/api/v1/detections')
      .set('Authorization', 'Bearer token-demo')
      .expect(200);
    expect(Array.isArray(demoDetections.body)).toBe(true);
    expect(demoDetections.body).toHaveLength(0);

    // Laporan historis seluruh 4 endpoint pagination demo hanya memuat data demo
    const demoReportSchedules = await request(app.getHttpServer())
      .get('/api/v1/work-schedules/report-page?limit=100')
      .set('Authorization', 'Bearer token-demo')
      .expect(200);
    expect(demoReportSchedules.body.items.length).toBeGreaterThanOrEqual(5);
    const demoReportRealizations = await request(app.getHttpServer())
      .get('/api/v1/realizations/report-page?limit=100')
      .set('Authorization', 'Bearer token-demo')
      .expect(200);
    expect(demoReportRealizations.body.items.length).toBeGreaterThanOrEqual(2);
    const demoReportMovements = await request(app.getHttpServer())
      .get('/api/v1/inventory/movements/report-page?limit=100')
      .set('Authorization', 'Bearer token-demo')
      .expect(200);
    expect(demoReportMovements.body.items.length).toBeGreaterThanOrEqual(6);
    const demoReportAuditLogs = await request(app.getHttpServer())
      .get('/api/v1/reports/audit-logs/page?limit=100')
      .set('Authorization', 'Bearer token-demo')
      .expect(200);
    expect(demoReportAuditLogs.body.items.length).toBeGreaterThanOrEqual(8);

    // Pengguna asli TIDAK BOLEH mereset data demo
    await request(app.getHttpServer())
      .post('/api/v1/auth/demo/reset')
      .set('Authorization', 'Bearer token-real')
      .expect(403);

    // Reset data demo mengembalikan stok demo ke semula TANPA menyentuh data pengguna asli
    const resetRes = await request(app.getHttpServer())
      .post('/api/v1/auth/demo/reset')
      .set('Authorization', 'Bearer token-demo')
      .expect(201);
    expect(resetRes.body.reset).toBe(true);

    const ureaAfterReset = await inventory.getItem(demoUserId, demoDocId(demoUserId, 'inv-urea'));
    expect(ureaAfterReset.currentStock).toBe(80);
    expect((await farm.getOrchard(realUserId, realOrchard.id)).name).toBe('Kebun Asli Rahasia');
    expect((await inventory.getItem(realUserId, realItem.id)).currentStock).toBe(50);
  });

  it('mengoptimalkan seeding dengan penanda persisten, mendeteksi partial seed, aman terhadap race condition, dan tidak menimpa edit panitia', async () => {
    const freshDemoId = randomUUID();
    const markerRef = firestore.db.collection(COLLECTIONS.uniqueKeys).doc(demoSeedStateKey(freshDemoId));

    // 1. Login pertama: seeding awal membuat seluruh data + penanda COMPLETE
    const first = await seedCompetitionDemoData(firestore.db, freshDemoId);
    expect(first.skipped).toBe(false);
    expect(first.created).toBe(49);
    expect(first.seedVersion).toBe(DEMO_SEED_VERSION);
    const markerAfterFirst = (await markerRef.get()).data();
    expect(markerAfterFirst?.status).toBe('COMPLETE');
    expect(markerAfterFirst?.seedVersion).toBe(DEMO_SEED_VERSION);

    // 2. Ubah data demo (simulasi panitia mengedit nama kebun & stok)
    const bogorRef = firestore.db.collection(COLLECTIONS.orchards).doc(demoDocId(freshDemoId, 'orchard-bogor'));
    await bogorRef.update({ name: 'Kebun Diedit Panitia (DATA DEMO)' });

    // 3. Login kedua: melewati seluruh proses seeding (hanya 1 pembacaan marker, tidak menimpa edit)
    const batchSpy = jest.spyOn(firestore.db, 'batch');
    const getAllSpy = jest.spyOn(firestore.db, 'getAll');
    const second = await seedCompetitionDemoData(firestore.db, freshDemoId);
    expect(second.skipped).toBe(true);
    expect(second.created).toBe(0);
    expect(second.seedMs).toBe(0);
    expect(batchSpy).not.toHaveBeenCalled();
    // firebase-admin mengimplementasikan markerRef.get() di atas getAll(markerRef):
    // pastikan hanya tepat 1 panggilan dengan tepat 1 dokumen penanda (bukan 52 dokumen seed).
    expect(getAllSpy).toHaveBeenCalledTimes(1);
    expect(getAllSpy.mock.calls[0]).toHaveLength(1);
    batchSpy.mockRestore();
    getAllSpy.mockRestore();

    // Edit panitia tetap utuh
    expect((await bogorRef.get()).data()?.name).toBe('Kebun Diedit Panitia (DATA DEMO)');

    // 4. Simulasi seeding parsial: hapus 2 dokumen dan set marker belum COMPLETE (IN_PROGRESS)
    const deletedBlockRef = firestore.db.collection(COLLECTIONS.blocks).doc(demoDocId(freshDemoId, 'block-tea'));
    const deletedInvRef = firestore.db.collection(COLLECTIONS.inventory).doc(demoDocId(freshDemoId, 'inv-compost'));
    await Promise.all([
      deletedBlockRef.delete(),
      deletedInvRef.delete(),
      markerRef.set({ status: 'IN_PROGRESS', seedVersion: DEMO_SEED_VERSION, ownerId: freshDemoId }, { merge: true }),
    ]);

    const repaired = await seedCompetitionDemoData(firestore.db, freshDemoId);
    expect(repaired.skipped).toBe(false);
    expect(repaired.created).toBe(2);
    expect((await deletedBlockRef.get()).exists).toBe(true);
    expect((await deletedInvRef.get()).exists).toBe(true);
    expect((await markerRef.get()).data()?.status).toBe('COMPLETE');
    // Edit panitia yang sudah ada tidak tertimpa saat perbaikan parsial
    expect((await bogorRef.get()).data()?.name).toBe('Kebun Diedit Panitia (DATA DEMO)');

    // 5. Simulasi dua login bersamaan pada akun baru: tidak menghasilkan duplikat / error
    const concurrentDemoId = randomUUID();
    const [resA, resB] = await Promise.all([
      seedCompetitionDemoData(firestore.db, concurrentDemoId),
      seedCompetitionDemoData(firestore.db, concurrentDemoId),
    ]);
    expect([resA.skipped, resB.skipped].sort()).toEqual([false, true]);
    expect(resA.created + resB.created).toBe(49);
    const concurrentOrchards = await firestore.db
      .collection(COLLECTIONS.orchards)
      .where('ownerId', '==', concurrentDemoId)
      .get();
    expect(concurrentOrchards.size).toBe(3);
  });
});

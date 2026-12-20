import 'dotenv/config';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { randomUUID } from 'crypto';
import * as request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { signHs256Jwt } from '../src/common/jwt.util';
import { SupabaseService, VerifiedSupabaseUser } from '../src/common/supabase.service';
import { PrismaService } from '../src/database/prisma.service';

describe('Tahap 2 CRUD, Ownership & Stock Validation (PostgreSQL tanipilot)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;

  const userAId = randomUUID();
  const userBId = randomUUID();
  const createdOrchardIds: string[] = [];
  const createdBlockIds: string[] = [];
  const createdItemIds: string[] = [];
  const createdRuleIds: string[] = [];
  const tokenA = `test-supabase-valid-a-${userAId}`;
  const tokenB = `test-supabase-valid-b-${userBId}`;
  let localJwtToken: string;

  beforeAll(async () => {
    localJwtToken = signHs256Jwt(
      { sub: userAId, email: `local-only-${userAId.slice(0, 8)}@test.local`, fullName: 'Lokal' },
      process.env.JWT_SECRET?.trim() || 'unused-local-secret',
    );

    const testSupabaseUsers: Record<string, VerifiedSupabaseUser> = {
      [tokenA]: {
        id: userAId,
        email: `manager-a-${userAId.slice(0, 8)}@test.local`,
        fullName: 'Pengelola A',
        verificationMethod: 'getClaims',
      },
      [tokenB]: {
        id: userBId,
        email: `manager-b-${userBId.slice(0, 8)}@test.local`,
        fullName: 'Pengelola B',
        verificationMethod: 'getClaims',
      },
    };

    const supabaseTestStub = {
      getStatus: () => ({
        configured: true,
        hasServiceRole: false,
        storageBucket: 'plant-detections',
      }),
      isStorageConfigured: () => false,
      verifyAccessToken: async (token: string) => testSupabaseUsers[token] ?? null,
      uploadPrivateObject: async () => {
        throw new Error('Supabase Storage test stub: secret key belum tersedia.');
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

    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    if (prisma && prisma.isConnected()) {
      // Hapus hanya record yang dibuat oleh sesi pengujian ini (berdasarkan ID spesifik)
      for (const blockId of createdBlockIds) {
        await prisma.block.delete({ where: { id: blockId } }).catch(() => undefined);
      }
      for (const orchardId of createdOrchardIds) {
        await prisma.orchard.delete({ where: { id: orchardId } }).catch(() => undefined);
      }
      for (const itemId of createdItemIds) {
        await prisma.inventoryItem.delete({ where: { id: itemId } }).catch(() => undefined);
      }
      for (const ruleId of createdRuleIds) {
        await prisma.doseRule.delete({ where: { id: ruleId } }).catch(() => undefined);
      }
      for (const testUserId of [userAId, userBId]) {
        const existing = await prisma.userProfile.findUnique({ where: { id: testUserId } });
        if (existing) {
          await prisma.userProfile.delete({ where: { id: testUserId } });
        }
      }
    }
    if (app) {
      await app.close();
    }
  });

  it('rejects unauthenticated, invalid, expired, and local JWT_SECRET tokens on protected endpoints', async () => {
    await request(app.getHttpServer()).get('/api/v1/orchards').expect(401);
    await request(app.getHttpServer()).get('/api/v1/blocks').expect(401);
    await request(app.getHttpServer()).get('/api/v1/inventory').expect(401);
    await request(app.getHttpServer()).get('/api/v1/dose-rules').expect(401);
    await request(app.getHttpServer()).get('/api/v1/users/profile').expect(401);

    await request(app.getHttpServer())
      .get('/api/v1/orchards')
      .set('Authorization', 'Bearer invalid-token')
      .expect(401);

    await request(app.getHttpServer())
      .get('/api/v1/orchards')
      .set('Authorization', 'Bearer expired-token')
      .expect(401);

    await request(app.getHttpServer())
      .get('/api/v1/orchards')
      .set('Authorization', `Bearer ${localJwtToken}`)
      .expect(401);
  });

  it('syncs UserProfile on authenticated session and updates profile', async () => {
    const sessionRes = await request(app.getHttpServer())
      .get('/api/v1/auth/session')
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);

    expect(sessionRes.body.authenticated).toBe(true);
    expect(sessionRes.body.profile.id).toBe(userAId);
    expect(sessionRes.body.profile.role).toBe('ORCHARD_MANAGER');

    const patchRes = await request(app.getHttpServer())
      .patch('/api/v1/users/profile')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ fullName: 'Pengelola Kebun A Teruji', phone: '+628111222333' })
      .expect(200);

    expect(patchRes.body.fullName).toBe('Pengelola Kebun A Teruji');
    expect(patchRes.body.phone).toBe('+628111222333');
  });

  it('performs full CRUD on Orchards and Blocks with strict ownership enforcement', async () => {
    const createOrchard = await request(app.getHttpServer())
      .post('/api/v1/orchards')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        name: 'Kebun Jeruk Uji Coba',
        location: 'Batu, Malang',
        totalAreaHa: 3.5,
        primaryCrop: 'CITRUS',
        conditionNotes: 'Kondisi baik',
      })
      .expect(201);

    const orchardId = createOrchard.body.id as string;
    expect(orchardId).toBeTruthy();
    createdOrchardIds.push(orchardId);

    // Reject invalid orchard/block fields
    await request(app.getHttpServer())
      .post('/api/v1/orchards')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: '   ', location: '   ', totalAreaHa: -1 })
      .expect(400);

    // User B cannot access, update, delete, or create block on User A's orchard
    await request(app.getHttpServer())
      .get(`/api/v1/orchards/${orchardId}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(403);

    await request(app.getHttpServer())
      .patch(`/api/v1/orchards/${orchardId}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ name: 'Kebun Bajakan' })
      .expect(403);

    await request(app.getHttpServer())
      .delete(`/api/v1/orchards/${orchardId}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/v1/blocks')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ orchardId, name: 'Blok Ilegal', areaHa: 1.0, cropType: 'CITRUS' })
      .expect(403);

    // Reject invalid block population/age/area
    await request(app.getHttpServer())
      .post('/api/v1/blocks')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ orchardId, name: 'Blok Invalid', areaHa: 0, plantCount: -5, plantAgeMonths: -1 })
      .expect(400);

    // User A creates a block
    const createBlock = await request(app.getHttpServer())
      .post('/api/v1/blocks')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        orchardId,
        name: 'Blok A — Keprok',
        areaHa: 1.5,
        cropType: 'CITRUS',
        plantCount: 400,
        plantAgeMonths: 30,
      })
      .expect(201);

    const blockId = createBlock.body.id as string;
    expect(blockId).toBeTruthy();
    createdBlockIds.push(blockId);
    expect(createBlock.body.plantCount).toBe(400);

    // User B cannot read, update, or delete User A's block
    await request(app.getHttpServer())
      .get(`/api/v1/blocks/${blockId}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(403);

    await request(app.getHttpServer())
      .patch(`/api/v1/blocks/${blockId}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ plantCount: 999 })
      .expect(403);

    await request(app.getHttpServer())
      .delete(`/api/v1/blocks/${blockId}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(403);

    // User A updates orchard and block
    const updateBlock = await request(app.getHttpServer())
      .patch(`/api/v1/blocks/${blockId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ plantCount: 420 })
      .expect(200);
    expect(updateBlock.body.plantCount).toBe(420);

    const updateOrchard = await request(app.getHttpServer())
      .patch(`/api/v1/orchards/${orchardId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ totalAreaHa: 4.0 })
      .expect(200);
    expect(updateOrchard.body.totalAreaHa).toBe(4);

    // Delete block then orchard
    await request(app.getHttpServer())
      .delete(`/api/v1/blocks/${blockId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);

    await request(app.getHttpServer())
      .delete(`/api/v1/orchards/${orchardId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
  });

  it('performs Inventory CRUD, records StockMovement, enforces minimum & non-negative stock', async () => {
    const createItem = await request(app.getHttpServer())
      .post('/api/v1/inventory')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        productName: 'Pupuk NPK Uji',
        category: 'FERTILIZER',
        activeIngredient: 'NPK 16-16-16',
        initialStock: 20,
        unit: 'kg',
        minimumStock: 25,
      })
      .expect(201);

    const itemId = createItem.body.id as string;
    createdItemIds.push(itemId);
    expect(createItem.body.currentStock).toBe(20);
    expect(createItem.body.isLowStock).toBe(true);

    // Update product metadata (minimumStock) & verify lowStockOnly filter
    const updatedItem = await request(app.getHttpServer())
      .patch(`/api/v1/inventory/${itemId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ minimumStock: 30, notes: 'Stok minimum diperbarui' })
      .expect(200);
    expect(updatedItem.body.minimumStock).toBe(30);
    expect(updatedItem.body.isLowStock).toBe(true);

    const lowStockList = await request(app.getHttpServer())
      .get('/api/v1/inventory?lowStockOnly=true')
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(lowStockList.body.some((i: { id: string }) => i.id === itemId)).toBe(true);

    // Add stock IN (+30 -> 50 > minimum 30)
    const moveIn = await request(app.getHttpServer())
      .post('/api/v1/inventory/movements')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        itemId,
        movementType: 'IN',
        quantityChange: 30,
        referenceNote: 'Pembelian tambahan',
      })
      .expect(201);

    expect(moveIn.body.item.currentStock).toBe(50);
    expect(moveIn.body.item.isLowStock).toBe(false);
    expect(moveIn.body.movement.balanceAfter).toBe(50);

    // Reject negative stock adjustment (-100 when current is 50)
    await request(app.getHttpServer())
      .post('/api/v1/inventory/movements')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        itemId,
        movementType: 'ADJUSTMENT',
        quantityChange: -100,
        referenceNote: 'Uji tolak stok negatif',
      })
      .expect(400);

    // User B cannot access, update, or mutate User A's inventory
    await request(app.getHttpServer())
      .get(`/api/v1/inventory/${itemId}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(403);

    await request(app.getHttpServer())
      .patch(`/api/v1/inventory/${itemId}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ productName: 'Produk Ilegal' })
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/v1/inventory/movements')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ itemId, movementType: 'IN', quantityChange: 5 })
      .expect(403);

    const movementsRes = await request(app.getHttpServer())
      .get(`/api/v1/inventory/movements?itemId=${itemId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(movementsRes.body.length).toBe(2);
  });

  it('performs DoseRule CRUD and prevents simulation rules from being marked VERIFIED', async () => {
    // Simulation rule marked VERIFIED must fail with 400
    await request(app.getHttpServer())
      .post('/api/v1/dose-rules')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        targetCrop: 'CITRUS',
        targetPestOrDisease: 'Kutu daun',
        productName: 'Insektisida Simulasi',
        doseAmount: 0.5,
        doseUnit: 'ml/L',
        applicationMethod: 'Semprot',
        sourceReference: 'Data simulasi',
        verificationStatus: 'VERIFIED',
        isSimulation: true,
      })
      .expect(400);

    const createVerified = await request(app.getHttpServer())
      .post('/api/v1/dose-rules')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        targetCrop: 'CITRUS',
        targetPestOrDisease: 'Defisiensi NPK',
        productName: 'Pupuk NPK 16-16-16',
        doseAmount: 150,
        doseUnit: 'gram/pohon',
        applicationMethod: 'Tabur melingkar di bawah kanopi',
        sourceReference: 'Label resmi produk NPK',
        safetyNotes: 'Siram setelah penaburan.',
        verificationStatus: 'VERIFIED',
        isSimulation: false,
      })
      .expect(201);

    const ruleId = createVerified.body.id as string;
    createdRuleIds.push(ruleId);

    const verifiedList = await request(app.getHttpServer())
      .get('/api/v1/dose-rules?verifiedOnly=true')
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(verifiedList.body.some((r: { id: string }) => r.id === ruleId)).toBe(true);

    const detail = await request(app.getHttpServer())
      .get(`/api/v1/dose-rules/${ruleId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(detail.body.id).toBe(ruleId);

    await request(app.getHttpServer())
      .get(`/api/v1/dose-rules/${ruleId}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(403);

    const updated = await request(app.getHttpServer())
      .patch(`/api/v1/dose-rules/${ruleId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ doseAmount: 175 })
      .expect(200);
    expect(updated.body.doseAmount).toBe(175);

    await request(app.getHttpServer())
      .delete(`/api/v1/dose-rules/${ruleId}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(403);

    await request(app.getHttpServer())
      .delete(`/api/v1/dose-rules/${ruleId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
  });
});

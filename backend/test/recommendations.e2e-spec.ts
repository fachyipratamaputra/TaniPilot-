import { INestApplication, ValidationPipe } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { randomUUID } from "crypto";
import request from "supertest";
import { App } from "supertest/types";
import { demoId, seedDemoData } from "../scripts/demo-data";
import { AppModule } from "../src/app.module";
import { SupabaseService } from "../src/common/supabase.service";
import { FirestoreService } from "../src/database/firestore/firestore.service";
import { ActivityRepository } from "../src/database/repositories/activity.repository";
import { InventoryRepository } from "../src/database/repositories/inventory.repository";
import { TaniPilotDataService } from "../src/database/repositories/tanipilot-data.service";
import { WorkRepository } from "../src/database/repositories/work.repository";
import { KnowledgeBaseService } from "../src/knowledge-base/knowledge-base.service";
import { clearFirestore } from "./emulator";

describe("Data demo jeruk dan riwayat rekomendasi (Firestore Emulator)", () => {
  let app: INestApplication<App>;
  let data: TaniPilotDataService;
  let activity: ActivityRepository;
  let work: WorkRepository;
  let inventory: InventoryRepository;
  let firestore: FirestoreService;
  const owner = randomUUID();
  const other = randomUUID();
  let orchardId: string;
  let blockId: string;

  beforeAll(async () => {
    const users: Record<string, string> = {
      "token-owner": owner,
      "token-other": other,
    };
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SupabaseService)
      .useValue({
        getStatus: () => ({
          configured: true,
          hasServiceRole: false,
          storageBucket: "x",
        }),
        isStorageConfigured: () => false,
        verifyAccessToken: async (token: string) =>
          users[token]
            ? {
                id: users[token],
                email: `${token}@test.local`,
                fullName: token,
                verificationMethod: "getClaims",
              }
            : null,
        createSignedUrl: async () => null,
      })
      .compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
    data = app.get(TaniPilotDataService);
    activity = app.get(ActivityRepository);
    work = app.get(WorkRepository);
    inventory = app.get(InventoryRepository);
    firestore = app.get(FirestoreService);
    await clearFirestore();
    ({ orchardId, blockId } = await seedDemoData(firestore.db, owner));
  });

  afterAll(async () => {
    await clearFirestore();
    await app.close();
  });

  const count = async (collection: string) =>
    (await firestore.db.collection(collection).get()).size;

  const input = (requestId = "req-1") => ({
    requestId,
    orchardId,
    blockId,
    isSimulation: true,
    context: {
      weather: {
        source: "open-meteo",
        fetchedAt: "2026-12-29T00:00:00.000Z",
        precipitationProbabilityMaxPct: 80,
        conditionLabel: "Hujan (simulasi)",
      },
      symptoms: ["bercak gelap di bawah daun"],
      referenceIds: [
        "citrus-greasy-spot-eppo",
        "https://ask.ifas.ufl.edu/publication/CG093",
      ],
      careRuleIds: [demoId(owner, "irrigation-rain")],
      diseasePrediction: {
        kandidat: ["greasy_spot"],
        sumber: "simulasi, bukan keluaran model",
      },
    },
    recommendation: {
      summary: "Hujan diprakirakan: tunda penyiraman dan periksa daun.",
      irrigation: "Tunda penyiraman.",
      disease: "Periksa kemungkinan greasy spot.",
    },
  });

  it("seed aman diulang dan data kebun, aturan, referensi bisa dibaca", async () => {
    expect((await seedDemoData(firestore.db, owner)).created).toBe(0);
    expect(await count("orchards")).toBe(1);
    expect(await count("care_rules")).toBe(4);

    const orchard = await data.getOrchard(owner, orchardId);
    expect([orchard.primaryCrop, orchard.latitude, orchard.longitude]).toEqual([
      "CITRUS",
      -6.8886,
      109.6753,
    ]);
    expect((await data.listOrchards(owner)).map((o) => o.id)).toEqual([
      orchardId,
    ]);
    expect((await data.listBlocks(owner, orchardId)).map((b) => b.id)).toEqual([
      blockId,
    ]);

    const rain = await data.listCareRules(owner, {
      type: "IRRIGATION",
      cropType: "CITRUS",
      weatherCondition: "RAIN_EXPECTED",
    });
    expect(rain.map((r) => r.id)).toEqual([demoId(owner, "irrigation-rain")]);
    expect(
      await data.listCareRules(owner, {
        type: "FERTILIZATION",
        growthPhase: "GENERATIVE",
      }),
    ).toHaveLength(1);
    expect(await data.listCareRules(other)).toEqual([]);

    const knowledge = app.get(KnowledgeBaseService);
    for (const id of [
      "greasy-spot-eppo",
      "melanose-eppo",
      "anthracnose-ucipm",
    ]) {
      expect(knowledge.getEntryById(`citrus-${id}`).url).toMatch(/^https:/);
    }
  });

  it("awal -> koreksi -> gagal -> coba lagi -> akhir, tanpa duplikat", async () => {
    const [first, again] = await Promise.all([
      data.startRecommendation(owner, input()),
      data.startRecommendation(owner, input()),
    ]);
    expect([first.replayed, again.replayed].sort()).toEqual([false, true]);
    expect(again.session.id).toBe(first.session.id);
    const id = first.session.id;
    expect(first.session.context.weatherSource).toBe("open-meteo");
    expect(first.session.context.weatherFetchedAt).toBe(
      "2026-12-29T00:00:00.000Z",
    );
    await expect(
      data.startRecommendation(owner, {
        ...input("req-2"),
        context: { weather: { suhu: 30 } },
      }),
    ).rejects.toThrow("sumber dan waktu");
    expect(first.session.status).toBe("WAITING_FEEDBACK");
    expect(first.session.initialAt).toBeInstanceOf(Date);
    await expect(
      data.reassessRecommendation(owner, id, async () => ({})),
    ).rejects.toThrow("Menunggu");

    const url = `/api/v1/recommendations/${id}/feedback`;
    const body = {
      feedbackId: "fb-1",
      type: "CORRECTION",
      note: "Prakiraan hujan, tapi di kebun cuma mendung.",
    };
    const send = (token: string, payload: object) =>
      request(app.getHttpServer())
        .post(url)
        .set("Authorization", `Bearer ${token}`)
        .send(payload);

    await send("token-other", body).expect(403);
    await send("token-owner", { ...body, ownerId: other }).expect(400);
    expect((await send("token-owner", body).expect(201)).body.replayed).toBe(
      false,
    );
    expect((await send("token-owner", body).expect(201)).body.replayed).toBe(
      true,
    );
    await send("token-owner", { ...body, feedbackId: "fb-2" }).expect(409);

    await expect(
      data.reassessRecommendation(owner, id, async () => {
        throw new Error("agent simulasi gagal");
      }),
    ).rejects.toThrow("agent simulasi gagal");
    const failed = await data.getRecommendation(owner, id);
    expect(failed.status).toBe("FEEDBACK_RECEIVED");
    expect(failed.finalRecommendation).toBeNull();
    expect(failed.feedback?.note).toBe(body.note);
    expect(failed.lastReassessFailedAt).toBeInstanceOf(Date);
    expect(failed.initialRecommendation).toEqual(
      first.session.initialRecommendation,
    );

    const assess = jest.fn(async () => ({
      summary: "Di kebun hanya mendung: cek tanah dulu, siram bila kering.",
      irrigation: (
        await data.listCareRules(owner, { weatherCondition: "NO_RAIN" })
      )[0].recommendation,
      disease: "Tetap periksa kemungkinan greasy spot.",
    }));
    const done = await data.reassessRecommendation(owner, id, assess);
    expect(done.session.status).toBe("COMPLETED");
    expect(done.session.finalizedAt).toBeInstanceOf(Date);
    expect(done.session.initialRecommendation).toEqual(
      first.session.initialRecommendation,
    );
    expect(done.session.initialAt).toEqual(first.session.initialAt);
    expect(
      (await data.reassessRecommendation(owner, id, assess)).replayed,
    ).toBe(true);
    expect((await data.startRecommendation(owner, input())).replayed).toBe(
      true,
    );
    expect(assess).toHaveBeenCalledTimes(1);
    expect(await count("recommendation_sessions")).toBe(1);

    const auditSnap = await firestore.db
      .collection("audit_logs")
      .where("entityType", "==", "RecommendationSession")
      .where("entityId", "==", id)
      .get();
    const auditEvents = auditSnap.docs.map((doc) => doc.data());
    expect(auditEvents).toHaveLength(3);
    expect(
      auditEvents.map((e) => ({ action: e.action, actorType: e.actorType })).sort((a, b) =>
        String(a.action).localeCompare(String(b.action)),
      ),
    ).toEqual([
      { action: "CREATE_RECOMMENDATION", actorType: "AI_AGENT" },
      { action: "FINALIZE_RECOMMENDATION", actorType: "AI_AGENT" },
      { action: "SUBMIT_RECOMMENDATION_FEEDBACK", actorType: "USER" },
    ]);
    // Pastikan teks catatan bebas pengguna tidak disimpan mentah ke audit log
    expect(JSON.stringify(auditEvents)).not.toContain(body.note);

    const res = await request(app.getHttpServer())
      .get(`/api/v1/recommendations?orchardId=${orchardId}`)
      .set("Authorization", "Bearer token-owner")
      .expect(200);
    expect(res.body).toHaveLength(1);
    if (process.env.PRINT_EXAMPLE) {
      const example = { ...res.body[0], ownerId: undefined };
      process.stdout.write(`\n${JSON.stringify(example, null, 2)}\n`);
    }
  });

  it("pengguna lain tidak bisa membaca atau menulis rekomendasi milik pengguna lain", async () => {
    const [session] = await data.listRecommendations(owner);
    await expect(data.getRecommendation(other, session.id)).rejects.toThrow(
      "akses",
    );
    await expect(data.startRecommendation(other, input())).rejects.toThrow(
      "akses",
    );
    expect(await data.listRecommendations(other)).toEqual([]);
    await request(app.getHttpServer())
      .get("/api/v1/recommendations")
      .expect(401);

  });

  it("endpoint laporan memuat halaman berurutan, menerapkan filter, dan membatasi data per pemilik", async () => {
    const foreignLog = await activity.appendAuditLog(other, {
      actorType: "USER",
      action: "FOREIGN_TEST_EVENT",
      entityType: "Test",
    });
    const first = await request(app.getHttpServer())
      .get("/api/v1/reports/audit-logs/page?fromDate=2020-01-01&limit=1")
      .set("Authorization", "Bearer token-owner")
      .expect(200);
    expect(first.body.items).toHaveLength(1);
    expect(first.body.hasMore).toBe(true);

    const rows = [...first.body.items];
    let cursor = first.body.nextCursor as string;
    while (cursor) {
      const page = await request(app.getHttpServer())
        .get(`/api/v1/reports/audit-logs/page?fromDate=2020-01-01&limit=1&cursor=${encodeURIComponent(cursor)}`)
        .set("Authorization", "Bearer token-owner")
        .expect(200);
      rows.push(...page.body.items);
      cursor = page.body.nextCursor;
      if (!page.body.hasMore) break;
    }

    expect(rows.length).toBeGreaterThan(1);
    expect(new Set(rows.map((row: { id: string }) => row.id)).size).toBe(rows.length);
    expect(rows.some((row: { id: string }) => row.id === foreignLog.id)).toBe(false);

    const changedRange = await request(app.getHttpServer())
      .get(`/api/v1/reports/audit-logs/page?fromDate=2021-01-01&limit=1&cursor=${encodeURIComponent(first.body.nextCursor)}`)
      .set("Authorization", "Bearer token-owner")
      .expect(400);
    expect(changedRange.body.message).toContain("filter laporan");

    const futureRange = await request(app.getHttpServer())
      .get("/api/v1/reports/audit-logs/page?fromDate=2999-01-01&limit=1")
      .set("Authorization", "Bearer token-owner")
      .expect(200);
    expect(futureRange.body.items).toEqual([]);
    expect(futureRange.body.hasMore).toBe(false);

    await request(app.getHttpServer())
      .get("/api/v1/reports/audit-logs/page?limit=1")
      .expect(401);

    // Uji pagination, filter tanggal, deduplikasi, dan isolasi pemilik pada:
    // work-schedules/report-page, realizations/report-page, inventory/movements/report-page
    const otherOrchard = await seedDemoData(firestore.db, other);
    const item = await inventory.createItem(owner, {
      productName: "Pupuk NPK Uji",
      category: "FERTILIZER",
      activeIngredient: "NPK",
      currentStock: 20,
      unit: "kg",
      minimumStock: 2,
      notes: null,
      isSimulation: false,
    });
    const otherItem = await inventory.createItem(other, {
      productName: "Pupuk Asing",
      category: "FERTILIZER",
      activeIngredient: "NPK",
      currentStock: 10,
      unit: "kg",
      minimumStock: 1,
      notes: null,
      isSimulation: false,
    });
    const foreignMovement = (
      await inventory.applyMovement(other, {
        itemId: otherItem.id,
        movementType: "IN",
        quantityChange: 5,
        referenceNote: "Milik pengguna lain",
      })
    ).movement;

    const sched1 = await work.saveDraft(owner, {
      blockId,
      inventoryItemId: item.id,
      title: "Pemupukan 1",
      workType: "FERTILIZATION",
      scheduledAt: new Date("2026-06-01T01:00:00.000Z"),
      plannedQuantity: 2,
      plannedUnit: "kg",
      generatedByAi: true,
      recommendationReason: "Uji halaman 1",
    });
    const sched2 = await work.saveDraft(owner, {
      blockId,
      inventoryItemId: item.id,
      title: "Pemupukan 2",
      workType: "FERTILIZATION",
      scheduledAt: new Date("2026-06-10T01:00:00.000Z"),
      plannedQuantity: 3,
      plannedUnit: "kg",
      generatedByAi: false,
    });
    const foreignSched = await work.saveDraft(other, {
      blockId: otherOrchard.blockId,
      title: "Jadwal asing",
      workType: "INSPECTION",
      scheduledAt: new Date("2026-06-05T01:00:00.000Z"),
    });

    await work.saveApproval(owner, {
      workScheduleId: sched1.id,
      decision: "APPROVED",
      nextStatus: "APPROVED",
    });
    await work.saveApproval(owner, {
      workScheduleId: sched2.id,
      decision: "APPROVED",
      nextStatus: "APPROVED",
    });
    const real1 = (
      await work.confirmRealization(owner, {
        workScheduleId: sched1.id,
        idempotencyKey: "real-page-1",
        actualDate: new Date("2026-06-02T01:00:00.000Z"),
        actualQuantityUsed: 2,
        quantityUnit: "kg",
      })
    ).realization;
    const real2 = (
      await work.confirmRealization(owner, {
        workScheduleId: sched2.id,
        idempotencyKey: "real-page-2",
        actualDate: new Date("2026-06-11T01:00:00.000Z"),
        actualQuantityUsed: 3,
        quantityUnit: "kg",
      })
    ).realization;

    const collectAll = async (path: string) => {
      const items: Array<{ id: string }> = [];
      let pageCursor: string | undefined;
      for (let guard = 0; guard < 20; guard += 1) {
        const sep = path.includes("?") ? "&" : "?";
        const url = `${path}${sep}limit=1${pageCursor ? `&cursor=${encodeURIComponent(pageCursor)}` : ""}`;
        const res = await request(app.getHttpServer())
          .get(url)
          .set("Authorization", "Bearer token-owner")
          .expect(200);
        items.push(...res.body.items);
        if (!res.body.hasMore) return items;
        pageCursor = res.body.nextCursor as string;
      }
      throw new Error(`Pagination tidak selesai untuk ${path}`);
    };

    const scheduleRows = await collectAll(
      "/api/v1/work-schedules/report-page?fromDate=2026-06-01&toDate=2026-06-30",
    );
    expect(scheduleRows.map((row) => row.id)).toEqual([sched1.id, sched2.id]);
    expect(scheduleRows.some((row) => row.id === foreignSched.id)).toBe(false);

    const realizationRows = await collectAll(
      "/api/v1/realizations/report-page?fromDate=2026-06-01&toDate=2026-06-30",
    );
    expect(realizationRows.map((row) => row.id)).toEqual([real1.id, real2.id]);

    const movementRows = await collectAll(
      "/api/v1/inventory/movements/report-page?fromDate=2020-01-01",
    );
    expect(movementRows.length).toBeGreaterThanOrEqual(3); // stok awal + 2 realisasi
    expect(new Set(movementRows.map((row) => row.id)).size).toBe(movementRows.length);
    expect(movementRows.some((row) => row.id === foreignMovement.id)).toBe(false);

    for (const protectedPath of [
      "/api/v1/work-schedules/report-page",
      "/api/v1/realizations/report-page",
      "/api/v1/inventory/movements/report-page",
    ]) {
      await request(app.getHttpServer()).get(protectedPath).expect(401);
    }
  });

  it("riwayat dan detail rekomendasi hanya dibaca dan tetap terikat ke akun", async () => {
    const created = await data.startRecommendation(owner, input("read-only-check"));
    const before = created.session.status;
    const list = await request(app.getHttpServer())
      .get(`/api/v1/recommendations?orchardId=${orchardId}`)
      .set("Authorization", "Bearer token-owner")
      .expect(200);
    expect(list.body.some((item: { id: string }) => item.id === created.session.id)).toBe(true);

    const detail = await request(app.getHttpServer())
      .get(`/api/v1/recommendations/${created.session.id}`)
      .set("Authorization", "Bearer token-owner")
      .expect(200);
    expect(detail.body.initialRecommendation.summary).toBe(
      created.session.initialRecommendation.summary,
    );
    expect(detail.body.status).toBe(before);
    await request(app.getHttpServer())
      .get(`/api/v1/recommendations/${created.session.id}`)
      .set("Authorization", "Bearer token-other")
      .expect(403);
    expect((await data.getRecommendation(owner, created.session.id)).status).toBe(before);

    await request(app.getHttpServer())
      .delete(`/api/v1/orchards/${orchardId}`)
      .set("Authorization", "Bearer token-owner")
      .expect(200);
    expect(await count("recommendation_sessions")).toBe(0);
  });
});

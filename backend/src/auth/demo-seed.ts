import { createHash } from 'crypto';
import type { DocumentReference, Firestore } from 'firebase-admin/firestore';
import { COLLECTIONS } from '../database/firestore/collections';
import { encodeJson, uniqueKeys } from '../database/firestore/codec';

const DEMO_TAG = 'DATA DEMO';
const FLORIDA_NOTE =
  'Prinsip umum dari panduan referensi (DATA DEMO); bukan anjuran lapangan langsung.';

export function demoDocId(ownerId: string, key: string): string {
  const h = createHash('sha256').update(`${ownerId}\ndemo-v2\n${key}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

export interface DemoSeedSummary {
  orchards: number;
  blocks: number;
  inventoryItems: number;
  stockMovements: number;
  doseRules: number;
  careRules: number;
  workSchedules: number;
  approvals: number;
  realizations: number;
  recommendations: number;
  conversations: number;
  auditLogs: number;
  created: number;
}

/**
 * Mengisi data contoh lengkap untuk akun demo panitia kompetisi.
 * - ID deterministik per `ownerId` + `key`, aman diulang (idempoten).
 * - Mewakili 8 komoditas utama: Kelapa Sawit, Karet, Kopi, Kakao, Teh, Kelapa, Tebu, Jeruk.
 * - Semua data diberi penanda jelas `DATA DEMO` dan tidak mencampur data produksi.
 * - Tidak memalsukan respons cuaca live BMKG / Open-Meteo (cuaca tetap diambil live oleh WeatherService).
 */
export async function seedCompetitionDemoData(
  db: Firestore,
  ownerId: string,
): Promise<DemoSeedSummary> {
  const nowMs = Date.now();
  const daysAgo = (days: number, hourOffset = 0) =>
    new Date(nowMs - days * 86_400_000 + hourOffset * 3_600_000);
  const daysFromNow = (days: number, hourOffset = 0) =>
    new Date(nowMs + days * 86_400_000 + hourOffset * 3_600_000);

  let created = 0;
  const counts: Omit<DemoSeedSummary, 'created'> = {
    orchards: 0,
    blocks: 0,
    inventoryItems: 0,
    stockMovements: 0,
    doseRules: 0,
    careRules: 0,
    workSchedules: 0,
    approvals: 0,
    realizations: 0,
    recommendations: 0,
    conversations: 0,
    auditLogs: 0,
  };

  const put = async (
    collection: string,
    key: string,
    data: Record<string, unknown>,
    counterKey?: keyof typeof counts,
    options?: { idempotentUniqueKey?: string },
  ) => {
    const id = demoDocId(ownerId, key);
    const ref = db.collection(collection).doc(id);
    const createdAt = (data.createdAt as Date | undefined) ?? daysAgo(1);
    const updatedAt = (data.updatedAt as Date | undefined) ?? createdAt;

    const isNew = await db.runTransaction(async (tx) => {
      if ((await tx.get(ref)).exists) return false;
      tx.create(ref, {
        ...data,
        id,
        ownerId,
        createdAt,
        updatedAt,
      });
      if (options?.idempotentUniqueKey) {
        tx.set(db.collection(COLLECTIONS.uniqueKeys).doc(options.idempotentUniqueKey), {
          refId: id,
        });
      }
      return true;
    });

    if (counterKey) counts[counterKey] += 1;
    if (isNew) created += 1;
    return id;
  };

  // --- 3 Kebun Demo (koordinat & kode wilayah Kemendagri ADM4 resmi terverifikasi BMKG agar cuaca live jujur) ---
  const orchardBogor = await put(
    COLLECTIONS.orchards,
    'orchard-bogor',
    {
      name: `Kebun Sawit & Karet Nusantara (${DEMO_TAG})`,
      location: 'Pabaton, Bogor Tengah, Kota Bogor, Jawa Barat (Lokasi Contoh)',
      latitude: -6.5894,
      longitude: 106.7948,
      adm4Code: '32.71.03.1003',
      totalAreaHa: 12.5,
      primaryCrop: 'OIL_PALM',
      conditionNotes: `${DEMO_TAG}: kebun percontohan komoditas Kelapa Sawit dan Karet.`,
      // Tetap false agar tampil di UI milik akun demo (isolasi dijaga penuh oleh ownerId demo).
      isSimulation: false,
      createdAt: daysAgo(60),
    },
    'orchards',
  );

  const orchardBandung = await put(
    COLLECTIONS.orchards,
    'orchard-bandung',
    {
      name: `Kebun Kopi, Kakao & Teh Priangan (${DEMO_TAG})`,
      location: 'Braga, Sumur Bandung, Kota Bandung, Jawa Barat (Lokasi Contoh)',
      latitude: -6.9181,
      longitude: 107.6085,
      adm4Code: '32.73.19.1001',
      totalAreaHa: 9.0,
      primaryCrop: 'COFFEE',
      conditionNotes: `${DEMO_TAG}: kebun percontohan komoditas Kopi, Kakao, dan Teh.`,
      isSimulation: false,
      createdAt: daysAgo(55),
    },
    'orchards',
  );

  const orchardMalang = await put(
    COLLECTIONS.orchards,
    'orchard-malang',
    {
      name: `Kebun Kelapa, Tebu & Jeruk Pesisir (${DEMO_TAG})`,
      location: 'Kauman, Klojen, Kota Malang, Jawa Timur (Lokasi Contoh)',
      latitude: -7.9795,
      longitude: 112.6274,
      adm4Code: '35.73.02.1007',
      totalAreaHa: 8.0,
      primaryCrop: 'CITRUS',
      conditionNotes: `${DEMO_TAG}: kebun percontohan komoditas Kelapa, Tebu, dan Jeruk.`,
      isSimulation: false,
      createdAt: daysAgo(50),
    },
    'orchards',
  );

  // --- 8 Blok Demo mewakili seluruh 8 komoditas wajib ---
  const blockDefs = [
    {
      key: 'block-oil-palm',
      orchardId: orchardBogor,
      name: `Blok Sawit A1 (${DEMO_TAG})`,
      areaHa: 6.5,
      cropType: 'OIL_PALM',
      variety: 'Tenera DxP (Contoh)',
      growthStage: 'FRUIT_DEVELOPMENT',
      plantCount: 850,
      plantAgeMonths: 60,
    },
    {
      key: 'block-rubber',
      orchardId: orchardBogor,
      name: `Blok Karet B1 (${DEMO_TAG})`,
      areaHa: 6.0,
      cropType: 'RUBBER',
      variety: 'PB 260 (Contoh)',
      growthStage: 'HARVEST',
      plantCount: 2400,
      plantAgeMonths: 84,
    },
    {
      key: 'block-coffee',
      orchardId: orchardBandung,
      name: `Blok Kopi Arabika C1 (${DEMO_TAG})`,
      areaHa: 3.5,
      cropType: 'COFFEE',
      variety: 'Arabika Gayo (Contoh)',
      growthStage: 'FLOWERING',
      plantCount: 4200,
      plantAgeMonths: 42,
    },
    {
      key: 'block-cocoa',
      orchardId: orchardBandung,
      name: `Blok Kakao D1 (${DEMO_TAG})`,
      areaHa: 3.0,
      cropType: 'COCOA',
      variety: 'Sulawesi 1 (Contoh)',
      growthStage: 'FRUIT_DEVELOPMENT',
      plantCount: 2800,
      plantAgeMonths: 48,
    },
    {
      key: 'block-tea',
      orchardId: orchardBandung,
      name: `Blok Teh E1 (${DEMO_TAG})`,
      areaHa: 2.5,
      cropType: 'TEA',
      variety: 'GMB 7 (Contoh)',
      growthStage: 'VEGETATIVE',
      plantCount: 15000,
      plantAgeMonths: 72,
    },
    {
      key: 'block-coconut',
      orchardId: orchardMalang,
      name: `Blok Kelapa F1 (${DEMO_TAG})`,
      areaHa: 3.0,
      cropType: 'COCONUT',
      variety: 'Kelapa Dalam (Contoh)',
      growthStage: 'HARVEST',
      plantCount: 360,
      plantAgeMonths: 96,
    },
    {
      key: 'block-sugarcane',
      orchardId: orchardMalang,
      name: `Blok Tebu G1 (${DEMO_TAG})`,
      areaHa: 3.0,
      cropType: 'SUGARCANE',
      variety: 'Bululawang (Contoh)',
      growthStage: 'VEGETATIVE',
      plantCount: null,
      plantAgeMonths: 8,
    },
    {
      key: 'block-citrus',
      orchardId: orchardMalang,
      name: `Blok Jeruk H1 (${DEMO_TAG})`,
      areaHa: 2.0,
      cropType: 'CITRUS',
      variety: 'Jeruk Keprok Batu (Contoh)',
      growthStage: 'FRUIT_DEVELOPMENT',
      plantCount: 640,
      plantAgeMonths: 36,
    },
  ] as const;

  const blockIds: Record<string, string> = {};
  for (const [idx, b] of blockDefs.entries()) {
    blockIds[b.key] = await put(
      COLLECTIONS.blocks,
      b.key,
      {
        orchardId: b.orchardId,
        name: b.name,
        areaHa: b.areaHa,
        cropType: b.cropType,
        variety: b.variety,
        growthStage: b.growthStage,
        activeStatus: 'ACTIVE',
        soilCondition: `${DEMO_TAG}: tanah lempung gembur`,
        plantCount: b.plantCount,
        plantAgeMonths: b.plantAgeMonths,
        plantedAt: null,
        latitude: null,
        longitude: null,
        conditionNotes: `${DEMO_TAG} untuk demonstrasi panitia kompetisi.`,
        isSimulation: false,
        createdAt: daysAgo(49 - idx),
      },
      'blocks',
    );
  }

  // --- 4 Produk Stok Demo + mutasi stok awal ---
  const invNpk = await put(
    COLLECTIONS.inventory,
    'inv-npk',
    {
      productName: `Pupuk NPK 15-15-15 (${DEMO_TAG})`,
      category: 'FERTILIZER',
      activeIngredient: 'Nitrogen, Fosfor, Kalium',
      currentStock: 140,
      unit: 'kg',
      minimumStock: 20,
      notes: `${DEMO_TAG}: saldo setelah 1 pemakaian realisasi contoh (10 kg).`,
      isSimulation: false,
      createdAt: daysAgo(40),
    },
    'inventoryItems',
  );
  const invUrea = await put(
    COLLECTIONS.inventory,
    'inv-urea',
    {
      productName: `Pupuk Urea (${DEMO_TAG})`,
      category: 'FERTILIZER',
      activeIngredient: 'Nitrogen 46%',
      currentStock: 80,
      unit: 'kg',
      minimumStock: 15,
      notes: `${DEMO_TAG}: stok untuk simulasi demo.`,
      isSimulation: false,
      createdAt: daysAgo(39),
    },
    'inventoryItems',
  );
  const invFungicide = await put(
    COLLECTIONS.inventory,
    'inv-fungicide',
    {
      productName: `Fungisida Tembaga (${DEMO_TAG})`,
      category: 'PESTICIDE',
      activeIngredient: 'Tembaga hidroksida (contoh)',
      currentStock: 12,
      unit: 'liter',
      minimumStock: 3,
      notes: `${DEMO_TAG}: stok contoh untuk skenario perawatan.`,
      isSimulation: false,
      createdAt: daysAgo(38),
    },
    'inventoryItems',
  );
  const invCompost = await put(
    COLLECTIONS.inventory,
    'inv-compost',
    {
      productName: `Pupuk Kompos Organik (${DEMO_TAG})`,
      category: 'FERTILIZER',
      activeIngredient: 'Bahan organik matang',
      currentStock: 18,
      unit: 'kg',
      minimumStock: 20,
      notes: `${DEMO_TAG}: sengaja di bawah batas minimum untuk contoh peringatan stok rendah.`,
      isSimulation: false,
      createdAt: daysAgo(37),
    },
    'inventoryItems',
  );

  for (const m of [
    { key: 'mov-init-npk', itemId: invNpk, qty: 150, bal: 150, note: `${DEMO_TAG}: stok awal NPK`, days: 40 },
    { key: 'mov-init-urea', itemId: invUrea, qty: 80, bal: 80, note: `${DEMO_TAG}: stok awal Urea`, days: 39 },
    { key: 'mov-init-fung', itemId: invFungicide, qty: 12, bal: 12, note: `${DEMO_TAG}: stok awal Fungisida`, days: 38 },
    { key: 'mov-init-comp', itemId: invCompost, qty: 18, bal: 18, note: `${DEMO_TAG}: stok awal Kompos`, days: 37 },
  ]) {
    await put(
      COLLECTIONS.stockMovements,
      m.key,
      {
        itemId: m.itemId,
        realizationId: null,
        movementType: 'IN',
        quantityChange: m.qty,
        balanceAfter: m.bal,
        referenceNote: m.note,
        createdAt: daysAgo(m.days),
      },
      'stockMovements',
    );
  }

  // --- 2 Aturan Dosis Demo (jujur ditandai SIMULATION_ONLY agar tidak dianggap anjuran resmi) ---
  await put(
    COLLECTIONS.doseRules,
    'dose-citrus-demo',
    {
      targetCrop: 'CITRUS',
      targetPestOrDisease: 'Pemeliharaan nutrisi (contoh)',
      productName: 'Pupuk NPK 15-15-15',
      activeIngredient: 'NPK',
      doseAmount: 100,
      doseUnit: 'gram/pohon',
      applicationMethod: 'Tabur melingkar di tajuk (contoh demo)',
      sourceReference: `${DEMO_TAG} — bukan rujukan agronomi resmi`,
      safetyNotes: 'Gunakan hasil uji tanah/daun dan label produk resmi di lapangan.',
      verificationStatus: 'SIMULATION_ONLY',
      isSimulation: true,
      createdAt: daysAgo(35),
    },
    'doseRules',
  );
  await put(
    COLLECTIONS.doseRules,
    'dose-coffee-demo',
    {
      targetCrop: 'COFFEE',
      targetPestOrDisease: 'Karat daun (contoh inspeksi)',
      productName: 'Fungisida Tembaga',
      activeIngredient: 'Tembaga hidroksida',
      doseAmount: 2,
      doseUnit: 'ml/liter',
      applicationMethod: 'Aplikasi preventif sesuai label resmi (contoh demo)',
      sourceReference: `${DEMO_TAG} — bukan rujukan agronomi resmi`,
      safetyNotes: 'Wajib APD dan patuhi masa tunggu panen.',
      verificationStatus: 'PENDING_REVIEW',
      isSimulation: true,
      createdAt: daysAgo(34),
    },
    'doseRules',
  );

  // --- 4 Aturan Perawatan Demo (referensi UF/IFAS untuk jeruk, ditandai isSimulation: true) ---
  const careRuleSpecs = [
    {
      key: 'care-rain',
      type: 'IRRIGATION',
      weatherCondition: 'RAIN_EXPECTED',
      growthPhase: null,
      recommendation: `Tunda penyiraman rutin, lalu cek kelembapan tanah setelah hujan. ${FLORIDA_NOTE}`,
    },
    {
      key: 'care-no-rain',
      type: 'IRRIGATION',
      weatherCondition: 'NO_RAIN',
      growthPhase: null,
      recommendation: `Cek kelembapan tanah zona akar; siram secukupnya bila kering. ${FLORIDA_NOTE}`,
    },
    {
      key: 'care-fert-veg',
      type: 'FERTILIZATION',
      weatherCondition: null,
      growthPhase: 'VEGETATIVE',
      recommendation: `Bagi pemupukan menjadi beberapa tahap; dosis ditentukan dari analisis daun/tanah. ${FLORIDA_NOTE}`,
    },
    {
      key: 'care-fert-gen',
      type: 'FERTILIZATION',
      weatherCondition: null,
      growthPhase: 'GENERATIVE',
      recommendation: `Hindari pemupukan menjelang hujan lebat pada fase berbunga/buah muda. ${FLORIDA_NOTE}`,
    },
  ];
  const careRuleIds: string[] = [];
  for (const cr of careRuleSpecs) {
    careRuleIds.push(
      await put(
        COLLECTIONS.careRules,
        cr.key,
        {
          cropType: 'CITRUS',
          type: cr.type,
          weatherCondition: cr.weatherCondition,
          growthPhase: cr.growthPhase,
          recommendation: cr.recommendation,
          sourceName: `UF/IFAS Citrus Guide (${DEMO_TAG})`,
          sourceUrl:
            cr.type === 'IRRIGATION'
              ? 'https://ask.ifas.ufl.edu/publication/CG093'
              : 'https://ask.ifas.ufl.edu/publication/CG091',
          isSimulation: true,
          createdAt: daysAgo(33),
        },
        'careRules',
      ),
    );
  }

  // --- 5 Jadwal Kerja Demo mencakup seluruh alur HITL (DRAFT, PENDING_APPROVAL, APPROVED, COMPLETED, REJECTED) ---
  const schedDraft = await put(
    COLLECTIONS.workSchedules,
    'sched-draft',
    {
      blockId: blockIds['block-oil-palm'],
      inventoryItemId: invNpk,
      doseRuleId: null,
      title: `Pemupukan susulan Blok Sawit A1 (${DEMO_TAG})`,
      workType: 'FERTILIZATION',
      scheduledAt: daysFromNow(3),
      plannedQuantity: 25,
      plannedUnit: 'kg',
      recommendationReason: `${DEMO_TAG}: draft usulan AI Agent — menunggu peninjauan dan persetujuan pengelola.`,
      weatherContext: encodeJson({ note: `${DEMO_TAG} — belum terikat data cuaca live` }),
      limitations: `${DEMO_TAG}: dosis contoh, wajib verifikasi manual sebelum disetujui.`,
      generatedByAi: true,
      status: 'DRAFT',
      isSimulation: false,
      createdAt: daysAgo(2),
    },
    'workSchedules',
  );

  const schedPending = await put(
    COLLECTIONS.workSchedules,
    'sched-pending',
    {
      blockId: blockIds['block-coffee'],
      inventoryItemId: null,
      doseRuleId: null,
      title: `Inspeksi hama daun Blok Kopi C1 (${DEMO_TAG})`,
      workType: 'INSPECTION',
      scheduledAt: daysFromNow(2),
      plannedQuantity: null,
      plannedUnit: null,
      recommendationReason: `${DEMO_TAG}: AI menyarankan inspeksi visual bercak daun sebelum menentukan tindakan.`,
      weatherContext: null,
      limitations: `${DEMO_TAG}: menunggu keputusan Setujui / Tolak oleh pengguna (HITL).`,
      generatedByAi: true,
      status: 'PENDING_APPROVAL',
      isSimulation: false,
      createdAt: daysAgo(3),
    },
    'workSchedules',
  );

  const schedApproved = await put(
    COLLECTIONS.workSchedules,
    'sched-approved',
    {
      blockId: blockIds['block-citrus'],
      inventoryItemId: invUrea,
      doseRuleId: null,
      title: `Pemupukan Blok Jeruk H1 (${DEMO_TAG})`,
      workType: 'FERTILIZATION',
      scheduledAt: daysFromNow(1),
      plannedQuantity: 10,
      plannedUnit: 'kg',
      recommendationReason: `${DEMO_TAG}: sudah disetujui pengelola; siap dicatat realisasi untuk menguji pengurangan stok.`,
      weatherContext: null,
      limitations: null,
      generatedByAi: true,
      status: 'APPROVED',
      isSimulation: false,
      createdAt: daysAgo(4),
    },
    'workSchedules',
  );

  const schedCompleted = await put(
    COLLECTIONS.workSchedules,
    'sched-completed',
    {
      blockId: blockIds['block-tea'],
      inventoryItemId: invNpk,
      doseRuleId: null,
      title: `Pemupukan rutin Blok Teh E1 (${DEMO_TAG})`,
      workType: 'FERTILIZATION',
      scheduledAt: daysAgo(7),
      plannedQuantity: 10,
      plannedUnit: 'kg',
      recommendationReason: `${DEMO_TAG}: contoh pekerjaan selesai dengan realisasi dan mutasi stok keluar.`,
      weatherContext: null,
      limitations: null,
      generatedByAi: true,
      status: 'COMPLETED',
      isSimulation: false,
      createdAt: daysAgo(10),
    },
    'workSchedules',
  );

  const schedRejected = await put(
    COLLECTIONS.workSchedules,
    'sched-rejected',
    {
      blockId: blockIds['block-cocoa'],
      inventoryItemId: invFungicide,
      doseRuleId: null,
      title: `Penyemprotan sore Blok Kakao D1 (${DEMO_TAG})`,
      workType: 'SPRAYING',
      scheduledAt: daysAgo(5),
      plannedQuantity: 2,
      plannedUnit: 'liter',
      recommendationReason: `${DEMO_TAG}: contoh usulan AI yang ditolak oleh pengguna (Human-in-the-Loop).`,
      weatherContext: null,
      limitations: null,
      generatedByAi: true,
      status: 'REJECTED',
      isSimulation: false,
      createdAt: daysAgo(8),
    },
    'workSchedules',
  );

  // --- Approvals Demo ---
  await put(
    COLLECTIONS.approvals,
    'appr-approved',
    {
      workScheduleId: schedApproved,
      decision: 'APPROVED',
      decisionNotes: `${DEMO_TAG}: disetujui oleh pengelola demo.`,
      snapshotPlan: encodeJson({ title: 'Pemupukan Blok Jeruk H1', status: 'APPROVED', demo: true }),
      decidedAt: daysAgo(3),
      createdAt: daysAgo(3),
    },
    'approvals',
  );
  await put(
    COLLECTIONS.approvals,
    'appr-completed',
    {
      workScheduleId: schedCompleted,
      decision: 'APPROVED',
      decisionNotes: `${DEMO_TAG}: disetujui sebelum realisasi Blok Teh E1.`,
      snapshotPlan: encodeJson({ title: 'Pemupukan rutin Blok Teh E1', status: 'APPROVED', demo: true }),
      decidedAt: daysAgo(8),
      createdAt: daysAgo(8),
    },
    'approvals',
  );
  await put(
    COLLECTIONS.approvals,
    'appr-rejected',
    {
      workScheduleId: schedRejected,
      decision: 'REJECTED',
      decisionNotes: `${DEMO_TAG}: ditolak karena jadwal penyemprotan sore terlalu dekat hujan.`,
      snapshotPlan: encodeJson({ title: 'Penyemprotan sore Blok Kakao D1', status: 'REJECTED', demo: true }),
      decidedAt: daysAgo(6),
      createdAt: daysAgo(6),
    },
    'approvals',
  );

  // --- 1 Realisasi Demo + Mutasi Stok OUT_REALIZATION (muncul di Laporan Historis & PDF) ---
  const idempotencyKey = `demo-real-${ownerId}-tea-e1`;
  const realCompleted = await put(
    COLLECTIONS.workRealizations,
    'real-completed-tea',
    {
      workScheduleId: schedCompleted,
      idempotencyKey,
      actualDate: daysAgo(6),
      actualQuantityUsed: 10,
      quantityUnit: 'kg',
      observations: `${DEMO_TAG}: daun teh tampak segar, aplikasi pupuk merata di barisan tanaman.`,
      notes: `${DEMO_TAG}: dicatat sebagai contoh laporan historis & PDF.`,
      photoStoragePath: null,
      createdAt: daysAgo(6),
    },
    'realizations',
    { idempotentUniqueKey: uniqueKeys.realizationIdempotency(idempotencyKey) },
  );
  await db
    .collection(COLLECTIONS.uniqueKeys)
    .doc(uniqueKeys.realizationSchedule(schedCompleted))
    .set({ refId: realCompleted });

  const movOutId = await put(
    COLLECTIONS.stockMovements,
    'mov-out-tea',
    {
      itemId: invNpk,
      realizationId: realCompleted,
      movementType: 'OUT_REALIZATION',
      quantityChange: -10,
      balanceAfter: 140,
      referenceNote: `${DEMO_TAG}: Realisasi Pemupukan rutin Blok Teh E1`,
      createdAt: daysAgo(6),
    },
    'stockMovements',
    { idempotentUniqueKey: uniqueKeys.movementRealization(realCompleted) },
  );
  void movOutId;

  // --- 3 Sesi Rekomendasi AI Demo (isSimulation: true, cuaca TIDAK dikarang sebagai BMKG/Open-Meteo live) ---
  const recWaiting = await put(
    COLLECTIONS.recommendationSessions,
    'rec-waiting',
    {
      orchardId: orchardMalang,
      blockId: blockIds['block-citrus'],
      requestId: `demo-rec-waiting-${ownerId}`,
      status: 'WAITING_FEEDBACK',
      context: {
        weather: encodeJson({ source: 'simulasi-demo', note: 'Bukan data live BMKG/Open-Meteo' }),
        weatherSource: 'simulasi-demo',
        weatherFetchedAt: daysAgo(1).toISOString(),
        symptoms: ['ujung daun muda sedikit menguning (contoh demo)'],
        referenceIds: ['citrus-greasy-spot-eppo'],
        careRuleIds: [careRuleIds[0]],
        diseasePrediction: null,
      },
      initialRecommendation: {
        summary: `${DEMO_TAG}: Periksa kelembapan tanah dan drainase pada Blok Jeruk H1 sebelum pemupukan.`,
        irrigation: 'Tunda penyiraman bila tanah masih lembap.',
        fertilization: 'Tinjau kembali kebutuhan NPK berdasarkan kondisi daun aktual.',
        disease: 'Pantau permukaan bawah daun untuk memastikan tidak ada bercak aktif.',
      },
      initialAt: daysAgo(1),
      feedback: null,
      feedbackAt: null,
      finalRecommendation: null,
      finalizedAt: null,
      lastReassessFailedAt: null,
      isSimulation: true,
      createdAt: daysAgo(1),
    },
    'recommendations',
  );

  await put(
    COLLECTIONS.recommendationSessions,
    'rec-feedback',
    {
      orchardId: orchardBandung,
      blockId: blockIds['block-coffee'],
      requestId: `demo-rec-feedback-${ownerId}`,
      status: 'FEEDBACK_RECEIVED',
      context: {
        weather: encodeJson({ source: 'simulasi-demo', note: 'Bukan data live BMKG/Open-Meteo' }),
        weatherSource: 'simulasi-demo',
        weatherFetchedAt: daysAgo(3).toISOString(),
        symptoms: ['bercak kuning halus pada daun kopi (contoh demo)'],
        referenceIds: [],
        careRuleIds: [],
        diseasePrediction: null,
      },
      initialRecommendation: {
        summary: `${DEMO_TAG}: Lakukan inspeksi lapangan terhadap sebaran bercak pada Blok Kopi Arabika C1.`,
        irrigation: 'Pastikan aliran drainase sekitar perakaran tidak tergenang.',
        fertilization: null,
        disease: 'Dokumentasikan beberapa daun bergejala sebelum memilih pengendalian.',
      },
      initialAt: daysAgo(3),
      feedback: {
        feedbackId: `demo-fb-coffee-${ownerId}`,
        type: 'CORRECTION',
        note: `${DEMO_TAG}: Kondisi di kebun hanya mendung kering, tidak terjadi hujan.`,
      },
      feedbackAt: daysAgo(2),
      finalRecommendation: null,
      finalizedAt: null,
      lastReassessFailedAt: null,
      isSimulation: true,
      createdAt: daysAgo(3),
    },
    'recommendations',
  );

  const recCompleted = await put(
    COLLECTIONS.recommendationSessions,
    'rec-completed',
    {
      orchardId: orchardBogor,
      blockId: blockIds['block-oil-palm'],
      requestId: `demo-rec-completed-${ownerId}`,
      status: 'COMPLETED',
      context: {
        weather: encodeJson({ source: 'simulasi-demo', note: 'Bukan data live BMKG/Open-Meteo' }),
        weatherSource: 'simulasi-demo',
        weatherFetchedAt: daysAgo(9).toISOString(),
        symptoms: ['rencana pemupukan triwulan (contoh demo)'],
        referenceIds: [],
        careRuleIds: [careRuleIds[2]],
        diseasePrediction: null,
      },
      initialRecommendation: {
        summary: `${DEMO_TAG}: Siapkan jadwal pemupukan terbagi untuk Blok Sawit A1 setelah konfirmasi stok.`,
        irrigation: null,
        fertilization: 'Gunakan stok NPK tersedia setelah verifikasi kebutuhan di lapangan.',
        disease: null,
      },
      initialAt: daysAgo(9),
      feedback: {
        feedbackId: `demo-fb-palm-${ownerId}`,
        type: 'CONFIRM',
        note: `${DEMO_TAG}: Sesuai kondisi lapangan, lanjutkan sebagai draft jadwal.`,
      },
      feedbackAt: daysAgo(8),
      finalRecommendation: {
        summary: `${DEMO_TAG}: Rekomendasi akhir — buat draft pemupukan Blok Sawit A1 dan minta persetujuan pengelola.`,
        irrigation: null,
        fertilization: 'Cek ketersediaan stok NPK sebelum eksekusi.',
        disease: null,
      },
      finalizedAt: daysAgo(8),
      lastReassessFailedAt: null,
      isSimulation: true,
      createdAt: daysAgo(9),
    },
    'recommendations',
  );

  // --- 1 Percakapan AI Demo (terpisah dari Riwayat Rekomendasi) ---
  const convId = await put(
    COLLECTIONS.aiConversations,
    'conv-welcome',
    {
      title: `Pengenalan Mode Demo (${DEMO_TAG})`,
      createdAt: daysAgo(2),
      updatedAt: daysAgo(2),
    },
    'conversations',
  );
  await put(COLLECTIONS.aiMessages, 'msg-demo-1', {
    conversationId: convId,
    role: 'USER',
    content: 'Apa saja kebun yang tersedia pada mode demo ini?',
    metadata: encodeJson({ isDemo: true }),
    createdAt: daysAgo(2),
  });
  await put(COLLECTIONS.aiMessages, 'msg-demo-2', {
    conversationId: convId,
    role: 'ASSISTANT',
    content:
      `(${DEMO_TAG}) Akun demo ini menyediakan 3 kebun percontohan dengan 8 blok yang mewakili Kelapa Sawit, Karet, Kopi, Kakao, Teh, Kelapa, Tebu, dan Jeruk. Riwayat percakapan ini terpisah dari halaman Rekomendasi AI tersimpan (/recommendations).`,
    metadata: encodeJson({ isDemo: true }),
    createdAt: daysAgo(2, 0.01),
  });

  // --- Audit Logs Demo ---
  const logs = [
    { key: 'audit-seed', actor: 'SYSTEM', action: 'DEMO_DATA_SEEDED', entityType: 'DemoWorkspace', entityId: ownerId, days: 40 },
    { key: 'audit-draft', actor: 'AI_AGENT', action: 'CREATE_DRAFT_WORK_PLAN', entityType: 'WorkSchedule', entityId: schedDraft, days: 2 },
    { key: 'audit-pending', actor: 'USER', action: 'RECORD_APPROVAL', entityType: 'WorkSchedule', entityId: schedPending, days: 3 },
    { key: 'audit-approve', actor: 'USER', action: 'RECORD_APPROVAL', entityType: 'WorkSchedule', entityId: schedApproved, days: 3 },
    { key: 'audit-realize', actor: 'USER', action: 'CONFIRM_REALIZATION', entityType: 'WorkSchedule', entityId: schedCompleted, days: 6 },
    { key: 'audit-reject', actor: 'USER', action: 'RECORD_APPROVAL', entityType: 'WorkSchedule', entityId: schedRejected, days: 6 },
    { key: 'audit-rec-wait', actor: 'AI_AGENT', action: 'CREATE_RECOMMENDATION', entityType: 'RecommendationSession', entityId: recWaiting, days: 1 },
    { key: 'audit-rec-done', actor: 'AI_AGENT', action: 'FINALIZE_RECOMMENDATION', entityType: 'RecommendationSession', entityId: recCompleted, days: 8 },
  ];
  for (const l of logs) {
    await put(
      COLLECTIONS.auditLogs,
      l.key,
      {
        actorType: l.actor,
        action: l.action,
        entityType: l.entityType,
        entityId: l.entityId,
        details: encodeJson({ isDemo: true, note: `${DEMO_TAG}` }),
        createdAt: daysAgo(l.days),
      },
      'auditLogs',
    );
  }

  return { ...counts, created };
}

const OWNER_SCOPED_DEMO_COLLECTIONS = [
  COLLECTIONS.orchards,
  COLLECTIONS.blocks,
  COLLECTIONS.inventory,
  COLLECTIONS.stockMovements,
  COLLECTIONS.doseRules,
  COLLECTIONS.detections,
  COLLECTIONS.workSchedules,
  COLLECTIONS.approvals,
  COLLECTIONS.workRealizations,
  COLLECTIONS.reports,
  COLLECTIONS.aiConversations,
  COLLECTIONS.auditLogs,
  COLLECTIONS.careRules,
  COLLECTIONS.recommendationSessions,
] as const;

/**
 * Menghapus HANYA dokumen milik `ownerId` akun demo yang sudah terverifikasi,
 * lalu mengisi ulang data demo. Tidak pernah menyentuh data pengguna lain.
 */
export async function resetCompetitionDemoData(
  db: Firestore,
  ownerId: string,
): Promise<{ deletedDocuments: number; summary: DemoSeedSummary }> {
  let deletedDocuments = 0;

  const deleteRefsInBatches = async (refs: DocumentReference[]) => {
    for (let i = 0; i < refs.length; i += 400) {
      const slice = refs.slice(i, i + 400);
      const batch = db.batch();
      for (const ref of slice) batch.delete(ref);
      await batch.commit();
      deletedDocuments += slice.length;
    }
  };

  // Kumpulkan unique keys milik realisasi demo dan ai_messages milik percakapan demo
  const [realizationSnap, conversationSnap] = await Promise.all([
    db.collection(COLLECTIONS.workRealizations).where('ownerId', '==', ownerId).get(),
    db.collection(COLLECTIONS.aiConversations).where('ownerId', '==', ownerId).get(),
  ]);

  const extraRefs: DocumentReference[] = [];
  for (const doc of realizationSnap.docs) {
    const data = doc.data();
    const idempotencyKey =
      typeof data.idempotencyKey === 'string' ? data.idempotencyKey : null;
    const scheduleId = typeof data.workScheduleId === 'string' ? data.workScheduleId : null;
    if (idempotencyKey) {
      extraRefs.push(
        db.collection(COLLECTIONS.uniqueKeys).doc(uniqueKeys.realizationIdempotency(idempotencyKey)),
      );
    }
    if (scheduleId) {
      extraRefs.push(
        db.collection(COLLECTIONS.uniqueKeys).doc(uniqueKeys.realizationSchedule(scheduleId)),
      );
    }
    extraRefs.push(db.collection(COLLECTIONS.uniqueKeys).doc(uniqueKeys.movementRealization(doc.id)));
  }

  for (const convDoc of conversationSnap.docs) {
    const msgSnap = await db
      .collection(COLLECTIONS.aiMessages)
      .where('conversationId', '==', convDoc.id)
      .get();
    for (const msg of msgSnap.docs) extraRefs.push(msg.ref);
  }

  if (extraRefs.length > 0) {
    await deleteRefsInBatches(extraRefs);
  }

  for (const colName of OWNER_SCOPED_DEMO_COLLECTIONS) {
    const snap = await db.collection(colName).where('ownerId', '==', ownerId).get();
    if (!snap.empty) {
      await deleteRefsInBatches(snap.docs.map((doc) => doc.ref));
    }
  }

  const summary = await seedCompetitionDemoData(db, ownerId);
  return { deletedDocuments, summary };
}

/**
 * Data contoh kebun jeruk untuk demo. ID diturunkan dari pemilik + kunci, sehingga aman dijalankan
 * ulang: dokumen yang sudah ada tidak diubah.
 */
import { createHash } from "crypto";
import type { Firestore } from "firebase-admin/firestore";
import { COLLECTIONS } from "../src/database/firestore/collections";

const FLORIDA_NOTE =
  "Prinsip umum dari panduan Florida (tanah berpasir); bukan anjuran lapangan.";
const IRRIGATION = {
  sourceName:
    "UF/IFAS CG093, Florida Citrus Production Guide: Irrigation Management",
  sourceUrl: "https://ask.ifas.ufl.edu/publication/CG093",
};
const NUTRITION = {
  sourceName:
    "UF/IFAS CG091, Florida Citrus Production Guide: Nutrition Management",
  sourceUrl: "https://ask.ifas.ufl.edu/publication/CG091",
};

export function demoId(ownerId: string, key: string): string {
  const h = createHash("sha256").update(`${ownerId}\n${key}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

function idempotentWriter(db: Firestore, ownerId: string) {
  const timestamp = new Date();
  let created = 0;
  const put = async (
    collection: string,
    key: string,
    data: Record<string, unknown>,
  ) => {
    const id = demoId(ownerId, key);
    const ref = db.collection(collection).doc(id);
    const isNew = await db.runTransaction(async (tx) => {
      if ((await tx.get(ref)).exists) return false;
      tx.create(ref, {
        ...data,
        id,
        ownerId,
        createdAt: timestamp,
        updatedAt: timestamp,
      });
      return true;
    });
    if (isNew) created += 1;
    return id;
  };
  return { put, createdCount: () => created };
}

export async function seedCareRules(db: Firestore, ownerId: string) {
  const { put, createdCount } = idempotentWriter(db, ownerId);
  const rule = (key: string, data: Record<string, unknown>) =>
    put(COLLECTIONS.careRules, key, {
      cropType: "CITRUS",
      weatherCondition: null,
      growthPhase: null,
      isSimulation: true,
      ...data,
    });
  await rule("irrigation-rain", {
    ...IRRIGATION,
    type: "IRRIGATION",
    weatherCondition: "RAIN_EXPECTED",
    recommendation: `Tunda penyiraman rutin, lalu cek kelembapan tanah di zona akar setelah hujan. ${FLORIDA_NOTE}`,
  });
  await rule("irrigation-no-rain", {
    ...IRRIGATION,
    type: "IRRIGATION",
    weatherCondition: "NO_RAIN",
    recommendation: `Cek kelembapan tanah di zona akar; siram bila sudah kering dan jangan berlebihan. ${FLORIDA_NOTE}`,
  });
  await rule("fertilization-vegetative", {
    ...NUTRITION,
    type: "FERTILIZATION",
    growthPhase: "VEGETATIVE",
    recommendation: `Bagi pemupukan menjadi beberapa aplikasi; tentukan jenis dan dosis dari analisis daun/tanah. ${FLORIDA_NOTE}`,
  });
  await rule("fertilization-generative", {
    ...NUTRITION,
    type: "FERTILIZATION",
    growthPhase: "GENERATIVE",
    recommendation: `Jaga hara cukup dari menjelang berbunga sampai buah muda dengan aplikasi terbagi; hindari memupuk menjelang hujan lebat. Dosis dari analisis daun/tanah. ${FLORIDA_NOTE}`,
  });

  return { created: createdCount() };
}

export async function seedDemoData(db: Firestore, ownerId: string) {
  const { put, createdCount } = idempotentWriter(db, ownerId);

  const orchardId = await put(COLLECTIONS.orchards, "orchard", {
    name: "Kebun Jeruk Percontohan Pekalongan (Data Contoh)",
    location: "Pekalongan, Jawa Tengah, Indonesia",
    // Titik contoh di sekitar Kota Pekalongan, bukan lokasi kebun sungguhan.
    latitude: -6.8886,
    longitude: 109.6753,
    totalAreaHa: 1,
    primaryCrop: "CITRUS",
    conditionNotes: "DATA CONTOH untuk demo. Koordinat adalah titik contoh.",
    // Tetap false: kebun/blok bertanda simulasi disembunyikan dari daftar aplikasi.
    isSimulation: false,
  });
  const blockId = await put(COLLECTIONS.blocks, "block", {
    orchardId,
    name: "BLOK-JERUK-01",
    areaHa: 0.5,
    cropType: "CITRUS",
    plantCount: 100,
    plantAgeMonths: 36,
    plantedAt: null,
    latitude: null,
    longitude: null,
    conditionNotes: "DATA CONTOH untuk demo.",
    isSimulation: false,
  });
  await put(COLLECTIONS.inventory, "npk", {
    productName: "Pupuk NPK 15-15-15",
    category: "FERTILIZER",
    activeIngredient: null,
    currentStock: 100,
    unit: "kg",
    minimumStock: 10,
    notes: "DATA CONTOH untuk demo.",
    isSimulation: false,
  });

  const rules = await seedCareRules(db, ownerId);

  return { orchardId, blockId, created: createdCount() + rules.created };
}

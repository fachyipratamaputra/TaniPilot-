/**
 * DATA SIMULASI — Terpisah dari data operasional pengguna.
 * Hanya digunakan sebagai pratinjau demo perkebunan jeruk dan TIDAK boleh diklaim sebagai data aktual.
 */
export const CITRUS_SIMULATION_PREVIEW = {
  label: 'DATA SIMULASI',
  disclaimer:
    'Data berikut adalah contoh simulasi perkebunan jeruk untuk demonstrasi awal. Bukan data operasional aktual dan bukan rekomendasi dosis pertanian resmi.',
  orchard: {
    name: 'Kebun Jeruk Simulasi Batu',
    location: 'Batu, Jawa Timur (Simulasi)',
    primaryCrop: 'CITRUS',
    totalAreaHa: 3.5,
    isSimulation: true,
  },
  blocks: [
    {
      name: 'Blok A — Jeruk Keprok',
      areaHa: 1.5,
      plantCount: 450,
      plantAgeMonths: 36,
      conditionNotes: 'DATA SIMULASI: Pertumbuhan tunas aktif, perlu pemantauan kutu daun.',
      isSimulation: true,
    },
    {
      name: 'Blok B — Jeruk Siam',
      areaHa: 2.0,
      plantCount: 600,
      plantAgeMonths: 42,
      conditionNotes: 'DATA SIMULASI: Fase pembungaan awal.',
      isSimulation: true,
    },
  ],
  inventoryItems: [
    {
      productName: 'Pupuk NPK 16-16-16 (Simulasi)',
      category: 'FERTILIZER',
      currentStock: 120,
      minimumStock: 50,
      unit: 'kg',
      isSimulation: true,
    },
    {
      productName: 'Insektisida Abamektin (Simulasi)',
      category: 'PESTICIDE',
      currentStock: 2,
      minimumStock: 5,
      unit: 'liter',
      isSimulation: true,
    },
  ],
  doseRuleSample: {
    targetCrop: 'CITRUS',
    targetPestOrDisease: 'Kutu daun / Thrips (Simulasi)',
    productName: 'Insektisida Abamektin (Simulasi)',
    doseAmount: 0.5,
    doseUnit: 'ml/liter',
    verificationStatus: 'SIMULATION_ONLY',
    label: 'DATA SIMULASI — Bukan anjuran pertanian resmi',
    isSimulation: true,
  },
  pendingApprovalDraft: {
    title: 'Penyemprotan Blok A (Draft AI Simulasi)',
    workType: 'SPRAYING',
    status: 'PENDING_APPROVAL',
    recommendationReason:
      'DATA SIMULASI: Contoh draft rencana kerja yang menunggu persetujuan pengelola sebelum dijadwalkan.',
    isSimulation: true,
  },
};

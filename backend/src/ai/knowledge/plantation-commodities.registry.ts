export type PlantationCommodityCode =
  | 'CITRUS'
  | 'OIL_PALM'
  | 'RUBBER'
  | 'COFFEE'
  | 'COCOA'
  | 'TEA'
  | 'COCONUT'
  | 'SUGARCANE'
  | 'MANGO'
  | 'BANANA'
  | 'GUAVA'
  /** Legacy stored value, normalized to GUAVA. */
  | 'CRYSTAL_GUAVA'
  | 'OTHER';

export type CommodityKnowledgeStatus =
  | 'CURATED_REFERENCES_AVAILABLE'
  | 'GENERAL_GUIDANCE_ONLY'
  | 'PLANNED_EXPANSION';

export type CommodityImageSearchStatus =
  | 'CURATED_AND_LIVE_SEARCH'
  | 'LIVE_SEARCH_ONLY';

export type CommodityVisionStatus = 'UNVALIDATED_GENERAL_MODEL' | 'NOT_SUPPORTED';

export interface PlantationCommodityDefinition {
  code: PlantationCommodityCode;
  labelId: string;
  labelEn: string;
  scientificGroup?: string;
  /** Status jujur ketersediaan referensi pengetahuan terkurasi saat ini. */
  knowledgeStatus: CommodityKnowledgeStatus;
  /** Status dukungan pencarian gambar referensi. */
  imageReferenceStatus: CommodityImageSearchStatus;
  /** Gemini Vision belum memiliki dataset/validasi kelas khusus untuk komoditas ini. */
  visionStatus: CommodityVisionStatus;
  /** Apakah komoditas termasuk model CropType yang digunakan API/penyimpanan. */
  inLegacyCropEnum: boolean;
  matchPattern: RegExp;
}

/**
 * Registri komoditas perkebunan multi-komoditas TaniPilot.
 *
 * PENTING (Kejujuran Cakupan):
 * Daftar ini mendefinisikan cakupan pengembangan domain perkebunan multi-komoditas,
 * BUKAN klaim bahwa seluruh komoditas memiliki cakupan referensi atau Vision yang setara.
 * CITRUS memiliki referensi hama/penyakit lebih luas; MANGO, BANANA, dan GUAVA
 * hanya memiliki panduan budidaya umum, bukan model Vision tervalidasi.
 */
export const PLANTATION_COMMODITIES: readonly PlantationCommodityDefinition[] = [
  {
    code: 'OIL_PALM',
    labelId: 'Kelapa Sawit',
    labelEn: 'Oil Palm',
    scientificGroup: 'Elaeis guineensis',
    knowledgeStatus: 'PLANNED_EXPANSION',
    imageReferenceStatus: 'LIVE_SEARCH_ONLY',
    visionStatus: 'NOT_SUPPORTED',
    inLegacyCropEnum: false,
    matchPattern: /\b(?:kelapa\s+sawit|sawit|oil\s*palm|elaeis|tandan\s+buah\s+segar|tbs)\b/i,
  },
  {
    code: 'RUBBER',
    labelId: 'Karet',
    labelEn: 'Rubber',
    scientificGroup: 'Hevea brasiliensis',
    knowledgeStatus: 'PLANNED_EXPANSION',
    imageReferenceStatus: 'CURATED_AND_LIVE_SEARCH',
    visionStatus: 'NOT_SUPPORTED',
    inLegacyCropEnum: false,
    matchPattern: /\b(?:karet|hevea|rubber\s+tree|sadapan\s+karet|lateks)\b/i,
  },
  {
    code: 'COFFEE',
    labelId: 'Kopi',
    labelEn: 'Coffee',
    scientificGroup: 'Coffea spp.',
    knowledgeStatus: 'PLANNED_EXPANSION',
    imageReferenceStatus: 'LIVE_SEARCH_ONLY',
    visionStatus: 'NOT_SUPPORTED',
    inLegacyCropEnum: false,
    matchPattern: /\b(?:kopi|coffee|arabika|robusta|coffea)\b/i,
  },
  {
    code: 'COCOA',
    labelId: 'Kakao',
    labelEn: 'Cocoa',
    scientificGroup: 'Theobroma cacao',
    knowledgeStatus: 'PLANNED_EXPANSION',
    imageReferenceStatus: 'CURATED_AND_LIVE_SEARCH',
    visionStatus: 'NOT_SUPPORTED',
    inLegacyCropEnum: false,
    matchPattern: /\b(?:kakao|cokelat|coklat|cocoa|cacao|theobroma)\b/i,
  },
  {
    code: 'TEA',
    labelId: 'Teh',
    labelEn: 'Tea',
    scientificGroup: 'Camellia sinensis',
    knowledgeStatus: 'PLANNED_EXPANSION',
    imageReferenceStatus: 'LIVE_SEARCH_ONLY',
    visionStatus: 'NOT_SUPPORTED',
    inLegacyCropEnum: false,
    matchPattern: /\b(?:kebun\s+teh|tanaman\s+teh|daun\s+teh|pucuk\s+teh|\bteh\b|camellia\s+sinensis)\b/i,
  },
  {
    code: 'COCONUT',
    labelId: 'Kelapa',
    labelEn: 'Coconut',
    scientificGroup: 'Cocos nucifera',
    knowledgeStatus: 'PLANNED_EXPANSION',
    imageReferenceStatus: 'LIVE_SEARCH_ONLY',
    visionStatus: 'NOT_SUPPORTED',
    inLegacyCropEnum: false,
    matchPattern: /\b(?:kelapa(?!\s+sawit)|coconut|cocos\s+nucifera|kopra)\b/i,
  },
  {
    code: 'SUGARCANE',
    labelId: 'Tebu',
    labelEn: 'Sugarcane',
    scientificGroup: 'Saccharum officinarum',
    knowledgeStatus: 'PLANNED_EXPANSION',
    imageReferenceStatus: 'LIVE_SEARCH_ONLY',
    visionStatus: 'NOT_SUPPORTED',
    inLegacyCropEnum: false,
    matchPattern: /\b(?:tebu|sugarcane|saccharum)\b/i,
  },
  {
    code: 'CITRUS',
    labelId: 'Jeruk',
    labelEn: 'Citrus',
    scientificGroup: 'Citrus spp.',
    knowledgeStatus: 'CURATED_REFERENCES_AVAILABLE',
    imageReferenceStatus: 'CURATED_AND_LIVE_SEARCH',
    visionStatus: 'UNVALIDATED_GENERAL_MODEL',
    inLegacyCropEnum: true,
    matchPattern: /\b(?:jeruk|citrus|mandarin|keprok|siam|lemon|nipis|pamelo|orange)\b/i,
  },
  {
    code: 'MANGO',
    labelId: 'Mangga',
    labelEn: 'Mango',
    scientificGroup: 'Mangifera indica',
    knowledgeStatus: 'GENERAL_GUIDANCE_ONLY',
    imageReferenceStatus: 'LIVE_SEARCH_ONLY',
    visionStatus: 'UNVALIDATED_GENERAL_MODEL',
    inLegacyCropEnum: true,
    matchPattern: /\b(?:mangga|mango|mangifera)\b/i,
  },
  {
    code: 'BANANA',
    labelId: 'Pisang',
    labelEn: 'Banana',
    scientificGroup: 'Musa spp.',
    knowledgeStatus: 'GENERAL_GUIDANCE_ONLY',
    imageReferenceStatus: 'LIVE_SEARCH_ONLY',
    visionStatus: 'UNVALIDATED_GENERAL_MODEL',
    inLegacyCropEnum: true,
    matchPattern: /\b(?:pisang|banana|musa(?:\s+spp?\.?)?)\b/i,
  },
  {
    code: 'GUAVA',
    labelId: 'Jambu',
    labelEn: 'Guava',
    scientificGroup: 'Psidium guajava',
    knowledgeStatus: 'GENERAL_GUIDANCE_ONLY',
    imageReferenceStatus: 'LIVE_SEARCH_ONLY',
    visionStatus: 'UNVALIDATED_GENERAL_MODEL',
    inLegacyCropEnum: true,
    matchPattern: /\b(?:jambu(?!\s+air)(?:\s+(?:kristal|biji))?|guava|psidium)\b/i,
  },
];

export const PLANTATION_COMMODITY_CODES: readonly PlantationCommodityCode[] = [
  ...PLANTATION_COMMODITIES.map((c) => c.code),
  'CRYSTAL_GUAVA',
  'OTHER',
];

export function getCommodityDefinition(
  code?: string | null,
): PlantationCommodityDefinition | null {
  if (!code) return null;
  const upper = code.trim().toUpperCase();
  if (upper === 'CRYSTAL_GUAVA') {
    return PLANTATION_COMMODITIES.find((c) => c.code === 'GUAVA') ?? null;
  }
  return PLANTATION_COMMODITIES.find((c) => c.code === upper) ?? null;
}

/**
 * Mendeteksi komoditas perkebunan dari teks pertanyaan pengguna atau kode eksplisit.
 * Catatan: urutan OIL_PALM sebelum COCONUT memastikan "kelapa sawit" tidak salah
 * terdeteksi sebagai "kelapa".
 */
export function detectPlantationCommodity(
  text?: string | null,
  explicitCropType?: string | null,
): PlantationCommodityDefinition | null {
  if (explicitCropType) {
    const byCode = getCommodityDefinition(explicitCropType);
    if (byCode) return byCode;
  }
  if (!text) return null;
  for (const commodity of PLANTATION_COMMODITIES) {
    if (commodity.matchPattern.test(text)) {
      return commodity;
    }
  }
  return null;
}

export function getCommodityCatalogSummary() {
  return PLANTATION_COMMODITIES.map((c) => ({
    code: c.code,
    labelId: c.labelId,
    labelEn: c.labelEn,
    scientificGroup: c.scientificGroup,
    knowledgeStatus: c.knowledgeStatus,
    imageReferenceStatus: c.imageReferenceStatus,
    visionStatus: c.visionStatus,
    inLegacyCropEnum: c.inLegacyCropEnum,
  }));
}

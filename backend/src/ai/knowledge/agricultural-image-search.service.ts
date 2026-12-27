import { Injectable, Logger } from '@nestjs/common';
import type {
  AgriculturalImageResultItem,
  AgriculturalImageSearchPort,
  ImageReferenceCategory,
  ImageReferenceMediaType,
  ImageReferenceSourceTier,
  SearchAgriculturalImagesInput,
  SearchAgriculturalImagesOutput,
} from '../contracts/external-modules.contracts';
import {
  CURATED_AGRICULTURAL_IMAGES,
  CuratedAgriculturalImage,
} from './agricultural-image.corpus';
import {
  detectPlantationCommodity,
  getCommodityDefinition,
} from './plantation-commodities.registry';

const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const BLOCKED_EXTENSIONS = /\.(?:svg|pdf|html|htm|js|exe|zip|php|aspx|gif|ico)(?:$|[?#])/i;

const BLOCKED_STOCK_OR_UNTRUSTED_DOMAINS = [
  'shutterstock.com',
  'gettyimages.com',
  'istockphoto.com',
  'dreamstime.com',
  'alamy.com',
  '123rf.com',
  'vecteezy.com',
  'freepik.com',
  'depositphotos.com',
  'stock.adobe.com',
  'pinterest.com',
  'pinimg.com',
  'pixabay.com',
  'pexels.com',
  'unsplash.com',
];

const INSTITUTIONAL_EXACT_OR_SUFFIX_DOMAINS = [
  'fao.org',
  'cabi.org',
  'ucanr.edu',
  'ifas.ufl.edu',
  'journals.flvc.org',
  'usda.gov',
  'bugwood.org',
  'ipmimages.org',
  'invasive.org',
  'pertanian.go.id',
  'brmp.pertanian.go.id',
  'balitjestro.litbang.pertanian.go.id',
  'brin.go.id',
  'apsnet.org',
  'eppo.int',
  'ncbi.nlm.nih.gov',
  'nih.gov',
];

const SCIENTIFIC_OPEN_DOMAINS = [
  'upload.wikimedia.org',
  'thumb.wikimedia.org',
  'commons.wikimedia.org',
];

const CITIZEN_SCIENCE_DOMAINS = [
  'static.inaturalist.org',
  'inaturalist-open-data.s3.amazonaws.com',
  'inaturalist.org',
  'www.inaturalist.org',
];

const ARCHIVAL_NOISE_PATTERNS = [
  /internet archive book images/i,
  /\bbulletin of the u\.s\./i,
  /\b18\d\d\b|\b19[0-4]\d\b/,
  /\(IA [A-Z0-9]+\)/i,
  /\blic(?:k|king)\s+human\s+skin\b/i,
];

interface ScientificTermRule {
  pattern: RegExp;
  english: string;
  kind: 'PEST_OR_DISEASE' | 'CROP';
  taxon?: string;
  hostCrops?: readonly string[];
  matchTokens: readonly string[];
  /** Nama spesies ilmiah eksak (binomial) untuk mencegah false positive spesies lain dalam genus sama. */
  exactScientificNames?: readonly string[];
  /** Nama umum eksak terverifikasi (opsional) yang setara dengan spesies target. */
  exactCommonNames?: readonly string[];
  /** Pola spesies/takson yang wajib ditolak secara eksplisit (mis. Oryctes nasicornis). */
  excludedNames?: readonly string[];
}

const INDONESIAN_TO_SCIENTIFIC_TERMS: readonly ScientificTermRule[] = [
  // Jeruk / Citrus
  {
    pattern: /kutu\s*loncat|diaphorina/i,
    english: 'Diaphorina citri',
    kind: 'PEST_OR_DISEASE',
    taxon: 'Diaphorina citri',
    hostCrops: ['CITRUS'],
    matchTokens: ['diaphorina', 'psyllid', 'kutu loncat'],
  },
  {
    pattern: /cvpd|hlb|huanglongbing|greening/i,
    english: 'Huanglongbing citrus',
    kind: 'PEST_OR_DISEASE',
    hostCrops: ['CITRUS'],
    matchTokens: ['huanglongbing', 'hlb', 'cvpd', 'greening', 'liberibacter'],
  },
  {
    pattern: /embun\s*jelaga|sooty\s*mold|fumago|capnodium/i,
    english: 'Fumago salicina citrus',
    kind: 'PEST_OR_DISEASE',
    hostCrops: ['CITRUS'],
    matchTokens: ['fumago', 'capnodium', 'sooty', 'jelaga'],
  },
  {
    pattern: /kutu\s*daun|aphid/i,
    english: 'Aphis spiraecola',
    kind: 'PEST_OR_DISEASE',
    taxon: 'Aphis spiraecola',
    // Aphis spiraecola terutama terdokumentasi di korpus jeruk; jangan otomatis dikaitkan ke sawit/kopi/kakao.
    hostCrops: ['CITRUS'],
    matchTokens: ['aphis', 'aphid', 'kutu daun'],
  },
  {
    pattern: /lalat\s*buah|bactrocera|fruit\s*fly/i,
    english: 'Bactrocera dorsalis',
    kind: 'PEST_OR_DISEASE',
    taxon: 'Bactrocera dorsalis',
    hostCrops: ['CITRUS', 'MANGO', 'CRYSTAL_GUAVA'],
    matchTokens: ['bactrocera', 'fruit fly', 'lalat buah'],
  },
  {
    pattern: /kutu\s*sisik|scale\s*insect/i,
    english: 'citrus scale insect',
    kind: 'PEST_OR_DISEASE',
    hostCrops: ['CITRUS'],
    matchTokens: ['scale', 'coccidae', 'diaspididae', 'kutu sisik'],
  },
  {
    pattern: /kutu\s*putih|mealybug/i,
    english: 'Planococcus citri',
    kind: 'PEST_OR_DISEASE',
    taxon: 'Planococcus citri',
    hostCrops: ['CITRUS'],
    matchTokens: ['planococcus', 'mealybug', 'kutu putih'],
  },
  {
    pattern: /tungau|mite/i,
    english: 'Panonychus citri',
    kind: 'PEST_OR_DISEASE',
    taxon: 'Panonychus citri',
    hostCrops: ['CITRUS'],
    matchTokens: ['panonychus', 'mite', 'tungau'],
  },
  {
    pattern: /kanker\s*jeruk|canker/i,
    english: 'citrus canker Xanthomonas',
    kind: 'PEST_OR_DISEASE',
    hostCrops: ['CITRUS'],
    matchTokens: ['canker', 'xanthomonas', 'kanker'],
  },
  {
    pattern: /antraknosa|colletotrichum/i,
    english: 'Colletotrichum citrus',
    kind: 'PEST_OR_DISEASE',
    hostCrops: ['CITRUS', 'MANGO', 'COFFEE', 'COCOA'],
    matchTokens: ['colletotrichum', 'anthracnose', 'antraknosa'],
  },
  {
    pattern: /busuk\s*akar|phytophthora/i,
    english: 'Phytophthora citrus',
    kind: 'PEST_OR_DISEASE',
    hostCrops: ['CITRUS'],
    matchTokens: ['phytophthora', 'root rot', 'busuk akar'],
  },
  {
    pattern: /trip|thrips/i,
    english: 'Scirtothrips citri',
    kind: 'PEST_OR_DISEASE',
    hostCrops: ['CITRUS'],
    matchTokens: ['scirtothrips', 'thrips', 'trip'],
  },
  {
    pattern: /daun\s*jeruk\s*sehat|healthy\s*citrus/i,
    english: 'Citrus leaf green',
    kind: 'CROP',
    hostCrops: ['CITRUS'],
    matchTokens: ['citrus', 'leaf'],
  },
  // Kelapa Sawit / Oil Palm
  {
    pattern: /ganoderma|busuk\s*pangkal\s*batang/i,
    english: 'Ganoderma boninense',
    kind: 'PEST_OR_DISEASE',
    taxon: 'Ganoderma boninense',
    hostCrops: ['OIL_PALM'],
    matchTokens: ['ganoderma', 'boninense', 'basal stem rot', 'busuk pangkal batang'],
  },
  {
    pattern: /ulat\s*api|setothosea/i,
    english: 'Setothosea asigna',
    kind: 'PEST_OR_DISEASE',
    hostCrops: ['OIL_PALM'],
    matchTokens: ['setothosea', 'asigna', 'nettle caterpillar', 'ulat api'],
  },
  {
    pattern: /kelapa\s*sawit|sawit|oil\s*palm/i,
    english: 'Elaeis guineensis oil palm',
    kind: 'CROP',
    hostCrops: ['OIL_PALM'],
    matchTokens: ['elaeis', 'oil palm', 'sawit'],
  },
  // Kopi / Coffee
  {
    pattern: /karat\s*daun\s*kopi|hemileia/i,
    english: 'Hemileia vastatrix coffee',
    kind: 'PEST_OR_DISEASE',
    taxon: 'Hemileia vastatrix',
    hostCrops: ['COFFEE'],
    matchTokens: ['hemileia', 'vastatrix', 'coffee leaf rust', 'karat daun'],
  },
  {
    pattern: /penggerek\s*buah\s*kopi|pbko|hypothenemus/i,
    english: 'Hypothenemus hampei',
    kind: 'PEST_OR_DISEASE',
    taxon: 'Hypothenemus hampei',
    hostCrops: ['COFFEE'],
    matchTokens: ['hypothenemus', 'hampei', 'berry borer', 'penggerek buah kopi'],
  },
  {
    pattern: /\bkopi\b|coffee/i,
    english: 'Coffea leaf',
    kind: 'CROP',
    hostCrops: ['COFFEE'],
    matchTokens: ['coffea', 'coffee', 'kopi'],
  },
  // Kakao / Cocoa
  {
    pattern: /penggerek\s*buah\s*kakao|\bpbk\b|conopomorpha/i,
    english: 'Conopomorpha cramerella',
    kind: 'PEST_OR_DISEASE',
    hostCrops: ['COCOA'],
    matchTokens: ['conopomorpha', 'cramerella', 'cocoa pod borer', 'penggerek buah kakao'],
  },
  {
    pattern: /busuk\s*buah\s*kakao|phytophthora\s*palmivora/i,
    english: 'Phytophthora palmivora cocoa',
    kind: 'PEST_OR_DISEASE',
    hostCrops: ['COCOA'],
    matchTokens: ['palmivora', 'black pod', 'busuk buah kakao'],
  },
  {
    pattern: /kakao|cocoa|cacao/i,
    english: 'Theobroma cacao pod',
    kind: 'CROP',
    hostCrops: ['COCOA'],
    matchTokens: ['theobroma', 'cacao', 'cocoa', 'kakao'],
  },
  // Karet / Rubber
  {
    pattern: /jamur\s*akar\s*putih|rigidoporus/i,
    english: 'Rigidoporus microporus',
    kind: 'PEST_OR_DISEASE',
    hostCrops: ['RUBBER'],
    matchTokens: ['rigidoporus', 'microporus', 'white root disease', 'jamur akar putih'],
  },
  {
    pattern: /gugur\s*daun\s*karet|pestalotiopsis/i,
    english: 'Pestalotiopsis Hevea brasiliensis',
    kind: 'PEST_OR_DISEASE',
    hostCrops: ['RUBBER'],
    matchTokens: ['pestalotiopsis', 'leaf fall', 'gugur daun'],
  },
  {
    pattern: /\bkaret\b|hevea/i,
    english: 'Hevea brasiliensis',
    kind: 'CROP',
    hostCrops: ['RUBBER'],
    matchTokens: ['hevea', 'rubber', 'karet'],
  },
  // Teh / Tea
  {
    pattern: /cacar\s*daun\s*teh|exobasidium/i,
    english: 'Exobasidium vexans',
    kind: 'PEST_OR_DISEASE',
    hostCrops: ['TEA'],
    matchTokens: ['exobasidium', 'vexans', 'blister blight', 'cacar daun'],
  },
  {
    pattern: /\bteh\b|camellia\s*sinensis/i,
    english: 'Camellia sinensis leaf',
    kind: 'CROP',
    hostCrops: ['TEA'],
    matchTokens: ['camellia', 'sinensis', 'tea', 'teh'],
  },
  // Kelapa / Coconut
  {
    pattern: /kumbang\s*tanduk|oryctes\s+rhinoceros|oryctes/i,
    english: '"Oryctes rhinoceros"',
    kind: 'PEST_OR_DISEASE',
    taxon: 'Oryctes rhinoceros',
    hostCrops: ['COCONUT', 'OIL_PALM'],
    matchTokens: ['oryctes rhinoceros', 'coconut rhinoceros beetle', 'asiatic rhinoceros beetle', 'kumbang tanduk kelapa'],
    exactScientificNames: ['oryctes rhinoceros'],
    exactCommonNames: ['coconut rhinoceros beetle', 'asiatic rhinoceros beetle', 'kumbang tanduk kelapa'],
    excludedNames: ['oryctes nasicornis', 'oryctes monoceros', 'oryctes boas', 'european rhinoceros beetle'],
  },
  {
    pattern: /\bkelapa\b(?!\s+sawit)|coconut/i,
    english: 'Cocos nucifera',
    kind: 'CROP',
    hostCrops: ['COCONUT'],
    matchTokens: ['cocos nucifera', 'coconut', 'kelapa'],
  },
  // Tebu / Sugarcane
  {
    pattern: /penggerek\s*batang\s*tebu|chilo\s*sacchariphagus/i,
    english: '"Chilo sacchariphagus"',
    kind: 'PEST_OR_DISEASE',
    taxon: 'Chilo sacchariphagus',
    hostCrops: ['SUGARCANE'],
    matchTokens: ['chilo sacchariphagus', 'sugarcane spotted borer', 'spotted stem borer', 'penggerek batang tebu'],
    exactScientificNames: ['chilo sacchariphagus'],
    exactCommonNames: ['sugarcane spotted borer', 'sugarcane internode borer', 'penggerek batang tebu'],
    excludedNames: ['diatraea saccharalis'],
  },
  {
    pattern: /\btebu\b|sugarcane/i,
    english: 'Saccharum officinarum',
    kind: 'CROP',
    hostCrops: ['SUGARCANE'],
    matchTokens: ['saccharum', 'sugarcane', 'tebu'],
  },
];

const PEST_OR_DISEASE_INTENT_PATTERN =
  /\b(penyakit|hama|gejala|serangan|busuk|karat\s*daun|cacar\s*daun|penggerek|kumbang\s*tanduk|ulat|kutu|tungau|jamur|bakteri|virus|lalat\s*buah|cvpd|hlb|huanglongbing|greening|ganoderma|bercak|layu|gugur\s*daun|kanker|antraknosa|embun\s*jelaga)\b/i;

const STOPWORDS = new Set([
  'tampilkan',
  'berikan',
  'lihat',
  'carikan',
  'cari',
  'gambar',
  'foto',
  'contoh',
  'seperti',
  'apa',
  'bentuk',
  'saya',
  'ingin',
  'melihat',
  'tolong',
  'yang',
  'dan',
  'di',
  'pada',
  'terkena',
  'tanaman',
  'untuk',
  'dari',
  'dengan',
]);

function stripHtml(raw: string | undefined): string {
  if (!raw) return '';
  return raw.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

function matchesDomain(hostname: string, domain: string): boolean {
  const host = hostname.toLowerCase();
  const target = domain.toLowerCase();
  return host === target || host.endsWith(`.${target}`);
}

export function classifySourceDomain(
  urlString: string,
): { allowed: boolean; domain: string; tier?: ImageReferenceSourceTier; reason?: string } {
  let parsed: URL;
  try {
    parsed = new URL(urlString);
  } catch {
    return { allowed: false, domain: '', reason: 'URL tidak valid.' };
  }

  if (parsed.protocol !== 'https:') {
    return { allowed: false, domain: parsed.hostname, reason: 'Hanya protokol HTTPS yang diizinkan.' };
  }

  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    host.startsWith('172.16.')
  ) {
    return { allowed: false, domain: host, reason: 'Host internal tidak diizinkan.' };
  }

  if (BLOCKED_EXTENSIONS.test(parsed.pathname + parsed.search)) {
    return { allowed: false, domain: host, reason: 'Ekstensi file tidak diizinkan.' };
  }

  if (BLOCKED_STOCK_OR_UNTRUSTED_DOMAINS.some((blocked) => matchesDomain(host, blocked))) {
    return {
      allowed: false,
      domain: host,
      reason: 'Domain stok komersial / tidak tepercaya ditolak.',
    };
  }

  if (
    INSTITUTIONAL_EXACT_OR_SUFFIX_DOMAINS.some((d) => matchesDomain(host, d)) ||
    host.endsWith('.edu') ||
    host.endsWith('.ac.id') ||
    host.endsWith('.go.id') ||
    host.endsWith('.gov')
  ) {
    return { allowed: true, domain: host, tier: 'INSTITUTIONAL' };
  }

  if (SCIENTIFIC_OPEN_DOMAINS.some((d) => matchesDomain(host, d))) {
    return { allowed: true, domain: host, tier: 'SCIENTIFIC_OPEN' };
  }

  if (CITIZEN_SCIENCE_DOMAINS.some((d) => matchesDomain(host, d))) {
    return { allowed: true, domain: host, tier: 'CITIZEN_SCIENCE_VERIFIED' };
  }

  return { allowed: false, domain: host, reason: 'Domain belum termasuk daftar sumber tepercaya.' };
}

export function validateImageCandidate(candidate: {
  imageUrl?: string;
  pageUrl?: string;
  mimeType?: string;
  title?: string;
  description?: string;
  attribution?: string;
}): { ok: boolean; reason?: string; domain?: string; tier?: ImageReferenceSourceTier } {
  if (!candidate.imageUrl || !candidate.pageUrl) {
    return { ok: false, reason: 'imageUrl dan pageUrl wajib diisi.' };
  }
  const imgCheck = classifySourceDomain(candidate.imageUrl);
  if (!imgCheck.allowed) {
    return { ok: false, reason: imgCheck.reason };
  }
  const pageCheck = classifySourceDomain(candidate.pageUrl);
  if (!pageCheck.allowed) {
    return { ok: false, reason: `Halaman referensi ditolak: ${pageCheck.reason}` };
  }
  if (candidate.mimeType && !ALLOWED_IMAGE_MIMES.has(candidate.mimeType.toLowerCase())) {
    return { ok: false, reason: `Tipe konten "${candidate.mimeType}" tidak diizinkan.` };
  }
  const combinedMeta = `${candidate.title ?? ''} ${candidate.description ?? ''} ${candidate.attribution ?? ''}`;
  if (ARCHIVAL_NOISE_PATTERNS.some((p) => p.test(combinedMeta))) {
    return { ok: false, reason: 'Arsip/konten tidak relevan ditolak.' };
  }
  return { ok: true, domain: imgCheck.domain, tier: imgCheck.tier };
}

export interface MediaClassificationInput {
  title?: string;
  objectName?: string;
  description?: string;
  artist?: string;
  categories?: string;
}

const STRONG_ILLUSTRATION_PATTERN =
  /\b(illustration|illustrations|drawing|drawings|sketch|sketches|ilustrasi|gambar vektor|botanical\s+plate|colour\s+plate|color\s+plate|lithograph|lithographs|engraving|engravings|etching|woodcut|watercolor|watercolour|medizinal-pflanzen|botanical\s+art|scientific\s+illustration)\b|\bplate\s+\d+\b|k[öo]hler/i;

const EXPLICIT_ILLUSTRATION_CATEGORY_PATTERN =
  /(?:^|\|)\s*(?:botanical\s+illustrations?|scientific\s+illustrations?|illustrations?\s+of\b|drawings?\s+of\b|lithographs?|engravings?|etchings?|woodcuts?|watercolou?rs?|plates?\s+from\b)[^|]*/i;

const CAMERA_OR_FIELD_PHOTO_SIGNAL_PATTERN =
  /\b(taken\s+with|canon\s+eos|canon\s+digital|canon\s+powershot|nikon|sony\s+xperia|iphone|self-published\s+work|media\s+from\s+inaturalist|photo\s+of\b|photograph|oil\s+palm\s+plantations?)\b/i;

/**
 * Mengklasifikasikan jenis media gambar dari metadata Wikimedia/sumber.
 * Tidak menjadikan kategori geografis luas (seperti "Flora of Cameroon") sebagai dasar
 * klasifikasi ilustrasi ilmiah.
 */
export function classifyMediaType(
  input: string | MediaClassificationInput,
): ImageReferenceMediaType {
  const meta: MediaClassificationInput =
    typeof input === 'string' ? { title: input } : input;

  const primaryText = [meta.title, meta.objectName, meta.description, meta.artist]
    .filter(Boolean)
    .join(' ');
  const categoriesText = meta.categories ?? '';
  const combinedText = `${primaryText} ${categoriesText}`;

  if (/\b(diagram|chart|cycle|siklus|bagan|schematic)\b/i.test(primaryText)) {
    return 'DIAGRAM';
  }

  // Bukti kuat ilustrasi di judul/deskripsi/artis selalu menang
  if (STRONG_ILLUSTRATION_PATTERN.test(primaryText)) {
    return 'SCIENTIFIC_ILLUSTRATION';
  }

  // Kategori Wikimedia hanya dipakai bila secara eksplisit menyatakan jenis media ilustrasi
  // (bukan kategori umum seperti "Flora of Cameroon" atau "Plants of ...").
  const hasExplicitIllustrationCategory = EXPLICIT_ILLUSTRATION_CATEGORY_PATTERN.test(categoriesText);
  const hasCameraPhotoSignal = CAMERA_OR_FIELD_PHOTO_SIGNAL_PATTERN.test(combinedText);
  if (hasExplicitIllustrationCategory && !hasCameraPhotoSignal) {
    return 'SCIENTIFIC_ILLUSTRATION';
  }

  if (/\b(poster|infographic|guide|panduan|edukasi)\b/i.test(primaryText)) {
    return 'EDUCATIONAL_IMAGE';
  }
  return 'FIELD_PHOTO';
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizeScientificPhrase(value: string): string {
  return value.toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function containsExactPhrase(haystackNormalized: string, phrase: string): boolean {
  const target = normalizeScientificPhrase(phrase);
  if (!target) return false;
  return new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(target)}(?:$|[^a-z0-9])`, 'i').test(
    haystackNormalized,
  );
}

/**
 * Validasi kecocokan spesies/topik yang ketat untuk mencegah false positive spesies
 * berbeda dalam genus yang sama (mis. Oryctes nasicornis ≠ Oryctes rhinoceros).
 */
export function matchesExactSpeciesOrTokens(
  metadataBlob: string,
  options: {
    requiredMatchTokens?: readonly string[];
    exactScientificNames?: readonly string[];
    exactCommonNames?: readonly string[];
    excludedNames?: readonly string[];
  },
): boolean {
  const normalized = normalizeScientificPhrase(metadataBlob);

  // 1. Tolak eksplisit spesies pengecualian (mis. Oryctes nasicornis, Diatraea saccharalis)
  if (options.excludedNames?.some((excluded) => containsExactPhrase(normalized, excluded))) {
    return false;
  }

  // 2. Jika aturan menentukan nama ilmiah eksak (binomial), terapkan penjagaan genus
  if (options.exactScientificNames && options.exactScientificNames.length > 0) {
    const allowedByGenus = new Map<string, Set<string>>();
    for (const sci of options.exactScientificNames) {
      const parts = normalizeScientificPhrase(sci).split(' ');
      if (parts.length >= 2) {
        const [genus, epithet] = parts;
        const set = allowedByGenus.get(genus) ?? new Set<string>();
        set.add(epithet);
        allowedByGenus.set(genus, set);
      }
    }

    const hasExactSciMatch = options.exactScientificNames.some((sci) =>
      containsExactPhrase(normalized, sci),
    );
    const hasExactCommonMatch =
      options.exactCommonNames?.some((name) => containsExactPhrase(normalized, name)) ?? false;

    // Jika menyebut spesies lain dalam genus yang sama (mis. "oryctes nasicornis") tanpa exact match, tolak!
    for (const [genus, allowedEpithets] of allowedByGenus.entries()) {
      const genusMatches = normalized.matchAll(
        new RegExp(`\\b${escapeRegExp(genus)}\\s+([a-z]{3,})\\b`, 'g'),
      );
      for (const m of genusMatches) {
        const seenEpithet = m[1].toLowerCase();
        // Abaikan kata penghubung non-epitet umum
        if (
          ['spp', 'species', 'larva', 'adult', 'male', 'female', 'beetle', 'moth', 'feeding', 'damage', 'infestation'].includes(
            seenEpithet,
          )
        ) {
          continue;
        }
        if (!allowedEpithets.has(seenEpithet)) {
          return false;
        }
      }
    }

    return hasExactSciMatch || hasExactCommonMatch;
  }

  // 3. Fallback ke requiredMatchTokens dengan whole-phrase matching
  if (options.requiredMatchTokens && options.requiredMatchTokens.length > 0) {
    return options.requiredMatchTokens.some((tok) => containsExactPhrase(normalized, tok));
  }

  return true;
}

function resolveCuratedReferenceType(
  comparisonRole: CuratedAgriculturalImage['comparisonRole'],
): ImageReferenceCategory {
  if (comparisonRole === 'DISEASED' || comparisonRole === 'DAMAGE' || comparisonRole === 'PEST') {
    return 'DISEASE_SYMPTOM_REFERENCE';
  }
  return 'GENERAL_CROP_REFERENCE';
}

function tokenizeQuery(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !STOPWORDS.has(t));
}

function normalizeDedupKey(value: string): string {
  return value
    .toLowerCase()
    .replace(/\?.*$/, '')
    .replace(/[^a-z0-9]+/g, '')
}

export function canonicalSourceIdentity(pageUrl: string, imageUrl: string): string {
  const normalizedPageUrl = pageUrl.trim();
  if (normalizedPageUrl) {
    try {
      const page = new URL(normalizedPageUrl);
      const fileMarker = '/wiki/File:';
      if (page.pathname.toLowerCase().includes(fileMarker.toLowerCase())) {
        const fileName = decodeURIComponent(
          page.pathname.slice(page.pathname.toLowerCase().indexOf(fileMarker.toLowerCase()) + fileMarker.length),
        );
        return `file:${normalizeDedupKey(fileName.replace(/\.(jpg|jpeg|png|webp)$/i, ''))}`;
      }
    } catch {
      // Fall through to image URL canonicalization.
    }
  }

  const normalizedImageUrl = imageUrl.trim();
  if (!normalizedImageUrl) return '';
  try {
    const image = new URL(normalizedImageUrl);
    const parts = decodeURIComponent(image.pathname).split('/').filter(Boolean);
    const commonsIndex = parts.findIndex((part) => part.toLowerCase() === 'commons');
    if (commonsIndex >= 0) {
      const relevant = parts.slice(commonsIndex + 1);
      if (relevant[0]?.toLowerCase() === 'thumb') relevant.shift();
      if (relevant.length >= 3) {
        return `image:${normalizeDedupKey(relevant.slice(1).join('/').replace(/\/\d+px-.+$/i, '').replace(/\.(jpg|jpeg|png|webp)$/i, ''))}`;
      }
    }
  } catch {
    // Fall through to normalized URL identity.
  }
  return `image:${normalizeDedupKey(normalizedImageUrl)}`;
}

function cropLabelFromType(cropType?: string): string {
  const def = getCommodityDefinition(cropType);
  if (def) {
    return def.scientificGroup ? `${def.labelId} (${def.scientificGroup})` : def.labelId;
  }
  return 'Tanaman Perkebunan';
}

function toResultItem(item: CuratedAgriculturalImage): AgriculturalImageResultItem {
  return {
    id: item.id,
    title: item.title,
    imageUrl: item.imageUrl,
    thumbnailUrl: item.thumbnailUrl,
    pageUrl: item.pageUrl,
    sourceName: item.sourceName,
    sourceDomain: item.sourceDomain,
    sourceTier: item.sourceTier,
    mediaType: item.mediaType,
    referenceType: resolveCuratedReferenceType(item.comparisonRole),
    pestOrDisease: item.pestOrDisease,
    cropName: item.cropName,
    description: item.description,
    comparisonRole: item.comparisonRole,
    license: item.license,
    attribution: item.attribution,
    mimeType: item.mimeType,
    verified: item.verified,
  };
}

@Injectable()
export class AgriculturalImageSearchService implements AgriculturalImageSearchPort {
  private readonly logger = new Logger(AgriculturalImageSearchService.name);

  private scoreCurated(
    item: CuratedAgriculturalImage,
    combinedLower: string,
    tokens: string[],
    cropType?: string,
    comparisonMode?: boolean,
  ): number {
    // Validasi ketat lintas komoditas: jangan pernah meloloskan entri 'OTHER' sebagai komoditas spesifik
    if (cropType && !item.cropTypes.includes(cropType)) {
      return 0;
    }

    let score = 0;
    const specificMatches = new Set<string>();
    const genericWords = new Set(['jeruk', 'citrus', 'tanaman', 'daun', 'buah', 'penyakit', 'hama', 'gejala', 'serangan', 'perbandingan', 'sakit']);

    for (const kw of item.keywords) {
      const kwLower = kw.toLowerCase();
      if (combinedLower.includes(kwLower)) {
        const isGeneric = genericWords.has(kwLower);
        score += kwLower.includes(' ') ? 6 : isGeneric ? 1 : 4;
        if (!isGeneric) {
          specificMatches.add(kwLower);
        }
      }
    }

    for (const token of tokens) {
      if (genericWords.has(token)) continue;
      if (item.title.toLowerCase().includes(token) || item.pestOrDisease.toLowerCase().includes(token)) {
        score += 2;
        specificMatches.add(token);
      }
    }

    if (comparisonMode && (!cropType || item.cropTypes.includes(cropType))) {
      // Pada mode perbandingan sehat vs sakit, pastikan kedua sisi (sehat & gejala penyakit)
      // dapat dipasangkan meski pengguna tidak menyebut nama penyakit tertentu.
      if (item.comparisonRole === 'HEALTHY') {
        score = Math.max(score, 8);
        specificMatches.add('healthy-comparison');
      } else if (item.comparisonRole === 'DISEASED') {
        score = Math.max(score, item.sourceTier === 'INSTITUTIONAL' ? 9 : 7);
        specificMatches.add('diseased-comparison');
      }
    }

    if (specificMatches.size === 0) {
      return 0;
    }

    if (item.sourceTier === 'INSTITUTIONAL') {
      score += 2;
    }
    return score;
  }

  private translateToScientificQueries(
    combinedText: string,
    effectiveCropType?: string,
  ): {
    isPestOrDiseaseRequest: boolean;
    diseaseQueries: ScientificTermRule[];
    cropQueries: ScientificTermRule[];
    fallbackQuery?: string;
  } {
    const matched = INDONESIAN_TO_SCIENTIFIC_TERMS.filter((rule) =>
      rule.pattern.test(combinedText),
    );
    const diseaseQueries = matched.filter((rule) => {
      if (rule.kind !== 'PEST_OR_DISEASE') return false;
      // Validasi hubungan komoditas-hama/penyakit bila pengguna meminta komoditas spesifik
      if (effectiveCropType && rule.hostCrops && !rule.hostCrops.includes(effectiveCropType)) {
        return false;
      }
      return true;
    });
    const cropQueries = matched.filter((rule) => rule.kind === 'CROP');

    const isPestOrDiseaseRequest =
      matched.some((r) => r.kind === 'PEST_OR_DISEASE') ||
      PEST_OR_DISEASE_INTENT_PATTERN.test(combinedText);

    const uniqueByEnglish = (rules: ScientificTermRule[]) => {
      const seen = new Set<string>();
      return rules.filter((r) => {
        if (seen.has(r.english)) return false;
        seen.add(r.english);
        return true;
      });
    };

    const dedupDisease = uniqueByEnglish(diseaseQueries).slice(0, 2);
    const dedupCrop = uniqueByEnglish(cropQueries).slice(0, 1);

    let fallbackQuery: string | undefined;
    if (!isPestOrDiseaseRequest && dedupCrop.length === 0) {
      const cleaned = tokenizeQuery(combinedText).slice(0, 4).join(' ');
      if (cleaned.length >= 3) {
        fallbackQuery = cleaned;
      }
    }

    return {
      isPestOrDiseaseRequest,
      diseaseQueries: dedupDisease,
      cropQueries: dedupCrop,
      fallbackQuery,
    };
  }

  private async searchWikimediaCommons(
    searchQuery: string,
    cropName: string,
    pestLabel: string,
    limit: number,
    options: {
      referenceType: ImageReferenceCategory;
      requiredMatchTokens?: readonly string[];
      exactScientificNames?: readonly string[];
      exactCommonNames?: readonly string[];
      excludedNames?: readonly string[];
    },
  ): Promise<AgriculturalImageResultItem[]> {
    const url =
      'https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=' +
      encodeURIComponent(`${searchQuery} filetype:bitmap`) +
      `&gsrnamespace=6&gsrlimit=${Math.min(12, Math.max(4, limit * 3))}` +
      '&prop=imageinfo&iiprop=url|mime|extmetadata&iiurlwidth=800&format=json&origin=*';

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 7000);
    try {
      const response = await fetch(url, {
        signal: controller.signal,
        headers: { 'User-Agent': 'TaniPilot-AI/1.0 (https://tanipilot.local)' },
      });
      if (!response.ok) {
        this.logger.warn(`[IMG-SEARCH] Wikimedia HTTP ${response.status} untuk "${searchQuery}"`);
        return [];
      }
      const payload = (await response.json()) as {
        query?: {
          pages?: Record<
            string,
            {
              pageid?: number;
              title?: string;
              imageinfo?: Array<{
                url?: string;
                thumburl?: string;
                descriptionurl?: string;
                mime?: string;
                extmetadata?: Record<string, { value?: string }>;
              }>;
            }
          >;
        };
      };

      const pages = Object.values(payload.query?.pages ?? {});
      const results: AgriculturalImageResultItem[] = [];
      for (const page of pages) {
        const info = page.imageinfo?.[0];
        if (!info) continue;
        const cleanTitle = (page.title ?? '').replace(/^File:/i, '').replace(/\.[^.]+$/, '').replace(/_/g, ' ');
        const desc = stripHtml(info.extmetadata?.ImageDescription?.value).slice(0, 240);
        const categories = stripHtml(info.extmetadata?.Categories?.value).slice(0, 300);
        const objectName = stripHtml(info.extmetadata?.ObjectName?.value).slice(0, 120);
        const artist = stripHtml(info.extmetadata?.Artist?.value).slice(0, 120);
        const license = stripHtml(info.extmetadata?.LicenseShortName?.value).slice(0, 60);
        const imageUrl = (info.thumburl || info.url || '').split('?')[0];
        const pageUrl = info.descriptionurl ?? '';

        const metaBlob = `${cleanTitle} ${objectName} ${desc} ${categories} ${artist}`;
        const explicitSpeciesBlob = `${cleanTitle} ${objectName} ${desc}`;
        if (
          options.exactScientificNames &&
          options.exactScientificNames.length > 0 &&
          !options.exactScientificNames.some((scientificName) =>
            containsExactPhrase(normalizeScientificPhrase(explicitSpeciesBlob), scientificName),
          )
        ) {
          continue;
        }
        // Validasi ketat spesies/hama/penyakit agar spesies lain (mis. Oryctes nasicornis) tidak lolos
        if (
          !matchesExactSpeciesOrTokens(metaBlob, {
            requiredMatchTokens: options.requiredMatchTokens,
            exactScientificNames: options.exactScientificNames,
            exactCommonNames: options.exactCommonNames,
            excludedNames: options.excludedNames,
          })
        ) {
          continue;
        }

        const check = validateImageCandidate({
          imageUrl,
          pageUrl,
          mimeType: info.mime,
          title: cleanTitle,
          description: desc,
          attribution: artist,
        });
        if (!check.ok) continue;

        results.push({
          id: `commons-${page.pageid ?? normalizeDedupKey(cleanTitle).slice(0, 16)}`,
          title: cleanTitle || pestLabel,
          imageUrl,
          thumbnailUrl: imageUrl,
          pageUrl,
          sourceName: artist
            ? `Wikimedia Commons (${artist})`
            : 'Wikimedia Commons',
          sourceDomain: check.domain!,
          sourceTier: check.tier ?? 'SCIENTIFIC_OPEN',
          mediaType: classifyMediaType({
            title: cleanTitle,
            objectName,
            description: desc,
            artist,
            categories,
          }),
          referenceType: options.referenceType,
          pestOrDisease:
            options.referenceType === 'GENERAL_CROP_REFERENCE'
              ? 'Referensi tanaman umum (bukan gejala penyakit)'
              : pestLabel,
          cropName,
          description:
            desc || `Dokumentasi referensi "${cleanTitle}" dari Wikimedia Commons.`,
          comparisonRole:
            options.referenceType === 'GENERAL_CROP_REFERENCE' ? 'GENERAL' : 'DISEASED',
          license: license || undefined,
          attribution: artist || 'Wikimedia Commons',
          mimeType: info.mime ?? 'image/jpeg',
          verified: true,
        });
      }
      return results;
    } catch (error) {
      this.logger.warn(
        `[IMG-SEARCH] Gagal menghubungi Wikimedia Commons: ${error instanceof Error ? error.message : String(error)}`,
      );
      return [];
    } finally {
      clearTimeout(timeout);
    }
  }

  private async searchInaturalistTaxon(
    rule: ScientificTermRule,
    cropName: string,
    pestLabel: string,
    limit: number,
  ): Promise<AgriculturalImageResultItem[]> {
    if (!rule.taxon) return [];
    const taxonName = rule.taxon;
    const url =
      'https://api.inaturalist.org/v1/observations?taxon_name=' +
      encodeURIComponent(taxonName) +
      `&quality_grade=research&photos=true&per_page=${Math.min(6, limit)}`;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 7000);
    try {
      const response = await fetch(url, {
        signal: controller.signal,
        headers: { 'User-Agent': 'TaniPilot-AI/1.0 (https://tanipilot.local)' },
      });
      if (!response.ok) return [];
      const payload = (await response.json()) as {
        results?: Array<{
          id: number;
          uri?: string;
          taxon?: { name?: string; preferred_common_name?: string };
          user?: { login?: string; name?: string };
          photos?: Array<{ url?: string; attribution?: string; license_code?: string }>;
          place_guess?: string;
        }>;
      };
      const items: AgriculturalImageResultItem[] = [];
      for (const obs of payload.results ?? []) {
        const photo = obs.photos?.[0];
        if (!photo?.url) continue;
        // Validasi kecocokan nama takson eksak (terima spesies eksak atau subspesies valid, tolak spesies lain)
        const returnedTaxon = normalizeScientificPhrase(obs.taxon?.name ?? '');
        const expectedTaxon = normalizeScientificPhrase(taxonName);
        if (
          returnedTaxon !== expectedTaxon &&
          !returnedTaxon.startsWith(`${expectedTaxon} `)
        ) {
          continue;
        }

        const mediumUrl = photo.url.replace('/square.', '/medium.');
        const pageUrl = obs.uri || `https://www.inaturalist.org/observations/${obs.id}`;
        const label =
          obs.taxon?.preferred_common_name || obs.taxon?.name || pestLabel;
        const check = validateImageCandidate({
          imageUrl: mediumUrl,
          pageUrl,
          mimeType: mediumUrl.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg',
          title: label,
          attribution: photo.attribution,
        });
        if (!check.ok) continue;

        items.push({
          id: `inat-${obs.id}`,
          title: `${label} (${obs.taxon?.name ?? taxonName})`,
          imageUrl: mediumUrl,
          thumbnailUrl: mediumUrl,
          pageUrl,
          sourceName: 'iNaturalist (Research-Grade Verified)',
          sourceDomain: check.domain!,
          sourceTier: 'CITIZEN_SCIENCE_VERIFIED',
          mediaType: 'FIELD_PHOTO',
          referenceType: 'DISEASE_SYMPTOM_REFERENCE',
          pestOrDisease: pestLabel,
          cropName,
          description: `Foto observasi lapangan terverifikasi research-grade${obs.place_guess ? ` di ${obs.place_guess}` : ''}.`,
          comparisonRole: 'PEST',
          license: photo.license_code || undefined,
          attribution: photo.attribution || obs.user?.name || obs.user?.login || 'iNaturalist',
          mimeType: mediumUrl.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg',
          verified: true,
        });
      }
      return items;
    } catch (error) {
      this.logger.warn(
        `[IMG-SEARCH] Gagal menghubungi iNaturalist: ${error instanceof Error ? error.message : String(error)}`,
      );
      return [];
    } finally {
      clearTimeout(timeout);
    }
  }

  async searchImages(
    input: SearchAgriculturalImagesInput,
  ): Promise<SearchAgriculturalImagesOutput> {
    const limit = Math.min(8, Math.max(1, input.limit ?? 4));
    const combinedText = [input.query, input.pestOrDisease, input.symptoms]
      .filter(Boolean)
      .join(' ')
      .trim();
    const combinedLower = combinedText.toLowerCase();
    const comparisonMode =
      Boolean(input.comparisonMode) ||
      /\b(perbandingan|bandingkan|sehat\s+dan\s+(?:sakit|terkena)|vs)\b/i.test(combinedLower);

    if (combinedText.length < 2) {
      return {
        query: input.query,
        count: 0,
        comparisonMode,
        items: [],
        disclaimer:
          'Kata kunci pencarian gambar terlalu singkat. Sebutkan nama tanaman dan hama/penyakit atau gejala yang ingin dilihat.',
      };
    }

    const detectedCommodity = detectPlantationCommodity(combinedText, input.cropType);
    const effectiveCropType = detectedCommodity?.code ?? input.cropType;

    const tokens = Array.from(new Set(tokenizeQuery(combinedText)));
    const scoredCurated = CURATED_AGRICULTURAL_IMAGES.map((item) => ({
      item,
      score: this.scoreCurated(item, combinedLower, tokens, effectiveCropType, comparisonMode),
    }))
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score);

    const results: AgriculturalImageResultItem[] = [];
    const seenUrls = new Set<string>();
    const seenTitles = new Set<string>();
    const seenCanonicalSources = new Set<string>();

    const pushIfUniqueAndValid = (item: AgriculturalImageResultItem) => {
      if (results.length >= limit) return;
      const check = validateImageCandidate(item);
      if (!check.ok) {
        this.logger.warn(`[IMG-REJECT] "${item.title}" ditolak: ${check.reason}`);
        return;
      }
      const urlKey = normalizeDedupKey(item.imageUrl);
      const titleKey = normalizeDedupKey(item.title);
      const canonicalSource = canonicalSourceIdentity(item.pageUrl, item.imageUrl);
      if (
        seenUrls.has(urlKey) ||
        seenTitles.has(titleKey) ||
        (canonicalSource && seenCanonicalSources.has(canonicalSource))
      ) return;
      seenUrls.add(urlKey);
      seenTitles.add(titleKey);
      if (canonicalSource) seenCanonicalSources.add(canonicalSource);
      results.push(item);
    };

    if (comparisonMode) {
      // Pastikan ada minimal 1 gambar pembanding sehat + 1 gambar sakit/gejala bila tersedia
      const healthyFirst = scoredCurated.find((e) => e.item.comparisonRole === 'HEALTHY');
      const diseasedFirst = scoredCurated.find((e) => e.item.comparisonRole === 'DISEASED');
      if (healthyFirst) {
        pushIfUniqueAndValid(toResultItem(healthyFirst.item));
      }
      if (diseasedFirst) {
        pushIfUniqueAndValid(toResultItem(diseasedFirst.item));
      }
    }

    for (const entry of scoredCurated) {
      pushIfUniqueAndValid(toResultItem(entry.item));
    }

    // Layer 2 & 3: Pencarian live dari Wikimedia Commons & iNaturalist jika hasil kurasi kurang dari limit
    if (results.length < limit) {
      const { isPestOrDiseaseRequest, diseaseQueries, cropQueries, fallbackQuery } =
        this.translateToScientificQueries(combinedText, effectiveCropType);
      const cropName = cropLabelFromType(effectiveCropType);
      const pestLabel = input.pestOrDisease?.trim() || input.query.trim();

      if (isPestOrDiseaseRequest) {
        // Permintaan penyakit/hama: HANYA jalankan query penyakit/hama dan validasi kecocokan token.
        // DILARANG fallback ke foto tanaman sehat umum dan melabelinya sebagai penyakit.
        for (const rule of diseaseQueries) {
          if (results.length >= limit) break;
          const liveItems = await this.searchWikimediaCommons(
            rule.english,
            cropName,
            pestLabel,
            limit - results.length,
            {
              referenceType: 'DISEASE_SYMPTOM_REFERENCE',
              requiredMatchTokens: rule.matchTokens,
              exactScientificNames: rule.exactScientificNames,
              exactCommonNames: rule.exactCommonNames,
              excludedNames: rule.excludedNames,
            },
          );
          for (const item of liveItems) pushIfUniqueAndValid(item);
        }

        if (results.length < limit) {
          const taxonRule = diseaseQueries.find((r) => Boolean(r.taxon));
          if (taxonRule) {
            const inatItems = await this.searchInaturalistTaxon(
              taxonRule,
              cropName,
              pestLabel,
              limit - results.length,
            );
            for (const item of inatItems) pushIfUniqueAndValid(item);
          }
        }
      } else {
        // Permintaan tanaman umum: tandai jelas sebagai GENERAL_CROP_REFERENCE (bukan gejala penyakit).
        const queriesToRun =
          cropQueries.length > 0
            ? cropQueries
            : fallbackQuery && tokens.length >= 2
              ? [{ english: fallbackQuery, matchTokens: [] as readonly string[] }]
              : [];

        for (const rule of queriesToRun) {
          if (results.length >= limit) break;
          const liveItems = await this.searchWikimediaCommons(
            rule.english,
            cropName,
            'Referensi tanaman umum (bukan gejala penyakit)',
            limit - results.length,
            {
              referenceType: 'GENERAL_CROP_REFERENCE',
              requiredMatchTokens: rule.matchTokens.length > 0 ? rule.matchTokens : undefined,
            },
          );
          for (const item of liveItems) pushIfUniqueAndValid(item);
        }
      }
    }

    this.logger.log(
      `[IMG-SEARCH] query="${input.query.slice(0, 80)}" comparison=${comparisonMode} found=${results.length}`,
    );

    if (results.length === 0) {
      return {
        query: input.query,
        count: 0,
        comparisonMode,
        items: [],
        disclaimer:
          'Gambar referensi terverifikasi yang sesuai dengan permintaan ini belum ditemukan. Jangan mengarang URL atau sumber gambar; sampaikan dengan jujur kepada pengguna.',
      };
    }

    return {
      query: input.query,
      count: results.length,
      comparisonMode,
      items: results,
      disclaimer:
        'Gambar di atas adalah gambar referensi edukasi dari sumber ilmiah/terbuka untuk membantu pengamatan visual. Gambar referensi BUKAN bukti diagnosis pasti tanaman di kebun Anda; konfirmasi lapangan atau uji laboratorium tetap diperlukan.',
    };
  }
}

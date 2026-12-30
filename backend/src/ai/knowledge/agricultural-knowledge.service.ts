import { Injectable, Logger, Optional } from '@nestjs/common';
import { KnowledgeBaseService } from '../../knowledge-base/knowledge-base.service';
import type { RetrievedKnowledgeHit } from '../../knowledge-base/knowledge-base.types';
import {
  AgriculturalKnowledgePort,
  KnowledgeChunkItem,
  KnowledgeTopicGroup,
  RetrieveAgriculturalKnowledgeInput,
  RetrieveAgriculturalKnowledgeOutput,
} from '../contracts/external-modules.contracts';
import {
  AgriculturalKnowledgeDocument,
  CURATED_AGRICULTURAL_KNOWLEDGE,
} from './agricultural-knowledge.corpus';
import {
  detectPlantationCommodity,
  getCommodityDefinition,
} from './plantation-commodities.registry';

const INDONESIAN_STOPWORDS = new Set([
  'yang',
  'dan',
  'di',
  'ke',
  'dari',
  'untuk',
  'pada',
  'dengan',
  'apa',
  'apaan',
  'apakah',
  'mengapa',
  'kenapa',
  'bagaimana',
  'kapan',
  'siapa',
  'mana',
  'ini',
  'itu',
  'atau',
  'bisa',
  'dapat',
  'akan',
  'sudah',
  'telah',
  'sedang',
  'juga',
  'saja',
  'saya',
  'kami',
  'kita',
  'ada',
  'tidak',
  'belum',
  'karena',
  'oleh',
  'dalam',
  'tentang',
  'umum',
  'tolong',
  'mohon',
  'jelaskan',
  'penyebab',
  'cara',
  'the',
  'and',
  'for',
  'with',
  'what',
  'why',
  'how',
]);

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !INDONESIAN_STOPWORDS.has(t));
}

function normalizePhrase(text: string): string {
  return text.toLowerCase().replace(/\s+/g, ' ').trim();
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function containsWholePhrase(text: string, phrase: string): boolean {
  if (!phrase) return false;
  const pattern = new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(phrase)}(?:$|[^a-z0-9])`, 'i');
  return pattern.test(text);
}

const PESTICIDE_SAFETY_QUERY_PATTERN =
  /\b(semprot|penyemprotan|aplikasi\s+pestisida|drift|wash-off|tercuci|angin|hujan|apd|alat\s+pelindung|kalibrasi\s+alat|keselamatan\s+aplikasi|kapan\s+waktu\s+(?:aman|baik|tepat)|cuaca)\b/i;

const CROP_SPECIFIC_DIAGNOSIS_OR_DOSE_PATTERN =
  /\b(dosis|takaran|diagnosis|gejala|penyakit|hama|menguning|klorosis|layu|busuk|karat\s*daun|cacar\s*daun|penggerek|kumbang|cvpd|hlb|ganoderma|jamur\s*akar|defisiensi|kekurangan\s+hara)\b/i;

function resolveTopicGroup(doc: AgriculturalKnowledgeDocument): KnowledgeTopicGroup {
  if (doc.topicGroup) return doc.topicGroup;
  switch (doc.category) {
    case 'WEATHER_SPRAYING':
      return 'PESTICIDE_APPLICATION_SAFETY';
    case 'DEFICIENCY':
    case 'NUTRITION_MANAGEMENT':
      return 'FERTILIZATION_AND_NUTRITION';
    case 'DISEASE':
    case 'PEST':
      return 'PEST_AND_DISEASE';
    case 'ROOT_WATER':
      return 'CROP_SPECIFIC_CULTIVATION';
    default:
      return 'GENERAL_PLANTATION';
  }
}

function isCrossCommoditySafeDoc(doc: AgriculturalKnowledgeDocument): boolean {
  const group = resolveTopicGroup(doc);
  return (
    doc.cropTypes.includes('OTHER') &&
    (group === 'PESTICIDE_APPLICATION_SAFETY' || group === 'GENERAL_PLANTATION')
  );
}

function normalizeDedupUrl(url?: string): string {
  if (!url) return '';
  return url.trim().toLowerCase().replace(/\/+$/, '');
}

function mapAryaTopicGroup(topic: RetrievedKnowledgeHit['topic']): KnowledgeTopicGroup {
  switch (topic) {
    case 'nutrient_deficiency':
      return 'FERTILIZATION_AND_NUTRITION';
    case 'disease':
    case 'pest':
    case 'vector':
    case 'secondary_condition':
    case 'quarantine':
      return 'PEST_AND_DISEASE';
    case 'physiological_disorder':
    default:
      return 'CROP_SPECIFIC_CULTIVATION';
  }
}

function toKnowledgeChunkFromAryaHit(
  hit: RetrievedKnowledgeHit,
  maxAryaScore: number,
): KnowledgeChunkItem {
  const details = [
    hit.summary,
    hit.symptoms.length > 0 ? `Gejala: ${hit.symptoms.join('; ')}.` : '',
    hit.managementRecommendations.length > 0
      ? `Penanganan: ${hit.managementRecommendations.join('; ')}.`
      : '',
    hit.limitations ? `Keterbatasan: ${hit.limitations}` : '',
  ]
    .filter(Boolean)
    .join(' ');

  return {
    id: `arya:${hit.id}`,
    title: hit.title,
    sourceName: hit.documentId
      ? `${hit.source} (${hit.documentId}, diakses ${hit.accessedAt})`
      : `${hit.source} (diakses ${hit.accessedAt})`,
    sourceUrl: hit.url,
    excerpt: details,
    category: hit.topic.toUpperCase(),
    topicGroup: mapAryaTopicGroup(hit.topic),
    cropTypes: [...hit.cropTypes],
    relevanceScore: Number(Math.min(1, hit.score / Math.max(maxAryaScore, 8)).toFixed(2)),
    verified: true,
  };
}

/**
 * Facade Knowledge Base Pertanian untuk kontrak AGRICULTURAL_KNOWLEDGE_PORT.
 *
 * Menggabungkan secara konsisten (tanpa duplikasi & tanpa menghapus data):
 * 1. Korpus agronomi resmi terkurasi lokal (citrus, panduan buah umum, dan panduan budidaya terpisah per komoditas).
 * 2. KnowledgeBaseService milik Arya (32 entri citrus-knowledge.json dengan provenance lengkap).
 *
 * Mengembalikan daftar kosong bila tidak ada dokumen relevan atau bila komoditas belum
 * memiliki korpus terkurasi agar AI tidak mengarang referensi maupun membocorkan
 * referensi komoditas lain.
 */
@Injectable()
export class AgriculturalKnowledgeService implements AgriculturalKnowledgePort {
  private readonly logger = new Logger(AgriculturalKnowledgeService.name);
  private readonly corpus: readonly AgriculturalKnowledgeDocument[] =
    CURATED_AGRICULTURAL_KNOWLEDGE;

  constructor(@Optional() private readonly aryaKnowledgeBase?: KnowledgeBaseService) {}

  private scoreDocument(
    doc: AgriculturalKnowledgeDocument,
    queryNorm: string,
    tokens: string[],
    cropType?: string,
  ): number {
    if (cropType) {
      if (!doc.cropTypes.includes(cropType) && !isCrossCommoditySafeDoc(doc)) {
        return 0;
      }
    } else if (!isCrossCommoditySafeDoc(doc)) {
      // Komoditas tidak diketahui: JANGAN mengembalikan dokumen spesifik CITRUS secara otomatis.
      return 0;
    }

    let score = 0;
    const titleLower = doc.title.toLowerCase();
    const contentLower = `${doc.excerpt} ${doc.content}`.toLowerCase();
    const matchedKeywords = new Set<string>();

    // Bobot tinggi untuk kecocokan frasa / keyword spesifik (batas kata penuh agar "aman" tidak cocok di dalam "tanaman")
    for (const kw of doc.keywords) {
      const kwNorm = normalizePhrase(kw);
      if (containsWholePhrase(queryNorm, kwNorm)) {
        score += kwNorm.includes(' ') ? 5 : 3;
        matchedKeywords.add(kwNorm);
      }
    }

    // Bobot tambahan untuk kecocokan token pada judul & isi
    for (const token of tokens) {
      if (matchedKeywords.has(token)) continue;
      if (doc.keywords.some((kw) => containsWholePhrase(kw.toLowerCase(), token))) {
        score += 1.5;
      } else if (containsWholePhrase(titleLower, token)) {
        score += 2;
      } else if (containsWholePhrase(contentLower, token)) {
        score += 0.75;
      }
    }

    // Hindari skor rendah palsu dari satu kata umum seperti "jeruk" saja tanpa konteks masalah
    const meaningfulMatches = doc.keywords.filter((kw) => {
      const kwNorm = normalizePhrase(kw);
      if (['jeruk', 'citrus', 'tanaman', 'daun', 'buah'].includes(kwNorm)) return false;
      return containsWholePhrase(queryNorm, kwNorm);
    });

    if (meaningfulMatches.length === 0 && score < 5) {
      return 0;
    }

    return score;
  }

  async retrieveKnowledge(
    input: RetrieveAgriculturalKnowledgeInput,
  ): Promise<RetrieveAgriculturalKnowledgeOutput> {
    const queryNorm = normalizePhrase(input.query);
    const tokens = Array.from(new Set(tokenize(input.query)));
    const topK = Math.min(10, Math.max(1, input.topK ?? 5));

    if (!queryNorm || tokens.length === 0) {
      return {
        query: input.query,
        count: 0,
        items: [],
        disclaimer:
          'Kata kunci pencarian terlalu singkat. Sebutkan jenis komoditas perkebunan, gejala, atau topik perawatan yang lebih spesifik.',
      };
    }

    const detectedCommodity = detectPlantationCommodity(input.query, input.cropType);
    const effectiveCropType =
      detectedCommodity?.code ??
      (input.cropType ? getCommodityDefinition(input.cropType)?.code ?? input.cropType : undefined);

    const isSafetySprayingOnly =
      PESTICIDE_SAFETY_QUERY_PATTERN.test(queryNorm) &&
      !CROP_SPECIFIC_DIAGNOSIS_OR_DOSE_PATTERN.test(queryNorm);

    // Kejujuran cakupan multi-komoditas: jangan pernah mengembalikan dokumen komoditas lain
    // (mis. jeruk) untuk komoditas perkebunan yang belum memiliki korpus terkurasi.
    // Pengecualian terbatas: panduan umum keselamatan aplikasi pestisida FAO lintas komoditas
    // boleh dirujuk HANYA untuk topik keselamatan/cuaca penyemprotan (bukan diagnosis/dosis).
    if (detectedCommodity && detectedCommodity.knowledgeStatus === 'PLANNED_EXPANSION') {
      if (!isSafetySprayingOnly) {
        this.logger.log(
          `[KB-COMMODITY-GAP] komoditas=${detectedCommodity.code} (${detectedCommodity.labelId}) belum memiliki basis pengetahuan terkurasi.`,
        );
        return {
          query: input.query,
          count: 0,
          items: [],
          disclaimer: `Basis pengetahuan terverifikasi khusus untuk komoditas perkebunan ${detectedCommodity.labelId} saat ini BELUM tersedia dalam sistem (status: dalam pengembangan). Jangan mengarang diagnosis, hama/penyakit, dosis, atau rekomendasi spesifik untuk ${detectedCommodity.labelId}, dan jangan menerapkan referensi komoditas lain seperti jeruk. Sampaikan keterbatasan ini secara jujur serta sarankan verifikasi dengan penyuluh/laboratorium resmi atau sumber institusional terkait.`,
        };
      }

      const safetyDocs = this.corpus
        .filter((doc) => isCrossCommoditySafeDoc(doc))
        .map((doc) => ({
          doc,
          score: this.scoreDocument(doc, queryNorm, tokens, detectedCommodity.code),
        }))
        .filter((entry) => entry.score >= 3)
        .sort((a, b) => b.score - a.score)
        .slice(0, topK);

      if (safetyDocs.length === 0) {
        return {
          query: input.query,
          count: 0,
          items: [],
          disclaimer: `Basis pengetahuan terverifikasi khusus untuk komoditas ${detectedCommodity.labelId} saat ini BELUM tersedia dalam sistem. Jangan mengarang diagnosis, hama/penyakit, atau dosis spesifik untuk ${detectedCommodity.labelId}.`,
        };
      }

      const maxSafetyScore = safetyDocs[0]?.score ?? 1;
      const safetyItems: KnowledgeChunkItem[] = safetyDocs.map(({ doc, score }) => {
        const baseSource = doc.authors
          ? `${doc.authors} — ${doc.institution}`
          : doc.institution;
        return {
          id: doc.id,
          title: doc.title,
          sourceName: doc.publicationYear
            ? `${baseSource} (${doc.publicationYear})`
            : baseSource,
          sourceUrl: doc.sourceUrl,
          excerpt: `${doc.excerpt} ${doc.content}`,
          category: doc.category,
          topicGroup: resolveTopicGroup(doc),
          cropTypes: [...doc.cropTypes],
          relevanceScore: Number(Math.min(1, score / Math.max(maxSafetyScore, 6)).toFixed(2)),
          verified: doc.verified,
        };
      });

      this.logger.log(
        `[KB-SAFETY-CROSS-CROP] komoditas=${detectedCommodity.code} matched=${safetyItems.length} (panduan keselamatan umum FAO)`,
      );

      return {
        query: input.query,
        count: safetyItems.length,
        items: safetyItems,
        disclaimer: `Informasi di atas adalah panduan umum keselamatan aplikasi pestisida lintas komoditas (FAO) — BUKAN panduan budidaya, diagnosis penyakit, maupun dosis spesifik untuk ${detectedCommodity.labelId}. Basis pengetahuan khusus ${detectedCommodity.labelId} saat ini BELUM tersedia (status: dalam pengembangan). Jangan mengarang diagnosis atau dosis spesifik; selalu rujuk label produk resmi dan penyuluh terkait.`,
      };
    }

    const scored = this.corpus
      .map((doc) => ({
        doc,
        score: this.scoreDocument(doc, queryNorm, tokens, effectiveCropType),
      }))
      .filter((entry) => entry.score >= 3)
      .sort((a, b) => b.score - a.score)
      .slice(0, topK);

    const maxScore = scored[0]?.score ?? 1;
    const curatedItems: KnowledgeChunkItem[] = scored.map(({ doc, score }) => {
      const baseSource = doc.authors
        ? `${doc.authors} — ${doc.institution}`
        : doc.institution;
      return {
        id: doc.id,
        title: doc.title,
        sourceName: doc.publicationYear
          ? `${baseSource} (${doc.publicationYear})`
          : baseSource,
        sourceUrl: doc.sourceUrl,
        excerpt: `${doc.excerpt} ${doc.content}`,
        category: doc.category,
        topicGroup: resolveTopicGroup(doc),
        cropTypes: [...doc.cropTypes],
        relevanceScore: Number(Math.min(1, score / Math.max(maxScore, 6)).toFixed(2)),
        verified: doc.verified,
      };
    });

    // Facade delegasi ke KnowledgeBaseService milik Arya (32 entri citrus-knowledge.json).
    // Hanya dipanggil bila komoditas didukung dataset Arya agar tidak membocorkan referensi jeruk
    // ke komoditas lain yang belum memiliki korpus terkurasi.
    let aryaItems: KnowledgeChunkItem[] = [];
    if (this.aryaKnowledgeBase && effectiveCropType) {
      const supportedByArya = this.aryaKnowledgeBase
        .getDatasetInfo()
        .supportedCrops.map((c) => c.toUpperCase());
      if (supportedByArya.includes(effectiveCropType.toUpperCase())) {
        const aryaResult = this.aryaKnowledgeBase.retrieve_agricultural_knowledge({
          query: input.query,
          cropType: effectiveCropType,
          limit: topK,
        });
        if (aryaResult.found && aryaResult.results.length > 0) {
          const maxAryaScore = aryaResult.results[0]?.score ?? 1;
          aryaItems = aryaResult.results.map((hit) =>
            toKnowledgeChunkFromAryaHit(hit, maxAryaScore),
          );
        }
      }
    }

    // Gabungkan & deduplikasi berdasarkan sourceUrl (normalisasi) dan id dokumen
    const seenUrls = new Set<string>();
    const seenIds = new Set<string>();
    const merged: KnowledgeChunkItem[] = [];
    const pushUnique = (item: KnowledgeChunkItem) => {
      const normUrl = normalizeDedupUrl(item.sourceUrl);
      if (seenIds.has(item.id)) return;
      if (normUrl && seenUrls.has(normUrl)) return;
      seenIds.add(item.id);
      if (normUrl) seenUrls.add(normUrl);
      merged.push(item);
    };

    for (const item of [...curatedItems, ...aryaItems].sort(
      (a, b) => (b.relevanceScore ?? 0) - (a.relevanceScore ?? 0),
    )) {
      pushUnique(item);
    }

    const items = merged.slice(0, topK);

    this.logger.log(
      `[KB-RETRIEVE] query="${queryNorm.slice(0, 80)}" crop=${input.cropType ?? 'ALL'} curated=${curatedItems.length} arya=${aryaItems.length} returned=${items.length}`,
    );

    if (items.length === 0) {
      return {
        query: input.query,
        count: 0,
        items: [],
        disclaimer: detectedCommodity
          ? `Belum ditemukan referensi terverifikasi untuk komoditas ${detectedCommodity.labelId} yang sesuai dengan pertanyaan ini. Sampaikan dengan jujur bahwa bukti referensi belum tersedia dan jangan mengarang sumber maupun diagnosis.`
          : 'Komoditas perkebunan belum jelas atau referensi terverifikasi belum ditemukan. Tanyakan jenis komoditas perkebunan pengguna bila diperlukan, dan jangan mengarang sumber maupun diagnosis.',
      };
    }

    const commodityNote = !detectedCommodity
      ? ' Komoditas perkebunan belum disebutkan secara eksplisit; pastikan menanyakan jenis tanaman jika gejala bisa berbeda antar komoditas.'
      : '';

    return {
      query: input.query,
      count: items.length,
      items,
      disclaimer:
        `Gunakan informasi di atas secara natural untuk memastikan akurasi jawaban dan langkah penanganan.${commodityNote} Tampilkan bagian **Sumber referensi** beserta tautan URL asli HANYA jika pengguna memintanya. Jangan mengarang nama dokumen, tahun publikasi, atau tautan di luar hasil ini, dan jangan menyatakan diagnosis pasti tanpa pemeriksaan lapangan/laboratorium.`,
    };
  }
}

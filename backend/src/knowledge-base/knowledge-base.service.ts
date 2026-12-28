import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import type { CropType } from '../common/domain.enums';
import type {
  KnowledgeBaseDataset,
  KnowledgeBaseDocument,
  KnowledgeSourceSummary,
  RetrieveKnowledgeInput,
  RetrieveKnowledgeResult,
  RetrievedKnowledgeHit,
} from './knowledge-base.types';

const STOP_WORDS = new Set([
  'dan',
  'atau',
  'yang',
  'di',
  'ke',
  'dari',
  'pada',
  'untuk',
  'dengan',
  'adalah',
  'ini',
  'itu',
  'juga',
  'ada',
  'tidak',
  'bukan',
  'akan',
  'bisa',
  'dapat',
  'saya',
  'kami',
  'kita',
  'apa',
  'bagaimana',
  'seperti',
  'karena',
  'saat',
  'oleh',
  'sebuah',
  'tanpa',
  'tampak',
  'terlihat',
  'gejala',
  'indikasi',
  'serangan',
  'penyakit',
  'hama',
  'gangguan',
  'kondisi',
  'tanaman',
  'sehat',
  'normal',
  'baik',
  'utuh',
  'signifikan',
  'foto',
  'sampel',
  'jeruk',
  'citrus',
  'daun',
  'buah',
  'hijau',
  'warna',
  'permukaan',
  'bagian',
  'segar',
  'cerah',
  'rapi',
  'subur',
  'berkembang',
  'umum',
  'struktur',
  'berwarna',
  'sekitar',
  'dalam',
  'tinggi',
  'area',
  'menimbulkan',
  'adanya',
  'tersebut',
  'terjadi',
  'sangat',
  'lain',
  'atau',
  'yaitu',
  'sebagai',
  'the',
  'and',
  'for',
  'with',
  'from',
  'that',
  'this',
  'are',
  'was',
  'were',
  'into',
  'over',
]);

// Generic descriptive/plant-part/color tokens that should still contribute to normal
// field scoring, but should NOT receive the strong exact-disease-name bonus in `input.issue`.
const GENERIC_ISSUE_TOKENS = new Set([
  'bercak',
  'busuk',
  'luka',
  'bakar',
  'kulit',
  'batang',
  'cabang',
  'akar',
  'ranting',
  'pohon',
  'bibit',
  'kecil',
  'besar',
  'cokelat',
  'coklat',
  'hitam',
  'kuning',
  'merah',
  'putih',
  'oranye',
  'kehitaman',
  'kemerahan',
  'melingkar',
  'cekung',
  'jamur',
  'bakteri',
  'virus',
  'infeksi',
  'patogen',
  'spot',
  'rot',
  'mold',
  'disease',
  'disorder',
  'mineral',
  'common',
  'asiatic',
  'oriental',
  'california',
  'brown',
  'black',
  'green',
  'yellow',
  'white',
  'orange',
  'red',
  'leaf',
  'leaves',
  'fruit',
  'root',
  'bark',
  'matahari',
  'udara',
  'tinggi',
  'basah',
  'kering',
]);

const DEFAULT_LIMIT = 3;
const MAX_LIMIT = 10;
const MIN_RELEVANCE_SCORE = 1.5;

const FIELD_WEIGHTS = {
  issueName: 5,
  scientificName: 5,
  title: 4,
  keywords: 4,
  symptoms: 3.5,
  environmentalFactors: 2.5,
  managementRecommendations: 2,
  topic: 2,
  summary: 1.5,
} as const;

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenize(value: string): string[] {
  const normalized = normalizeText(value);
  if (!normalized) return [];
  const rawTokens = normalized.split(' ').filter((token) => token.length >= 2);
  return [...new Set(rawTokens.filter((token) => !STOP_WORDS.has(token)))];
}

function scoreField(text: string, tokens: string[], weight: number): { score: number; matched: string[] } {
  if (!text || tokens.length === 0) return { score: 0, matched: [] };
  const normalized = normalizeText(text);
  const words = new Set(normalized.split(' '));
  let score = 0;
  const matched: string[] = [];

  for (const token of tokens) {
    if (words.has(token)) {
      score += weight;
      matched.push(token);
    } else if (token.length >= 4 && normalized.includes(token)) {
      // Partial substring match (e.g., "menggulung" vs "gulung", "phytophthora")
      score += weight * 0.6;
      matched.push(token);
    }
  }
  return { score, matched };
}

export function loadKnowledgeBaseDataset(
  candidates: string[],
  isProduction: boolean,
  logger?: Logger,
): KnowledgeBaseDataset {
  const resolvedPath = candidates.find((candidate) => fs.existsSync(candidate));
  if (!resolvedPath) {
    const message =
      'File citrus-knowledge.json tidak ditemukan pada bundle runtime. Pastikan includeFiles di backend/vercel.json dan assets di nest-cli.json aktif.';
    if (isProduction) {
      logger?.error(message);
      throw new Error(message);
    }
    logger?.warn(
      'File citrus-knowledge.json tidak ditemukan. Retrieval akan mengembalikan hasil kosong secara jujur.',
    );
    return {
      version: '0.0.0',
      updatedAt: new Date().toISOString().slice(0, 10),
      defaultFocusCrop: 'CITRUS',
      supportedCrops: [],
      disclaimer: 'Dataset knowledge base lokal belum tersedia.',
      entries: [],
    };
  }

  const raw = fs.readFileSync(resolvedPath, 'utf-8');
  const parsed = JSON.parse(raw) as KnowledgeBaseDataset;
  if (!Array.isArray(parsed.entries) || parsed.entries.length === 0) {
    const message =
      'Dataset citrus-knowledge.json termuat tetapi kosong (0 entries).';
    if (isProduction) {
      logger?.error(message);
      throw new Error(message);
    }
    logger?.warn(message);
  }
  return parsed;
}

@Injectable()
export class KnowledgeBaseService {
  private readonly logger = new Logger(KnowledgeBaseService.name);
  private readonly dataset: KnowledgeBaseDataset;

  constructor() {
    this.dataset = this.loadDataset();
  }

  private loadDataset(): KnowledgeBaseDataset {
    const candidates = [
      path.join(__dirname, 'data', 'citrus-knowledge.json'),
      path.join(process.cwd(), 'src', 'knowledge-base', 'data', 'citrus-knowledge.json'),
      path.join(process.cwd(), 'backend', 'src', 'knowledge-base', 'data', 'citrus-knowledge.json'),
      path.join(process.cwd(), 'dist', 'knowledge-base', 'data', 'citrus-knowledge.json'),
    ];
    return loadKnowledgeBaseDataset(
      candidates,
      process.env.NODE_ENV === 'production',
      this.logger,
    );
  }

  getDatasetInfo() {
    return {
      version: this.dataset.version,
      updatedAt: this.dataset.updatedAt,
      defaultFocusCrop: this.dataset.defaultFocusCrop,
      supportedCrops: this.dataset.supportedCrops,
      totalEntries: this.dataset.entries.length,
      disclaimer: this.dataset.disclaimer,
    };
  }

  listEntries(cropType?: CropType): KnowledgeBaseDocument[] {
    if (!cropType) {
      return [...this.dataset.entries];
    }
    return this.dataset.entries.filter((entry) => entry.cropTypes.includes(cropType));
  }

  getEntryById(id: string): KnowledgeBaseDocument {
    const found = this.dataset.entries.find((entry) => entry.id === id);
    if (!found) {
      throw new NotFoundException(`Dokumen knowledge base "${id}" tidak ditemukan.`);
    }
    return found;
  }

  getSourcesSummary(): {
    dataset: ReturnType<KnowledgeBaseService['getDatasetInfo']>;
    sources: KnowledgeSourceSummary[];
  } {
    const map = new Map<string, KnowledgeSourceSummary>();
    for (const entry of this.dataset.entries) {
      const existing = map.get(entry.source);
      if (existing) {
        existing.documentCount += 1;
        if (!existing.urls.includes(entry.url)) {
          existing.urls.push(entry.url);
        }
      } else {
        map.set(entry.source, {
          source: entry.source,
          documentCount: 1,
          urls: [entry.url],
          accessStatus: 'VERIFIED_HTTP_200',
          licenseAndAccess: entry.licenseAndAccess,
          accessedAt: entry.accessedAt,
        });
      }
    }
    return {
      dataset: this.getDatasetInfo(),
      sources: [...map.values()],
    };
  }

  /**
   * Kontrak utama untuk orchestrator Putra & layanan Yosef.
   * Nama alias mengikuti pembagian tugas (`retrieve_agricultural_knowledge`).
   */
  retrieve_agricultural_knowledge(input: RetrieveKnowledgeInput): RetrieveKnowledgeResult {
    return this.retrieveKnowledge(input);
  }

  retrieveKnowledge(input: RetrieveKnowledgeInput): RetrieveKnowledgeResult {
    const limit = Math.min(MAX_LIMIT, Math.max(1, Math.floor(input.limit ?? DEFAULT_LIMIT)));
    const rawCropType =
      typeof input.cropType === 'string' && input.cropType.trim()
        ? input.cropType.trim().toUpperCase()
        : null;

    const queryParts = [
      input.issue ?? '',
      ...(Array.isArray(input.symptoms) ? input.symptoms : []),
      input.environment ?? '',
      input.query ?? '',
    ]
      .map((part) => part.trim())
      .filter(Boolean);

    const queryUsed = queryParts.join(' | ');
    const queryTokens = tokenize(queryParts.join(' '));
    const issueNormalized = normalizeText(input.issue ?? '');
    const normalizedCombined = normalizeText(queryParts.join(' '));

    // Check crop coverage honestly
    if (
      rawCropType &&
      rawCropType !== 'OTHER' &&
      rawCropType !== 'UNKNOWN' &&
      !this.dataset.supportedCrops.includes(rawCropType as CropType)
    ) {
      return {
        found: false,
        queryUsed,
        cropTypeFilter: rawCropType,
        totalMatched: 0,
        returnedCount: 0,
        knowledgeBaseVersion: this.dataset.version,
        results: [],
        limitationMessage: `Referensi lokal saat ini baru mencakup tanaman ${this.dataset.supportedCrops.join(', ') || '-'}. Belum ada referensi terverifikasi untuk ${rawCropType}; jangan mengarang referensi, kutipan, atau dosis.`,
      };
    }

    const candidates = this.dataset.entries.filter((entry) => {
      if (
        rawCropType &&
        rawCropType !== 'OTHER' &&
        rawCropType !== 'UNKNOWN' &&
        !entry.cropTypes.includes(rawCropType as CropType)
      ) {
        return false;
      }
      if (input.topic && entry.topic !== input.topic) {
        return false;
      }
      return true;
    });

    if (queryTokens.length === 0) {
      // No specific text query provided
      if (input.topic && candidates.length > 0) {
        const sliced = candidates.slice(0, limit).map((entry) => this.toHit(entry, 1, []));
        return {
          found: true,
          queryUsed: `topic:${input.topic}`,
          cropTypeFilter: rawCropType,
          totalMatched: candidates.length,
          returnedCount: sliced.length,
          knowledgeBaseVersion: this.dataset.version,
          results: sliced,
          limitationMessage: null,
        };
      }

      return {
        found: false,
        queryUsed,
        cropTypeFilter: rawCropType,
        totalMatched: 0,
        returnedCount: 0,
        knowledgeBaseVersion: this.dataset.version,
        results: [],
        limitationMessage:
          'Kata kunci, gejala, atau nama masalah belum diberikan sehingga pencarian referensi tidak dijalankan.',
      };
    }

    const scored: RetrievedKnowledgeHit[] = [];
    for (const entry of candidates) {
      const checks = [
        scoreField(entry.issueName, queryTokens, FIELD_WEIGHTS.issueName),
        scoreField(entry.scientificName ?? '', queryTokens, FIELD_WEIGHTS.scientificName),
        scoreField(entry.title, queryTokens, FIELD_WEIGHTS.title),
        scoreField(entry.keywords.join(' '), queryTokens, FIELD_WEIGHTS.keywords),
        scoreField(entry.symptoms.join(' '), queryTokens, FIELD_WEIGHTS.symptoms),
        scoreField(
          entry.environmentalFactors.join(' '),
          queryTokens,
          FIELD_WEIGHTS.environmentalFactors,
        ),
        scoreField(
          entry.managementRecommendations.join(' '),
          queryTokens,
          FIELD_WEIGHTS.managementRecommendations,
        ),
        scoreField(entry.topic, queryTokens, FIELD_WEIGHTS.topic),
        scoreField(entry.summary, queryTokens, FIELD_WEIGHTS.summary),
      ];

      let score = checks.reduce((sum, item) => sum + item.score, 0);
      const matchedSet = new Set<string>();
      for (const item of checks) {
        for (const token of item.matched) {
          matchedSet.add(token);
        }
      }

      // Bonus for exact multi-word keyword phrase match (strong domain signal)
      for (const keyword of entry.keywords) {
        const normKw = normalizeText(keyword);
        if (normKw.includes(' ') && normalizedCombined.includes(normKw)) {
          score += 5;
          matchedSet.add(keyword);
          // Extra priority when the exact issue phrase appears inside `input.issue`
          if (issueNormalized && issueNormalized.includes(normKw)) {
            score += 22;
          }
        }
      }

      // Bonus if issue name matches directly
      const normIssue = normalizeText(entry.issueName);
      if (normIssue && normalizedCombined.includes(normIssue)) {
        score += 6;
        if (issueNormalized && issueNormalized.includes(normIssue)) {
          score += 18;
        }
      }

      // Extra priority when a distinctive disease/pest/scientific name appears in `input.issue`
      if (issueNormalized) {
        const issueTokens = new Set(tokenize(issueNormalized));
        const primaryTitleTokens = tokenize(`${entry.issueName} ${entry.scientificName ?? ''}`);
        for (const t of primaryTitleTokens) {
          if (
            t.length >= 4 &&
            issueTokens.has(t) &&
            !STOP_WORDS.has(t) &&
            !GENERIC_ISSUE_TOKENS.has(t)
          ) {
            score += 22;
            matchedSet.add(t);
          }
        }
      }

      if (score >= MIN_RELEVANCE_SCORE && matchedSet.size > 0) {
        scored.push(this.toHit(entry, Number(score.toFixed(2)), [...matchedSet]));
      }
    }

    scored.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
    const sliced = scored.slice(0, limit);

    if (sliced.length === 0) {
      return {
        found: false,
        queryUsed,
        cropTypeFilter: rawCropType,
        totalMatched: 0,
        returnedCount: 0,
        knowledgeBaseVersion: this.dataset.version,
        results: [],
        limitationMessage:
          'Referensi lokal terverifikasi tidak ditemukan untuk kata kunci/gejala tersebut. Sampaikan keterbatasan ini dan jangan mengarang referensi, kutipan, atau dosis.',
      };
    }

    return {
      found: true,
      queryUsed,
      cropTypeFilter: rawCropType,
      totalMatched: scored.length,
      returnedCount: sliced.length,
      knowledgeBaseVersion: this.dataset.version,
      results: sliced,
      limitationMessage: null,
    };
  }

  private toHit(
    entry: KnowledgeBaseDocument,
    score: number,
    matchedTerms: string[],
  ): RetrievedKnowledgeHit {
    return {
      id: entry.id,
      title: entry.title,
      source: entry.source,
      url: entry.url,
      documentId: entry.documentId,
      cropTypes: entry.cropTypes,
      topic: entry.topic,
      issueName: entry.issueName,
      scientificName: entry.scientificName,
      accessedAt: entry.accessedAt,
      lastUpdated: entry.lastUpdated,
      licenseAndAccess: entry.licenseAndAccess,
      summary: entry.summary,
      symptoms: entry.symptoms,
      environmentalFactors: entry.environmentalFactors,
      managementRecommendations: entry.managementRecommendations,
      limitations: entry.limitations,
      score,
      matchedTerms,
    };
  }
}

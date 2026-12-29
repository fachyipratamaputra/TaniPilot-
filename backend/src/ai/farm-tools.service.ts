import { createHash, randomUUID } from 'crypto';
import { Injectable, OnModuleInit } from '@nestjs/common';
import { Type } from '@google/genai';
import type {
  CareRuleType,
  GrowthPhase,
  WeatherCondition,
} from '../database/firestore/entities';
import { TaniPilotDataService } from '../database/repositories/tanipilot-data.service';
import {
  WeatherForecastResult,
  WeatherService,
} from '../weather/weather.service';
import type { ToolSafetyLevel } from './contracts/external-modules.contracts';
import { ToolRegistryService } from './tools/tool-registry.service';
import type { ToolValidationOutcome } from './tools/tool-registry.types';

type Args = Record<string, unknown>;

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PHASES = ['vegetatif', 'berbunga', 'buah muda', 'tidak diketahui'] as const;
const CARE_RULE_TYPES: readonly CareRuleType[] = ['IRRIGATION', 'FERTILIZATION'];
const WEATHER_CONDITIONS: readonly WeatherCondition[] = [
  'RAIN_EXPECTED',
  'NO_RAIN',
];
const GROWTH_PHASES: readonly GrowthPhase[] = ['VEGETATIVE', 'GENERATIVE'];
const FEEDBACK_TYPES = ['CONFIRM', 'CORRECTION'] as const;

const REFERENCE_IDS: Record<string, string> = {
  greasy_spot: 'citrus-greasy-spot-eppo',
  melanose: 'citrus-melanose-eppo',
  anthracnose: 'citrus-anthracnose-ucipm',
  postbloom_fruit_drop: 'https://ask.ifas.ufl.edu/publication/CG007',
};

const text = (value: unknown, max = 4000) =>
  typeof value === 'string' ? value.trim().slice(0, max) : '';
const hash = (...parts: string[]) =>
  createHash('sha256').update(parts.join('\n')).digest('hex');
const str = (description: string) => ({ type: Type.STRING, description });

function validateUuid(
  args: Args,
  field: string,
  required = false,
): string | undefined {
  const raw = args[field];
  if (raw === undefined || raw === null || raw === '') {
    if (required) {
      throw new Error(`Parameter "${field}" wajib diisi berupa UUID yang valid.`);
    }
    return undefined;
  }
  if (typeof raw !== 'string' || !UUID_REGEX.test(raw.trim())) {
    throw new Error(`Parameter "${field}" harus berupa UUID yang valid.`);
  }
  return raw.trim();
}

function validateText(
  args: Args,
  field: string,
  options: { required?: boolean; maxLength?: number } = {},
): string | undefined {
  const raw = args[field];
  if (raw === undefined || raw === null || raw === '') {
    if (options.required) {
      throw new Error(`Parameter "${field}" wajib diisi.`);
    }
    return undefined;
  }
  if (typeof raw !== 'string') {
    throw new Error(`Parameter "${field}" harus berupa teks.`);
  }
  const trimmed = raw.trim();
  if (options.required && !trimmed) {
    throw new Error(`Parameter "${field}" tidak boleh kosong.`);
  }
  const max = options.maxLength ?? 4000;
  if (trimmed.length > max) {
    throw new Error(`Parameter "${field}" maksimal ${max} karakter.`);
  }
  return trimmed;
}

function validateEnum<T extends string>(
  args: Args,
  field: string,
  allowed: readonly T[],
  required = false,
): T | undefined {
  const raw = args[field];
  if (raw === undefined || raw === null || raw === '') {
    if (required) {
      throw new Error(
        `Parameter "${field}" wajib diisi (${allowed.join(', ')}).`,
      );
    }
    return undefined;
  }
  if (typeof raw !== 'string' || !allowed.includes(raw.trim() as T)) {
    throw new Error(
      `Parameter "${field}" tidak valid. Pilihan: ${allowed.join(', ')}.`,
    );
  }
  return raw.trim() as T;
}

function wrapValidation(
  fn: (args: Args) => Args,
): (args: Args) => ToolValidationOutcome {
  return (args: Args) => {
    try {
      return { ok: true, normalizedArgs: fn(args) };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  };
}

interface DiseaseModelResponse {
  status: string;
  kandidat: Array<{ id: string; [key: string]: unknown }>;
  [key: string]: unknown;
}

/** Tool pengairan/pupuk, prediksi penyakit, dan riwayat rekomendasi. */
@Injectable()
export class FarmToolsService implements OnModuleInit {
  constructor(
    private readonly registry: ToolRegistryService,
    private readonly data: TaniPilotDataService,
    private readonly weather: WeatherService,
  ) {}

  onModuleInit() {
    const orchardId = str('UUID kebun.');
    const blockId = str('Opsional UUID blok kebun.');

    this.register({
      name: 'get_care_rules',
      sourceLabel: 'Aturan Pengairan & Pemupukan',
      description:
        'Mengambil aturan pengairan dan pemupukan dari Firestore (care_rules) sesuai tanaman utama kebun.',
      properties: {
        orchardId,
        type: str('Opsional jenis aturan: IRRIGATION atau FERTILIZATION.'),
        weatherCondition: str(
          'Opsional kondisi cuaca untuk pengairan: RAIN_EXPECTED atau NO_RAIN.',
        ),
        growthPhase: str(
          'Opsional fase tanaman untuk pemupukan: VEGETATIVE atau GENERATIVE.',
        ),
      },
      required: ['orchardId'],
      safetyLevel: 'READ_ONLY',
      validate: wrapValidation((args) => ({
        orchardId: validateUuid(args, 'orchardId', true),
        type: validateEnum(args, 'type', CARE_RULE_TYPES),
        weatherCondition: validateEnum(
          args,
          'weatherCondition',
          WEATHER_CONDITIONS,
        ),
        growthPhase: validateEnum(args, 'growthPhase', GROWTH_PHASES),
      })),
      execute: (owner, args) => this.careRules(owner, args),
    });

    this.register({
      name: 'prediksi_penyakit',
      sourceLabel: 'Model Penyakit Jeruk (LoRA)',
      description:
        'Menyaring kandidat penyakit jeruk dari cuaca kebun (Open-Meteo) dan gejala pengguna. Hasilnya bukan diagnosis pasti dan wajib dikonfirmasi pengguna.',
      properties: {
        orchardId,
        blockId,
        gejala: str(
          'Hanya gejala yang benar-benar disebut pengguna (maksimal 240 karakter). Kosongkan bila tidak ada.',
        ),
        fase: str(`Opsional fase tanaman: ${PHASES.join(', ')}.`),
      },
      required: ['orchardId'],
      safetyLevel: 'READ_ONLY',
      validate: wrapValidation((args) => ({
        orchardId: validateUuid(args, 'orchardId', true),
        blockId: validateUuid(args, 'blockId'),
        gejala: validateText(args, 'gejala', { maxLength: 240 }) ?? '',
        fase: validateEnum(args, 'fase', PHASES) ?? 'tidak diketahui',
      })),
      execute: (owner, args) => this.predict(owner, args),
    });

    this.register({
      name: 'save_recommendation',
      sourceLabel: 'Riwayat Rekomendasi Awal',
      description:
        'Menyimpan rekomendasi awal ke Firestore sebelum meminta konfirmasi/koreksi pengguna.',
      properties: {
        orchardId,
        blockId,
        requestId: str(
          'Opsional ID permintaan unik untuk mencegah duplikasi saat retry.',
        ),
        summary: str('Ringkasan rekomendasi awal.'),
        irrigation: str('Saran pengairan.'),
        fertilization: str('Saran pemupukan.'),
        disease: str('Kandidat penyakit atau status informasi.'),
        gejala: str('Gejala yang disebut pengguna (maksimal 240 karakter).'),
        fase: str(`Opsional fase tanaman: ${PHASES.join(', ')}.`),
      },
      required: ['orchardId', 'summary'],
      safetyLevel: 'WRITE_DATA',
      validate: wrapValidation((args) => ({
        orchardId: validateUuid(args, 'orchardId', true),
        blockId: validateUuid(args, 'blockId'),
        requestId: validateText(args, 'requestId', { maxLength: 200 }),
        summary: validateText(args, 'summary', {
          required: true,
          maxLength: 4000,
        }),
        irrigation: validateText(args, 'irrigation', { maxLength: 4000 }) ?? '',
        fertilization:
          validateText(args, 'fertilization', { maxLength: 4000 }) ?? '',
        disease: validateText(args, 'disease', { maxLength: 4000 }) ?? '',
        gejala: validateText(args, 'gejala', { maxLength: 240 }) ?? '',
        fase: validateEnum(args, 'fase', PHASES) ?? 'tidak diketahui',
      })),
      execute: (owner, args) => this.saveRecommendation(owner, args),
    });

    this.register({
      name: 'finalize_recommendation',
      sourceLabel: 'Riwayat Rekomendasi Akhir',
      description:
        'Memperbarui dan menyimpan rekomendasi akhir HANYA setelah pengguna membalas rekomendasi awal dengan konfirmasi atau koreksi.',
      properties: {
        orchardId,
        sessionId: str(
          'Opsional ID sesi dari save_recommendation agar penilaian ulang mengenai sesi yang tepat.',
        ),
        feedbackId: str('Opsional ID feedback unik untuk retry.'),
        type: str('CONFIRM atau CORRECTION.'),
        userNote: str('Kutipan balasan/koreksi pengguna.'),
        summary: str('Ringkasan rekomendasi akhir.'),
        irrigation: str('Pengairan akhir.'),
        fertilization: str('Pemupukan akhir.'),
        disease: str('Penyakit setelah konfirmasi.'),
      },
      required: ['orchardId', 'type', 'userNote', 'summary'],
      safetyLevel: 'WRITE_DATA',
      validate: wrapValidation((args) => ({
        orchardId: validateUuid(args, 'orchardId', true),
        sessionId: validateText(args, 'sessionId', { maxLength: 200 }),
        feedbackId: validateText(args, 'feedbackId', { maxLength: 200 }),
        type: validateEnum(args, 'type', FEEDBACK_TYPES, true),
        userNote: validateText(args, 'userNote', {
          required: true,
          maxLength: 4000,
        }),
        summary: validateText(args, 'summary', {
          required: true,
          maxLength: 4000,
        }),
        irrigation: validateText(args, 'irrigation', { maxLength: 4000 }) ?? '',
        fertilization:
          validateText(args, 'fertilization', { maxLength: 4000 }) ?? '',
        disease: validateText(args, 'disease', { maxLength: 4000 }) ?? '',
      })),
      execute: (owner, args) => this.finalizeRecommendation(owner, args),
    });
  }

  private register(config: {
    name: string;
    sourceLabel: string;
    description: string;
    properties: Record<string, { type: Type; description: string }>;
    required: string[];
    safetyLevel: ToolSafetyLevel;
    validate: (args: Args) => ToolValidationOutcome;
    execute: (ownerId: string, args: Args) => Promise<unknown>;
  }) {
    this.registry.registerTool({
      name: config.name,
      ownerModule: 'YOSEF',
      integrationStatus: 'INTEGRATED',
      safetyLevel: config.safetyLevel,
      sourceLabel: config.sourceLabel,
      declaration: {
        name: config.name,
        description: config.description,
        parameters: {
          type: Type.OBJECT,
          properties: config.properties,
          required: config.required,
        },
      },
      validate: config.validate,
      execute: config.execute,
    });
  }

  async careRules(ownerId: string, args: Args) {
    const orchardId = text(args.orchardId);
    const orchard = await this.data.getOrchard(ownerId, orchardId);
    const filter: {
      cropType: typeof orchard.primaryCrop;
      type?: CareRuleType;
      weatherCondition?: WeatherCondition;
      growthPhase?: GrowthPhase;
    } = { cropType: orchard.primaryCrop };

    if (CARE_RULE_TYPES.includes(args.type as CareRuleType)) {
      filter.type = args.type as CareRuleType;
    }
    if (WEATHER_CONDITIONS.includes(args.weatherCondition as WeatherCondition)) {
      filter.weatherCondition = args.weatherCondition as WeatherCondition;
    }
    if (GROWTH_PHASES.includes(args.growthPhase as GrowthPhase)) {
      filter.growthPhase = args.growthPhase as GrowthPhase;
    }

    const rules = await this.data.listCareRules(ownerId, filter);
    return {
      query: { collection: 'care_rules', ...filter },
      count: rules.length,
      rules,
    };
  }

  private async callDiseaseModel(
    forecast: WeatherForecastResult,
    primaryCrop: string,
    gejala: string,
    fase: string,
  ): Promise<{
    request: {
      method: 'POST';
      path: '/v1/prediksi-penyakit';
      input: {
        tanaman: 'jeruk';
        suhu_c: number;
        kelembapan_pct: number;
        musim: 'tidak diketahui';
        fase: string;
        gejala: string;
        malam_hangat_lembap_berulang: false;
      };
    };
    result: DiseaseModelResponse;
  }> {
    const base = process.env.TANIPILOT_MODEL_URL;
    if (!base) {
      throw new Error('Model prediksi penyakit belum tersedia.');
    }
    if (primaryCrop !== 'CITRUS') {
      throw new Error('Model ini hanya untuk tanaman jeruk.');
    }
    const suhu = forecast.current?.temperatureC;
    const lembap = forecast.current?.relativeHumidityPct;
    if (suhu == null || lembap == null) {
      throw new Error('Data suhu atau kelembapan kebun tidak tersedia.');
    }
    const normalizedPhase = PHASES.includes(fase as (typeof PHASES)[number])
      ? fase
      : 'tidak diketahui';
    const input = {
      tanaman: 'jeruk' as const,
      suhu_c: suhu,
      kelembapan_pct: lembap,
      musim: 'tidak diketahui' as const,
      fase: normalizedPhase,
      gejala: text(gejala, 240),
      malam_hangat_lembap_berulang: false as const,
    };
    const headers: Record<string, string> = {
      'content-type': 'application/json',
    };
    if (process.env.TANIPILOT_MODEL_TOKEN) {
      headers.authorization = `Bearer ${process.env.TANIPILOT_MODEL_TOKEN}`;
    }
    const response = await fetch(new URL('/v1/prediksi-penyakit', base), {
      method: 'POST',
      headers,
      body: JSON.stringify(input),
      signal: AbortSignal.timeout(30000),
    });
    if (!response.ok) {
      throw new Error(`Layanan model merespons HTTP ${response.status}.`);
    }
    const result = (await response.json()) as DiseaseModelResponse;
    if (!result || !Array.isArray(result.kandidat)) {
      throw new Error('Format jawaban model tidak dikenali.');
    }
    return {
      request: { method: 'POST', path: '/v1/prediksi-penyakit', input },
      result,
    };
  }

  /** Cuaca diambil di server supaya angkanya tidak dikarang AI. */
  async predict(ownerId: string, args: Args) {
    if (!process.env.TANIPILOT_MODEL_URL) {
      throw new Error('Model prediksi penyakit belum tersedia.');
    }
    const orchardId = text(args.orchardId);
    const blockId = text(args.blockId) || undefined;
    const orchard = await this.data.getOrchard(ownerId, orchardId);
    if (orchard.primaryCrop !== 'CITRUS') {
      throw new Error('Model ini hanya untuk tanaman jeruk.');
    }
    const forecast = await this.weather.getForecastForOwner(ownerId, {
      orchardId,
      ...(blockId ? { blockId } : {}),
    });
    return this.callDiseaseModel(
      forecast,
      orchard.primaryCrop,
      text(args.gejala, 240),
      text(args.fase),
    );
  }

  async saveRecommendation(ownerId: string, args: Args) {
    const orchardId = text(args.orchardId);
    const blockId = text(args.blockId) || null;
    const symptom = text(args.gejala, 240);
    const fase = text(args.fase);
    const orchard = await this.data.getOrchard(ownerId, orchardId);
    const weather = await this.weather.getForecastForOwner(ownerId, {
      orchardId,
      ...(blockId ? { blockId } : {}),
    });
    const rules = await this.data.listCareRules(ownerId, {
      cropType: orchard.primaryCrop,
    });

    let diseasePrediction: DiseaseModelResponse | null = null;
    let diseasePredictionStatus: 'ok' | 'skipped' | 'error' = 'skipped';
    let diseasePredictionError: string | undefined;

    if (
      orchard.primaryCrop === 'CITRUS' &&
      process.env.TANIPILOT_MODEL_URL &&
      weather.current?.temperatureC != null &&
      weather.current?.relativeHumidityPct != null
    ) {
      try {
        const predicted = await this.callDiseaseModel(
          weather,
          orchard.primaryCrop,
          symptom,
          fase,
        );
        diseasePrediction = predicted.result;
        diseasePredictionStatus = 'ok';
      } catch (error) {
        diseasePredictionStatus = 'error';
        diseasePredictionError =
          error instanceof Error ? error.message : String(error);
      }
    } else if (orchard.primaryCrop === 'CITRUS' && !process.env.TANIPILOT_MODEL_URL) {
      diseasePredictionError = 'Model prediksi penyakit belum tersedia.';
    }

    const diseaseRefs = (diseasePrediction?.kandidat ?? [])
      .map((candidate) => REFERENCE_IDS[candidate.id])
      .filter(Boolean);
    const referenceIds = [
      ...new Set([...diseaseRefs, ...rules.map((rule) => rule.sourceUrl)]),
    ];
    const recommendation = {
      summary: text(args.summary),
      irrigation: text(args.irrigation),
      fertilization: text(args.fertilization),
      disease: text(args.disease),
    };
    const requestId = text(args.requestId, 200) || randomUUID();

    const { session, replayed } = await this.data.startRecommendation(ownerId, {
      requestId,
      orchardId,
      blockId,
      context: {
        ...(weather.available
          ? { weather: JSON.parse(JSON.stringify(weather)) }
          : {}),
        symptoms: symptom ? [symptom] : [],
        referenceIds,
        careRuleIds: rules.map((rule) => rule.id),
        diseasePrediction: diseasePrediction
          ? JSON.parse(JSON.stringify(diseasePrediction))
          : null,
      },
      recommendation,
      isSimulation: rules.some((rule) => rule.isSimulation),
    });

    return {
      sessionId: session.id,
      status: session.status,
      requestId,
      replayed,
      referenceIds,
      careRuleCount: rules.length,
      diseasePredictionStatus,
      ...(diseasePredictionError ? { diseasePredictionError } : {}),
    };
  }

  async finalizeRecommendation(ownerId: string, args: Args) {
    const note = text(args.userNote);
    if (!note) throw new Error('Balasan pengguna wajib disertakan.');
    const type = args.type === 'CORRECTION' ? 'CORRECTION' : 'CONFIRM';
    if (args.type !== type) {
      throw new Error('type harus CONFIRM atau CORRECTION.');
    }
    const orchardId = text(args.orchardId);
    const requestedSessionId = text(args.sessionId, 200);

    let open;
    if (requestedSessionId) {
      const target = await this.data.getRecommendation(
        ownerId,
        requestedSessionId,
      );
      if (target.orchardId !== orchardId) {
        throw new Error('Sesi rekomendasi tidak berada di kebun tersebut.');
      }
      if (target.status === 'COMPLETED') {
        return {
          sessionId: target.id,
          status: target.status,
          replayed: true,
          feedbackType: target.feedback?.type ?? type,
        };
      }
      open = target;
    } else {
      const sessions = await this.data.listRecommendations(ownerId, orchardId);
      open = sessions.find((session) => session.status !== 'COMPLETED');
    }

    if (!open) {
      throw new Error('Tidak ada rekomendasi yang menunggu konfirmasi.');
    }

    if (!open.feedback) {
      await this.data.submitRecommendationFeedback(ownerId, open.id, {
        feedbackId: text(args.feedbackId, 200) || hash(open.id, type, note),
        type,
        note,
      });
    }

    const { session, replayed } = await this.data.reassessRecommendation(
      ownerId,
      open.id,
      async () => ({
        summary: text(args.summary),
        irrigation: text(args.irrigation),
        fertilization: text(args.fertilization),
        disease: text(args.disease),
      }),
    );

    return {
      sessionId: session.id,
      status: session.status,
      replayed,
      feedbackType: session.feedback?.type ?? type,
    };
  }
}

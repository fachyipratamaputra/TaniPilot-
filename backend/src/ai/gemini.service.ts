import { Content, FunctionDeclaration, GenerateContentResponse, Type } from '@google/genai';
import { Injectable } from '@nestjs/common';
import { AiConfigService } from './ai.config';
import { AiErrorHandler } from './ai-error.handler';
import { GeminiProvider } from './gemini.provider';

export type ImageQualityStatus = 'CLEAR' | 'UNCLEAR' | 'NOT_A_PLANT';
export type ConfidenceLevel = 'LOW' | 'MEDIUM' | 'UNKNOWN';

export interface PlantImageAnalysisOutput {
  imageQuality: ImageQualityStatus;
  needsRetake: boolean;
  retakeGuidance: string | null;
  detectedCropType: string | null;
  needsCropInfo: boolean;
  cropInfoPrompt: string | null;
  visualCondition: string;
  suspectedIssue: string;
  visualSymptoms: string[];
  possibleCauses: string[];
  confidenceLevel: ConfidenceLevel;
  confidenceRationale: string;
  followUpAdvice: string;
  limitations: string;
}

const VALID_IMAGE_QUALITIES = new Set<ImageQualityStatus>(['CLEAR', 'UNCLEAR', 'NOT_A_PLANT']);
const VALID_CONFIDENCE_LEVELS = new Set<ConfidenceLevel>(['LOW', 'MEDIUM', 'UNKNOWN']);

function normalizeStringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string' && Boolean(item.trim())).map((s) => s.trim())
    : [];
}

function normalizeOptionalString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function looksUnclearText(text: string): boolean {
  const lower = text.toLowerCase();
  return (
    lower.includes('buram') ||
    lower.includes('blur') ||
    lower.includes('terlalu gelap') ||
    lower.includes('tidak jelas') ||
    lower.includes('bukan tanaman') ||
    lower.includes('not a plant') ||
    lower.includes('kurang fokus')
  );
}

@Injectable()
export class GeminiService {
  constructor(
    private readonly geminiProvider: GeminiProvider,
    private readonly aiConfig: AiConfigService,
    private readonly errorHandler: AiErrorHandler,
  ) {}

  isConfigured(): boolean {
    return this.geminiProvider.isConfigured();
  }

  getConfigSummary() {
    return this.aiConfig.getRuntimeSummary();
  }

  async generateChatTurn(params: {
    systemInstruction: string;
    contents: Content[];
    functionDeclarations: FunctionDeclaration[];
  }): Promise<GenerateContentResponse> {
    try {
      return await this.geminiProvider.generateContent({
        contents: params.contents,
        config: {
          systemInstruction: params.systemInstruction,
          temperature: 0.25,
          tools:
            params.functionDeclarations.length > 0
              ? [{ functionDeclarations: params.functionDeclarations }]
              : undefined,
        },
      });
    } catch (error) {
      this.errorHandler.handleGeminiError(error, 'GeminiService.generateChatTurn');
    }
  }

  async analyzePlantImage(params: {
    buffer: Buffer;
    mimeType: string;
    cropType: string;
    blockName: string;
    orchardName: string;
    notes?: string;
  }): Promise<{ parsed: PlantImageAnalysisOutput; model: string; rawText: string }> {
    const cropContextKnown = Boolean(
      params.cropType && !['OTHER', 'UNKNOWN', 'UNSPECIFIED'].includes(params.cropType.toUpperCase()),
    );

    const prompt = [
      'Anda adalah asisten agronomi TaniPilot untuk analisis visual awal foto tanaman kebun.',
      `Konteks blok: ${params.orchardName} / ${params.blockName} (Jenis tanaman terdaftar: ${params.cropType || 'TIDAK DIKETAHUI'}).`,
      params.notes ? `Catatan pengelola: ${params.notes}` : '',
      'ATURAN WAJIB:',
      '1. Gunakan bahasa Indonesia yang jelas, objektif, dan hati-hati.',
      '2. Nilai kejelasan foto terlebih dahulu:',
      '   - Jika foto buram, terlalu gelap, terlalu jauh, silau, atau tertutup sehingga gejala tidak terbaca, set imageQuality="UNCLEAR", needsRetake=true, isi retakeGuidance, dan JANGAN menebak penyakit.',
      '   - Jika foto bukan bagian tanaman (mis. benda lain/orang/ruangan), set imageQuality="NOT_A_PLANT", needsRetake=true, isi retakeGuidance, dan JANGAN menyebut penyakit.',
      '   - Jika cukup jelas untuk pengamatan visual awal, set imageQuality="CLEAR" dan needsRetake=false.',
      '3. Jika jenis tanaman tidak diketahui, terdaftar sebagai OTHER/UNKNOWN, atau tidak dapat dipastikan dari foto, set needsCropInfo=true dan isi cropInfoPrompt untuk meminta informasi tambahan dari pengelola.',
      '4. JANGAN memberikan diagnosis pasti hanya dari foto; gunakan bahasa kemungkinan/indikasi awal.',
      '5. JANGAN mengarang angka confidence score atau persentase kepastian. Gunakan confidenceLevel kualitatif saja: "LOW", "MEDIUM", atau "UNKNOWN", disertai confidenceRationale yang jujur.',
      '6. Berikan saran pemeriksaan lapangan lanjutan yang aman tanpa meresepkan dosis bahan kimia.',
      cropContextKnown
        ? `7. Jenis tanaman di blok tercatat sebagai ${params.cropType}; tetap konfirmasi bila foto tidak tampak sesuai.`
        : '7. Jenis tanaman blok belum spesifik; minta konfirmasi jenis tanaman kepada pengelola.',
    ]
      .filter(Boolean)
      .join('\n');

    try {
      const response = await this.geminiProvider.generateContent({
        contents: [
          {
            role: 'user',
            parts: [
              { text: prompt },
              {
                inlineData: {
                  mimeType: params.mimeType,
                  data: params.buffer.toString('base64'),
                },
              },
            ],
          },
        ],
        config: {
          temperature: 0.2,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              imageQuality: {
                type: Type.STRING,
                enum: ['CLEAR', 'UNCLEAR', 'NOT_A_PLANT'],
                description: 'Kejelasan foto untuk pengamatan visual awal tanaman.',
              },
              needsRetake: {
                type: Type.BOOLEAN,
                description: 'True jika pengelola perlu mengambil foto ulang karena buram/gelap/bukan tanaman.',
              },
              retakeGuidance: {
                type: Type.STRING,
                description: 'Instruksi singkat cara foto ulang jika needsRetake true; kosongkan jika foto jelas.',
              },
              detectedCropType: {
                type: Type.STRING,
                description: 'Dugaan jenis tanaman dari foto (mis. CITRUS / jeruk) atau UNKNOWN jika tidak jelas.',
              },
              needsCropInfo: {
                type: Type.BOOLEAN,
                description: 'True jika jenis tanaman belum diketahui atau perlu dikonfirmasi pengelola.',
              },
              cropInfoPrompt: {
                type: Type.STRING,
                description: 'Pertanyaan klarifikasi jenis/varietas/umur tanaman jika needsCropInfo true.',
              },
              visualCondition: {
                type: Type.STRING,
                description: 'Ringkasan kondisi visual umum objek pada foto.',
              },
              suspectedIssue: {
                type: Type.STRING,
                description:
                  'Kemungkinan hama/penyakit/kondisi visual awal (frasa kemungkinan, bukan diagnosis pasti). Jika foto buram/bukan tanaman, nyatakan tidak dapat diidentifikasi.',
              },
              visualSymptoms: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Daftar gejala visual yang tampak pada foto.',
              },
              possibleCauses: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Kemungkinan penyebab yang relevan secara agronomi.',
              },
              confidenceLevel: {
                type: Type.STRING,
                enum: ['LOW', 'MEDIUM', 'UNKNOWN'],
                description: 'Tingkat keyakinan kualitatif (bukan persentase/angka).',
              },
              confidenceRationale: {
                type: Type.STRING,
                description: 'Alasan wajar atas tingkat keyakinan tersebut (kualitas foto, sudut pandang, gejala mirip gangguan lain).',
              },
              followUpAdvice: {
                type: Type.STRING,
                description: 'Saran pemeriksaan lanjutan di lapangan sebelum tindakan kimia.',
              },
              limitations: {
                type: Type.STRING,
                description: 'Keterbatasan analisis foto dan hal yang perlu dicek langsung.',
              },
            },
            required: [
              'imageQuality',
              'needsRetake',
              'visualCondition',
              'suspectedIssue',
              'visualSymptoms',
              'possibleCauses',
              'confidenceLevel',
              'confidenceRationale',
              'followUpAdvice',
              'limitations',
            ],
          },
        },
      });

      const rawText = response.text?.trim() ?? '';
      const parsed = this.parsePlantAnalysisResponse(rawText, cropContextKnown);

      return {
        parsed,
        model: this.aiConfig.getModel(),
        rawText,
      };
    } catch (error) {
      this.errorHandler.handleGeminiError(error, 'GeminiService.analyzePlantImage');
    }
  }

  private parsePlantAnalysisResponse(
    rawText: string,
    cropContextKnown: boolean,
  ): PlantImageAnalysisOutput {
    try {
      const rawJson = JSON.parse(rawText) as Partial<PlantImageAnalysisOutput>;
      const imageQuality: ImageQualityStatus =
        typeof rawJson.imageQuality === 'string' &&
        VALID_IMAGE_QUALITIES.has(rawJson.imageQuality as ImageQualityStatus)
          ? (rawJson.imageQuality as ImageQualityStatus)
          : 'CLEAR';
      const needsRetake = rawJson.needsRetake === true || imageQuality !== 'CLEAR';
      const detectedCropType = normalizeOptionalString(rawJson.detectedCropType);
      const cropUnknown =
        !cropContextKnown ||
        rawJson.needsCropInfo === true ||
        (detectedCropType !== null && detectedCropType.toUpperCase() === 'UNKNOWN');

      const confidenceLevel: ConfidenceLevel = needsRetake
        ? 'UNKNOWN'
        : typeof rawJson.confidenceLevel === 'string' &&
            VALID_CONFIDENCE_LEVELS.has(rawJson.confidenceLevel as ConfidenceLevel)
          ? (rawJson.confidenceLevel as ConfidenceLevel)
          : 'LOW';

      const retakeGuidance = needsRetake
        ? normalizeOptionalString(rawJson.retakeGuidance) ??
          (imageQuality === 'NOT_A_PLANT'
            ? 'Unggah ulang foto bagian tanaman yang jelas (daun, tunas, batang, atau buah).'
            : 'Foto belum cukup jelas. Ambil foto ulang dari jarak lebih dekat dengan pencahayaan merata dan fokus tajam pada bagian tanaman.')
        : null;

      const needsCropInfo = !needsRetake && cropUnknown;
      const cropInfoPrompt = needsCropInfo
        ? normalizeOptionalString(rawJson.cropInfoPrompt) ??
          'Mohon konfirmasi jenis tanaman, varietas, dan perkiraan umur pohon agar referensi yang dicari lebih tepat.'
        : null;

      const defaultSuspectedIssue = needsRetake
        ? imageQuality === 'NOT_A_PLANT'
          ? 'Objek pada foto tidak tampak sebagai bagian tanaman'
          : 'Foto belum cukup jelas untuk mengidentifikasi kemungkinan masalah'
        : 'Kemungkinan gangguan visual belum dapat dipastikan dari foto ini';

      return {
        imageQuality,
        needsRetake,
        retakeGuidance,
        detectedCropType,
        needsCropInfo,
        cropInfoPrompt,
        visualCondition:
          normalizeOptionalString(rawJson.visualCondition) ??
          (needsRetake
            ? 'Kondisi visual tanaman belum dapat dinilai secara andal dari foto ini.'
            : 'Kondisi visual awal tanaman teramati namun memerlukan pemeriksaan langsung.'),
        suspectedIssue: normalizeOptionalString(rawJson.suspectedIssue) ?? defaultSuspectedIssue,
        visualSymptoms: needsRetake ? [] : normalizeStringArray(rawJson.visualSymptoms),
        possibleCauses: needsRetake ? [] : normalizeStringArray(rawJson.possibleCauses),
        confidenceLevel,
        confidenceRationale:
          normalizeOptionalString(rawJson.confidenceRationale) ??
          (needsRetake
            ? 'Kualitas gambar atau objek foto belum memenuhi syarat untuk analisis visual awal.'
            : 'Analisis berbasis satu foto bersifat indikasi visual awal dan beberapa gejala dapat mirip antar-gangguan.'),
        followUpAdvice:
          normalizeOptionalString(rawJson.followUpAdvice) ??
          (needsRetake
            ? retakeGuidance ?? 'Silakan unggah foto ulang yang lebih jelas dan fokus.'
            : 'Lakukan pemeriksaan langsung pada daun, ranting, dan pangkal batang di blok terkait.'),
        limitations:
          normalizeOptionalString(rawJson.limitations) ??
          'Hasil analisis foto bersifat indikasi visual awal, bukan diagnosis laboratorium atau keputusan akhir.',
      };
    } catch {
      const unclear = looksUnclearText(rawText);
      const needsCropInfo = !unclear && !cropContextKnown;
      return {
        imageQuality: unclear ? 'UNCLEAR' : 'CLEAR',
        needsRetake: unclear,
        retakeGuidance: unclear
          ? 'Foto belum cukup jelas untuk dinilai. Ambil ulang foto dengan pencahayaan baik, fokus tajam, dan jarak dekat pada bagian tanaman.'
          : null,
        detectedCropType: null,
        needsCropInfo,
        cropInfoPrompt: needsCropInfo
          ? 'Mohon konfirmasi jenis tanaman, varietas, dan umur pohon.'
          : null,
        visualCondition: unclear
          ? 'Kondisi visual tanaman belum dapat dinilai dari foto ini.'
          : 'Hasil analisis awal diterima dalam format teks bebas.',
        suspectedIssue: unclear
          ? 'Foto belum cukup jelas untuk analisis awal (format teks bebas)'
          : 'Indikasi visual awal (format teks bebas)',
        visualSymptoms: [],
        possibleCauses: [],
        confidenceLevel: unclear ? 'UNKNOWN' : 'LOW',
        confidenceRationale:
          'Respons model tidak berbentuk JSON terstruktur; tingkat keyakinan diturunkan secara konservatif.',
        followUpAdvice:
          rawText || 'Lakukan pemeriksaan langsung di lapangan atau unggah foto yang lebih fokus.',
        limitations:
          'Respons tidak berbentuk JSON terstruktur; tetap perlakukan sebagai indikasi awal.',
      };
    }
  }
}

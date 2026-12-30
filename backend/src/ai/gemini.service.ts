import {
  Content,
  FunctionCallingConfigMode,
  FunctionDeclaration,
  GenerateContentResponse,
  Type,
} from '@google/genai';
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
    const { response } = await this.generateChatTurnWithMeta(params);
    return response;
  }

  async generateChatTurnWithMeta(params: {
    systemInstruction: string;
    contents: Content[];
    functionDeclarations: FunctionDeclaration[];
  }): Promise<{ response: GenerateContentResponse; model: string }> {
    try {
      const hasTools = params.functionDeclarations.length > 0;
      const requestParams = {
        contents: params.contents,
        config: {
          systemInstruction: params.systemInstruction,
          temperature: 0.25,
          tools: hasTools ? [{ functionDeclarations: params.functionDeclarations }] : undefined,
          toolConfig: hasTools
            ? {
                functionCallingConfig: {
                  mode: FunctionCallingConfigMode.AUTO,
                },
              }
            : undefined,
        },
      };

      if (typeof this.geminiProvider.generateContentWithMeta === 'function') {
        return await this.geminiProvider.generateContentWithMeta(requestParams);
      }

      const response = await this.geminiProvider.generateContent(requestParams);
      return { response, model: this.aiConfig.getModel() };
    } catch (error) {
      this.errorHandler.handleGeminiError(error, 'GeminiService.generateChatTurn');
    }
  }

  async analyzePlantImage(params: {
    buffer: Buffer;
    mimeType: string;
    cropType?: string;
    blockName?: string;
    orchardName?: string;
    notes?: string;
  }): Promise<{ parsed: PlantImageAnalysisOutput; model: string; rawText: string }> {
    const cropContextKnown = Boolean(
      params.cropType &&
        !['OTHER', 'UNKNOWN', 'UNSPECIFIED'].includes(params.cropType.trim().toUpperCase()),
    );

    const contextLine =
      params.blockName || params.orchardName || params.cropType
        ? `Konteks kebun/blok: ${[params.orchardName, params.blockName].filter(Boolean).join(' / ') || 'tidak ditentukan'}${params.cropType ? ` (Komoditas perkebunan tercatat: ${params.cropType})` : ' (Jenis tanaman tercatat: TIDAK DIKETAHUI)'}.`
        : 'Konteks kebun/blok: tidak dilampirkan (foto tanaman perkebunan multi-komoditas). Identifikasi jenis komoditas perkebunan hanya jika tampak jelas; jika tidak jelas, set detectedCropType="UNKNOWN", needsCropInfo=true, dan minta pengelola mengonfirmasi komoditasnya.';

    const prompt = [
      'Anda adalah asisten agronomi TaniPilot untuk analisis visual awal foto tanaman PERKEBUNAN MULTI-KOMODITAS (dapat mencakup kelapa sawit, karet, kopi, kakao, teh, kelapa, tebu, jeruk, mangga, jambu kristal, atau komoditas perkebunan lain yang dikenali model).',
      contextLine,
      params.notes ? `Catatan pengelola: ${params.notes}` : '',
      'ATURAN WAJIB:',
      '1. Gunakan bahasa Indonesia yang jelas, objektif, profesional, dan hati-hati tanpa jargon teknis internal.',
      '2. Nilai kejelasan foto terlebih dahulu:',
      '   - Jika foto buram, terlalu gelap, terlalu jauh, silau, atau tertutup sehingga gejala tidak terbaca, set imageQuality="UNCLEAR", needsRetake=true, isi retakeGuidance, dan JANGAN menebak penyakit.',
      '   - Jika foto bukan bagian tanaman (mis. benda lain/orang/ruangan), set imageQuality="NOT_A_PLANT", needsRetake=true, isi retakeGuidance, dan JANGAN menyebut penyakit.',
      '   - Jika cukup jelas untuk pengamatan visual awal, set imageQuality="CLEAR" dan needsRetake=false.',
      '3. Jangan berasumsi foto selalu tanaman jeruk; sesuaikan pengamatan dengan komoditas yang tampak atau tercatat. Jika jenis tanaman tidak diketahui, terdaftar sebagai OTHER/UNKNOWN, atau tidak dapat dipastikan dari foto, set detectedCropType="UNKNOWN", needsCropInfo=true, dan isi cropInfoPrompt untuk meminta informasi tambahan (jenis, varietas, dan perkiraan umur tanaman) dari pengelola.',
      '3a. Kode komoditas yang dapat dikembalikan mencakup CITRUS, MANGO, BANANA, GUAVA, serta komoditas lain yang tampak jelas; CRYSTAL_GUAVA hanya alias data lama untuk GUAVA.',
      '4. Pisahkan secara tegas temuan visual (apa yang benar-benar tampak pada foto) dari kemungkinan penyebab. JANGAN menyatakan kekurangan unsur hara tertentu, penyakit tertentu, atau diagnosis hama sebagai fakta pasti hanya dari foto.',
      '5. DILARANG menggunakan istilah "Kesimpulan Sementara", "Kesimpulan Awal", atau "Diagnosis Pasti".',
      '6. JANGAN mengarang angka confidence score atau persentase kepastian. Gunakan confidenceLevel kualitatif saja: "LOW", "MEDIUM", atau "UNKNOWN", disertai confidenceRationale yang jujur.',
      '7. Jika tanaman tampak sehat tanpa gejala hama/penyakit yang signifikan, sampaikan secara jujur bahwa tidak tampak gejala penyakit atau hama yang signifikan dan jangan memaksakan dugaan penyakit.',
      '8. Model multimodal generik ini tidak tervalidasi atau dilatih khusus untuk semua kelas komoditas; jangan mengklaim kelas terlatih. Jika komoditas belum didukung dengan referensi memadai, jelaskan keterbatasan tersebut secara jujur tanpa mengarang diagnosis.',
      '9. Berikan saran pemeriksaan lapangan lanjutan yang konkret dan aman sesuai komoditas terkait tanpa meresepkan dosis bahan kimia.',
      '10. JANGAN menawarkan pengecekan stok/inventaris atau pembuatan draft rencana kerja/pemupukan.',
      cropContextKnown
        ? `11. Jenis tanaman di blok tercatat sebagai ${params.cropType}; tetap konfirmasi bila foto tidak tampak sesuai.`
        : '11. Jenis tanaman belum spesifik atau belum dilampirkan; minta konfirmasi jenis tanaman kepada pengelola.',
    ]
      .filter(Boolean)
      .join('\n');

    try {
      const requestParams = {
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
                description:
                  'Dugaan jenis komoditas dari foto (mis. CITRUS, MANGO, BANANA, GUAVA, OIL_PALM, RUBBER, COFFEE, COCOA, TEA, COCONUT, SUGARCANE) atau UNKNOWN jika tidak jelas. CRYSTAL_GUAVA adalah alias data lama untuk GUAVA.',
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
      };

      const { response, model } =
        typeof this.geminiProvider.generateContentWithMeta === 'function'
          ? await this.geminiProvider.generateContentWithMeta(requestParams)
          : {
              response: await this.geminiProvider.generateContent(requestParams),
              model: this.aiConfig.getModel(),
            };

      const rawText = response.text?.trim() ?? '';
      const parsed = this.parsePlantAnalysisResponse(rawText, cropContextKnown);

      return {
        parsed,
        model,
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
            : 'Lakukan pemeriksaan langsung pada daun, ranting, dan pangkal batang tanaman.'),
        limitations:
          normalizeOptionalString(rawJson.limitations) ??
          'Hasil analisis foto bersifat indikasi visual awal, bukan diagnosis laboratorium atau keputusan akhir.',
      };
    } catch {
      const lower = rawText.toLowerCase();
      const notPlant =
        lower.includes('bukan tanaman') ||
        lower.includes('bukan bagian tanaman') ||
        lower.includes('not a plant');
      const unclear = notPlant || looksUnclearText(rawText);
      const imageQuality: ImageQualityStatus = notPlant
        ? 'NOT_A_PLANT'
        : unclear
          ? 'UNCLEAR'
          : 'CLEAR';
      const needsCropInfo = !unclear && !cropContextKnown;
      const retakeGuidance = notPlant
        ? 'Unggah ulang foto bagian tanaman yang jelas (daun, tunas, batang, atau buah).'
        : unclear
          ? 'Foto belum cukup jelas untuk dinilai. Ambil ulang foto dengan pencahayaan baik, fokus tajam, dan jarak dekat pada bagian tanaman.'
          : null;
      return {
        imageQuality,
        needsRetake: unclear,
        retakeGuidance,
        detectedCropType: null,
        needsCropInfo,
        cropInfoPrompt: needsCropInfo
          ? 'Mohon konfirmasi jenis tanaman, varietas, dan perkiraan umur pohon.'
          : null,
        visualCondition: notPlant
          ? 'Objek pada foto tidak tampak sebagai bagian tanaman.'
          : unclear
            ? 'Kondisi visual tanaman belum dapat dinilai dari foto ini.'
            : 'Hasil analisis awal diterima dalam format teks bebas.',
        suspectedIssue: notPlant
          ? 'Objek pada foto tidak tampak sebagai bagian tanaman'
          : unclear
            ? 'Foto belum cukup jelas untuk analisis awal (format teks bebas)'
            : 'Indikasi visual awal (format teks bebas)',
        visualSymptoms: [],
        possibleCauses: [],
        confidenceLevel: unclear ? 'UNKNOWN' : 'LOW',
        confidenceRationale:
          'Respons model tidak berbentuk JSON terstruktur; tingkat keyakinan diturunkan secara konservatif.',
        followUpAdvice:
          rawText || retakeGuidance || 'Lakukan pemeriksaan langsung di lapangan atau unggah foto yang lebih fokus.',
        limitations:
          'Respons tidak berbentuk JSON terstruktur; tetap perlakukan sebagai indikasi awal.',
      };
    }
  }
}

import { Content, FunctionDeclaration, GenerateContentResponse, Type } from '@google/genai';
import { Injectable } from '@nestjs/common';
import { AiConfigService } from './ai.config';
import { AiErrorHandler } from './ai-error.handler';
import { GeminiProvider } from './gemini.provider';

export interface PlantImageAnalysisOutput {
  suspectedIssue: string;
  visualSymptoms: string[];
  possibleCauses: string[];
  followUpAdvice: string;
  limitations: string;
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
    const prompt = [
      'Anda adalah asisten agronomi TaniPilot untuk analisis visual awal foto tanaman kebun.',
      `Konteks blok: ${params.orchardName} / ${params.blockName} (Jenis tanaman: ${params.cropType}).`,
      params.notes ? `Catatan pengelola: ${params.notes}` : '',
      'ATURAN WAJIB:',
      '1. Gunakan bahasa Indonesia yang jelas dan hati-hati.',
      '2. JANGAN menyebut hasil sebagai diagnosis pasti; nyatakan sebagai kemungkinan awal.',
      '3. JANGAN mengarang angka confidence score atau persentase kepastian.',
      '4. Jika gambar buram, gelap, atau bukan bagian tanaman, jelaskan keterbatasan tersebut secara jujur.',
      '5. Berikan saran pemeriksaan lapangan lanjutan yang aman tanpa meresepkan dosis bahan kimia.',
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
              suspectedIssue: {
                type: Type.STRING,
                description:
                  'Kemungkinan hama/penyakit/kondisi visual awal (harus berfrasa kemungkinan, bukan diagnosis pasti).',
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
              'suspectedIssue',
              'visualSymptoms',
              'possibleCauses',
              'followUpAdvice',
              'limitations',
            ],
          },
        },
      });

      const rawText = response.text?.trim() ?? '';
      let parsed: PlantImageAnalysisOutput;
      try {
        const rawJson = JSON.parse(rawText) as Partial<PlantImageAnalysisOutput>;
        parsed = {
          suspectedIssue:
            typeof rawJson.suspectedIssue === 'string' && rawJson.suspectedIssue.trim()
              ? rawJson.suspectedIssue.trim()
              : 'Kemungkinan gangguan visual belum dapat dipastikan dari foto ini',
          visualSymptoms: Array.isArray(rawJson.visualSymptoms)
            ? rawJson.visualSymptoms.filter((s): s is string => typeof s === 'string' && Boolean(s.trim()))
            : [],
          possibleCauses: Array.isArray(rawJson.possibleCauses)
            ? rawJson.possibleCauses.filter((s): s is string => typeof s === 'string' && Boolean(s.trim()))
            : [],
          followUpAdvice:
            typeof rawJson.followUpAdvice === 'string' && rawJson.followUpAdvice.trim()
              ? rawJson.followUpAdvice.trim()
              : 'Lakukan pemeriksaan langsung pada daun, ranting, dan pangkal batang di blok terkait.',
          limitations:
            typeof rawJson.limitations === 'string' && rawJson.limitations.trim()
              ? rawJson.limitations.trim()
              : 'Hasil analisis foto bersifat indikasi visual awal, bukan diagnosis laboratorium atau keputusan akhir.',
        };
      } catch {
        parsed = {
          suspectedIssue: 'Indikasi visual awal (format teks bebas)',
          visualSymptoms: [],
          possibleCauses: [],
          followUpAdvice:
            rawText || 'Lakukan pemeriksaan langsung di lapangan atau unggah foto yang lebih fokus.',
          limitations: 'Respons tidak berbentuk JSON terstruktur; tetap perlakukan sebagai indikasi awal.',
        };
      }

      return {
        parsed,
        model: this.aiConfig.getModel(),
        rawText,
      };
    } catch (error) {
      this.errorHandler.handleGeminiError(error, 'GeminiService.analyzePlantImage');
    }
  }
}

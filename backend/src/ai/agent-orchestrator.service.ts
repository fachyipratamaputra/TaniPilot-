import { Content, Part } from '@google/genai';
import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { AiConfigService } from './ai.config';
import { FunctionCallingService, ToolExecutionResult } from './function-calling.service';
import { GeminiService } from './gemini.service';

export interface HistoryTurn {
  role: 'USER' | 'ASSISTANT' | 'TOOL' | 'SYSTEM';
  content: string;
}

export interface AgentTurnOutput {
  replyText: string;
  toolExecutions: ToolExecutionResult[];
  createdDrafts: unknown[];
  model: string;
  iterationsUsed: number;
}

const TANIPILOT_SYSTEM_INSTRUCTION = `Anda adalah TaniPilot AI Agent, asisten agronomi dan manajemen perkebunan buah (fokus awal perkebunan jeruk) milik Pengelola Kebun.

ATURAN OPERASIONAL & KEAMANAN KETAT:
1. Selalu gunakan bahasa Indonesia yang jelas, ringkas, dan terstruktur.
2. Sebelum menyusun analisis atau rencana perawatan, panggil tool yang relevan untuk memeriksa data aktual pengguna di database:
   - get_orchard_data / get_block_details untuk data kebun & blok
   - get_recent_detections untuk histori deteksi hama/penyakit
   - get_weather_forecast untuk prakiraan cuaca Open-Meteo
   - get_inventory_status untuk stok pupuk/pestisida saat ini
   - get_verified_dose_rules untuk aturan dosis TERVERIFIKASI (non-simulasi)
3. DILARANG mengarang data kebun, lokasi, cuaca, stok, atau dosis. Jika suatu informasi belum tersedia (misalnya koordinat kebun kosong, belum ada aturan dosis terverifikasi, atau stok kosong), nyatakan secara eksplisit bagian mana yang belum tersedia.
4. DILARANG membuat dosis bahan kimia sendiri di luar hasil get_verified_dose_rules.
5. Pada Tahap 3, Anda HANYA boleh menyimpan usulan rencana pekerjaan melalui create_draft_work_plan dengan status DRAFT. Anda TIDAK boleh mengaktifkan jadwal, melakukan persetujuan (approval), mengurangi stok, atau mencatat realisasi.
6. Jelaskan alasan rekomendasi, sumber data yang digunakan (hasil tool apa), serta keterbatasan/informasi yang belum tersedia di akhir jawaban.`;

@Injectable()
export class AgentOrchestratorService {
  private readonly rateWindowMap = new Map<string, number[]>();

  constructor(
    private readonly geminiService: GeminiService,
    private readonly functionCallingService: FunctionCallingService,
    private readonly aiConfig: AiConfigService,
  ) {}

  enforceRateLimit(ownerId: string): void {
    const now = Date.now();
    const windowMs = 60_000;
    const maxPerMinute = this.aiConfig.getRateLimitMaxPerMinute();

    const timestamps = (this.rateWindowMap.get(ownerId) ?? []).filter((ts) => now - ts < windowMs);
    if (timestamps.length >= maxPerMinute) {
      throw new HttpException(
        `Batas permintaan AI (${maxPerMinute} permintaan/menit) tercapai. Silakan tunggu sebentar.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    timestamps.push(now);
    this.rateWindowMap.set(ownerId, timestamps);
  }

  async runChatTurn(params: {
    ownerId: string;
    history: HistoryTurn[];
    userMessage: string;
  }): Promise<AgentTurnOutput> {
    const maxIterations = this.aiConfig.getMaxToolIterations();
    const declarations = this.functionCallingService.getToolDeclarations();

    const contents: Content[] = [];
    for (const item of params.history) {
      if (item.role === 'USER') {
        contents.push({ role: 'user', parts: [{ text: item.content }] });
      } else if (item.role === 'ASSISTANT') {
        contents.push({ role: 'model', parts: [{ text: item.content }] });
      }
    }
    contents.push({ role: 'user', parts: [{ text: params.userMessage }] });

    const toolExecutions: ToolExecutionResult[] = [];
    const createdDrafts: unknown[] = [];
    let iterationsUsed = 0;

    while (iterationsUsed < maxIterations) {
      iterationsUsed += 1;
      const response = await this.geminiService.generateChatTurn({
        systemInstruction: TANIPILOT_SYSTEM_INSTRUCTION,
        contents,
        functionDeclarations: declarations,
      });

      const functionCalls = response.functionCalls;
      if (!functionCalls || functionCalls.length === 0) {
        const replyText =
          response.text?.trim() ||
          'Permintaan diproses, namun model tidak mengembalikan teks jawaban.';
        return {
          replyText,
          toolExecutions,
          createdDrafts,
          model: this.aiConfig.getModel(),
          iterationsUsed,
        };
      }

      const modelContent = response.candidates?.[0]?.content;
      if (modelContent?.parts && modelContent.parts.length > 0) {
        contents.push({
          role: 'model',
          parts: modelContent.parts,
        });
      } else {
        contents.push({
          role: 'model',
          parts: functionCalls.map((call) => ({
            functionCall: {
              name: call.name,
              args: call.args ?? {},
            },
          })),
        });
      }

      const responseParts: Part[] = [];
      for (const call of functionCalls) {
        const toolName = call.name ?? 'unknown_tool';
        const result = await this.functionCallingService.executeTool(
          params.ownerId,
          toolName,
          call.args ?? {},
        );
        toolExecutions.push(result);

        if (
          result.ok &&
          toolName === 'create_draft_work_plan' &&
          result.data &&
          typeof result.data === 'object' &&
          'createdDraft' in result.data
        ) {
          createdDrafts.push((result.data as { createdDraft: unknown }).createdDraft);
        }

        responseParts.push({
          functionResponse: {
            ...(call.id ? { id: call.id } : {}),
            name: toolName,
            response: result.ok ? { ok: true, data: result.data } : { ok: false, error: result.error },
          },
        });
      }

      contents.push({
        role: 'user',
        parts: responseParts,
      });
    }

    // Final synthesis turn without tool declarations when maxIterations reached
    const finalResponse = await this.geminiService.generateChatTurn({
      systemInstruction: TANIPILOT_SYSTEM_INSTRUCTION,
      contents: [
        ...contents,
        {
          role: 'user',
          parts: [
            {
              text: 'Ringkas hasil pemeriksaan tool yang sudah dijalankan di atas beserta keterbatasan data yang ada.',
            },
          ],
        },
      ],
      functionDeclarations: [],
    });

    return {
      replyText:
        finalResponse.text?.trim() ||
        'Batas iterasi pemanggilan tool tercapai. Silakan tinjau ringkasan eksekusi tool yang ditampilkan.',
      toolExecutions,
      createdDrafts,
      model: this.aiConfig.getModel(),
      iterationsUsed,
    };
  }
}

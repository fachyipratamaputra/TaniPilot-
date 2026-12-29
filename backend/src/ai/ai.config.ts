import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface AiRuntimeConfig {
  apiKeyConfigured: boolean;
  model: string;
  fallbackModels: string[];
  timeoutMs: number;
  totalRetryTimeoutMs: number;
  toolTimeoutMs: number;
  turnTimeoutMs: number;
  maxToolIterations: number;
  maxToolCallsPerTurn: number;
  rateLimitMaxPerMinute: number;
}

@Injectable()
export class AiConfigService {
  constructor(private readonly configService: ConfigService) {}

  getApiKey(): string {
    return this.configService.get<string>('GEMINI_API_KEY')?.trim() ?? '';
  }

  getModel(): string {
    const configured = this.configService.get<string>('GEMINI_MODEL')?.trim();
    return configured || 'gemini-3.5-flash-lite';
  }

  /**
   * Daftar model Gemini alternatif dari env `GEMINI_FALLBACK_MODELS` (dipisah koma).
   * Hanya memakai model yang eksplisit dikonfigurasi; otomatis membuang duplikat dan model utama.
   */
  getFallbackModels(): string[] {
    const raw = this.configService.get<string>('GEMINI_FALLBACK_MODELS')?.trim() ?? '';
    if (!raw) {
      return [];
    }
    const primary = this.getModel();
    const seen = new Set<string>([primary]);
    const result: string[] = [];
    for (const part of raw.split(',')) {
      const candidate = part.trim();
      if (!candidate || seen.has(candidate)) {
        continue;
      }
      seen.add(candidate);
      result.push(candidate);
    }
    return result;
  }

  getTimeoutMs(): number {
    const raw = Number(this.configService.get<string>('AI_REQUEST_TIMEOUT_MS') ?? '25000');
    return Number.isFinite(raw) && raw >= 3000 ? raw : 25000;
  }

  /**
   * Batas waktu total untuk seluruh percobaan retry dan fallback model agar request
   * tidak menggantung terlalu lama pada environment serverless.
   */
  getTotalRetryTimeoutMs(): number {
    const configured = this.configService.get<string>('AI_TOTAL_RETRY_TIMEOUT_MS');
    if (configured !== undefined && configured.trim() !== '') {
      const raw = Number(configured);
      if (Number.isFinite(raw) && raw >= 3000) {
        return Math.min(55000, Math.floor(raw));
      }
    }
    return Math.min(40000, Math.max(15000, this.getTimeoutMs() + 10000));
  }

  getMaxToolIterations(): number {
    const raw = Number(this.configService.get<string>('AI_MAX_TOOL_ITERATIONS') ?? '6');
    return Number.isFinite(raw) && raw >= 1 && raw <= 10 ? Math.floor(raw) : 6;
  }

  getToolTimeoutMs(): number {
    const raw = Number(this.configService.get<string>('AI_TOOL_TIMEOUT_MS') ?? '12000');
    return Number.isFinite(raw) && raw >= 1000 && raw <= 30000 ? Math.floor(raw) : 12000;
  }

  getTurnTimeoutMs(): number {
    const raw = Number(this.configService.get<string>('AI_TURN_TIMEOUT_MS') ?? '45000');
    return Number.isFinite(raw) && raw >= 5000 && raw <= 90000 ? Math.floor(raw) : 45000;
  }

  getMaxToolCallsPerTurn(): number {
    const raw = Number(this.configService.get<string>('AI_MAX_TOOL_CALLS_PER_TURN') ?? '12');
    return Number.isFinite(raw) && raw >= 1 && raw <= 30 ? Math.floor(raw) : 12;
  }

  getRateLimitMaxPerMinute(): number {
    const raw = Number(this.configService.get<string>('AI_RATE_LIMIT_PER_MINUTE') ?? '15');
    return Number.isFinite(raw) && raw >= 1 && raw <= 120 ? Math.floor(raw) : 15;
  }

  getRuntimeSummary(): AiRuntimeConfig {
    return {
      apiKeyConfigured: Boolean(this.getApiKey()),
      model: this.getModel(),
      fallbackModels: this.getFallbackModels(),
      timeoutMs: this.getTimeoutMs(),
      totalRetryTimeoutMs: this.getTotalRetryTimeoutMs(),
      toolTimeoutMs: this.getToolTimeoutMs(),
      turnTimeoutMs: this.getTurnTimeoutMs(),
      maxToolIterations: this.getMaxToolIterations(),
      maxToolCallsPerTurn: this.getMaxToolCallsPerTurn(),
      rateLimitMaxPerMinute: this.getRateLimitMaxPerMinute(),
    };
  }
}

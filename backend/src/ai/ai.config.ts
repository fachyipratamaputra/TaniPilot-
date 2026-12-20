import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface AiRuntimeConfig {
  apiKeyConfigured: boolean;
  model: string;
  timeoutMs: number;
  maxToolIterations: number;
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

  getTimeoutMs(): number {
    const raw = Number(this.configService.get<string>('AI_REQUEST_TIMEOUT_MS') ?? '25000');
    return Number.isFinite(raw) && raw >= 3000 ? raw : 25000;
  }

  getMaxToolIterations(): number {
    const raw = Number(this.configService.get<string>('AI_MAX_TOOL_ITERATIONS') ?? '6');
    return Number.isFinite(raw) && raw >= 1 && raw <= 10 ? Math.floor(raw) : 6;
  }

  getRateLimitMaxPerMinute(): number {
    const raw = Number(this.configService.get<string>('AI_RATE_LIMIT_PER_MINUTE') ?? '15');
    return Number.isFinite(raw) && raw >= 1 && raw <= 120 ? Math.floor(raw) : 15;
  }

  getRuntimeSummary(): AiRuntimeConfig {
    return {
      apiKeyConfigured: Boolean(this.getApiKey()),
      model: this.getModel(),
      timeoutMs: this.getTimeoutMs(),
      maxToolIterations: this.getMaxToolIterations(),
      rateLimitMaxPerMinute: this.getRateLimitMaxPerMinute(),
    };
  }
}

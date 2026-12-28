import { GoogleGenAI, GenerateContentParameters, GenerateContentResponse } from '@google/genai';
import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { AiConfigService } from './ai.config';

export interface GeminiRetryConfig {
  /** Maksimal percobaan ulang setelah percobaan awal (default: 2 => maks 3 total percobaan). */
  maxRetries?: number;
  /** Maksimal percobaan ulang per model fallback yang dikonfigurasi (default: 1). */
  fallbackMaxRetries?: number;
  /** Jeda awal sebelum retry pertama dalam milidetik (default: 600ms). */
  initialDelayMs?: number;
  /** Batas maksimum jeda antar retry dalam milidetik (default: 4000ms). */
  maxDelayMs?: number;
  /** Variasi acak maksimum (jitter) dalam milidetik (default: 300ms). */
  jitterMs?: number;
  /** Batas waktu total (ms) untuk seluruh retry + fallback. Jika kosong, mengikuti AiConfigService. */
  maxTotalDurationMs?: number;
  /** Fungsi tidur yang dapat diganti saat pengujian unit. */
  sleep?: (ms: number) => Promise<void>;
  /** Sumber angka acak [0, 1) yang dapat diganti saat pengujian unit. */
  random?: () => number;
  /** Sumber waktu (ms) yang dapat diganti saat pengujian unit. */
  now?: () => number;
}

export interface GeminiGenerateResult {
  response: GenerateContentResponse;
  model: string;
}

const RETRYABLE_HTTP_STATUSES = new Set([408, 429, 500, 502, 503, 504, 529]);
const PERMANENT_HTTP_STATUSES = new Set([400, 401, 403, 404]);

const DEFAULT_MAX_RETRIES = 2;
const DEFAULT_FALLBACK_MAX_RETRIES = 1;
const DEFAULT_INITIAL_DELAY_MS = 600;
const DEFAULT_MAX_DELAY_MS = 4000;
const DEFAULT_JITTER_MS = 300;

function extractErrorStatus(error: unknown): number | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const candidate = (error as { status?: unknown }).status;
  return typeof candidate === 'number' ? candidate : undefined;
}

function extractErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object' && typeof (error as { message?: unknown }).message === 'string') {
    return (error as { message: string }).message;
  }
  return String(error);
}

function redactKeys(message: string): string {
  return message.replace(/AIza[0-9A-Za-z_-]{10,}/g, '[REDACTED_KEY]');
}

export function isRetryableGeminiError(error: unknown): boolean {
  if (error instanceof ServiceUnavailableException) {
    return false;
  }

  const name = error instanceof Error ? error.name : '';
  if (name === 'AbortError' || name === 'TimeoutError') {
    return false;
  }

  const status = extractErrorStatus(error);
  if (status !== undefined) {
    if (PERMANENT_HTTP_STATUSES.has(status)) return false;
    if (RETRYABLE_HTTP_STATUSES.has(status)) return true;
  }

  const lower = extractErrorMessage(error).toLowerCase();

  // Tolak retry untuk error permanen (autentikasi, request salah, model tidak ditemukan, timeout lokal)
  if (
    lower.includes('api key not valid') ||
    lower.includes('api_key_invalid') ||
    lower.includes('permission denied') ||
    lower.includes('invalid_argument') ||
    lower.includes('bad request') ||
    (lower.includes('model') && (lower.includes('not found') || lower.includes('not supported'))) ||
    lower.includes('aborted') ||
    lower.includes('timed out')
  ) {
    return false;
  }

  return (
    lower.includes('503') ||
    lower.includes('429') ||
    lower.includes('502') ||
    lower.includes('504') ||
    lower.includes('529') ||
    lower.includes('high demand') ||
    lower.includes('overloaded') ||
    lower.includes('unavailable') ||
    lower.includes('service unavailable') ||
    lower.includes('resource_exhausted') ||
    lower.includes('rate limit') ||
    lower.includes('econnreset') ||
    lower.includes('etimedout') ||
    lower.includes('fetch failed')
  );
}

export function isFallbackEligibleGeminiError(error: unknown): boolean {
  if (error instanceof ServiceUnavailableException) {
    return false;
  }

  if (isRetryableGeminiError(error)) {
    return true;
  }

  const status = extractErrorStatus(error);
  if (status === 404) {
    return true;
  }

  const lower = extractErrorMessage(error).toLowerCase();
  return lower.includes('model') && (lower.includes('not found') || lower.includes('not supported'));
}

@Injectable()
export class GeminiProvider {
  private readonly logger = new Logger(GeminiProvider.name);
  private cachedKey = '';
  private client: GoogleGenAI | null = null;
  private retryConfig: Omit<Required<GeminiRetryConfig>, 'maxTotalDurationMs'> & {
    maxTotalDurationMs?: number;
  } = {
    maxRetries: DEFAULT_MAX_RETRIES,
    fallbackMaxRetries: DEFAULT_FALLBACK_MAX_RETRIES,
    initialDelayMs: DEFAULT_INITIAL_DELAY_MS,
    maxDelayMs: DEFAULT_MAX_DELAY_MS,
    jitterMs: DEFAULT_JITTER_MS,
    maxTotalDurationMs: undefined,
    sleep: (ms: number) => new Promise((resolve) => setTimeout(resolve, ms)),
    random: () => Math.random(),
    now: () => Date.now(),
  };

  constructor(private readonly aiConfig: AiConfigService) {}

  /**
   * Mengatur parameter retry (berguna untuk pengujian unit deterministik).
   */
  configureRetry(overrides: GeminiRetryConfig): void {
    this.retryConfig = {
      ...this.retryConfig,
      ...overrides,
    };
  }

  isConfigured(): boolean {
    return Boolean(this.aiConfig.getApiKey());
  }

  getClient(): GoogleGenAI {
    const apiKey = this.aiConfig.getApiKey();
    if (!apiKey) {
      throw new ServiceUnavailableException(
        'GEMINI_API_KEY belum dikonfigurasi di backend/.env. Tambahkan API key Gemini Free Tier untuk mengaktifkan layanan AI.',
      );
    }

    if (!this.client || this.cachedKey !== apiKey) {
      // Nonaktifkan retry internal SDK (attempts: 1) agar tidak terjadi retry berlapis.
      this.client = new GoogleGenAI({
        apiKey,
        httpOptions: {
          retryOptions: {
            attempts: 1,
          },
        },
      });
      this.cachedKey = apiKey;
    }

    return this.client;
  }

  private computeBackoffDelayMs(retryIndex: number): number {
    const expDelay = Math.min(
      this.retryConfig.maxDelayMs,
      this.retryConfig.initialDelayMs * Math.pow(2, retryIndex),
    );
    const jitter =
      this.retryConfig.jitterMs > 0
        ? Math.floor(this.retryConfig.random() * this.retryConfig.jitterMs)
        : 0;
    return Math.min(this.retryConfig.maxDelayMs, expDelay + jitter);
  }

  private resolveModelChain(explicitModel?: string): string[] {
    if (explicitModel?.trim()) {
      return [explicitModel.trim()];
    }
    const primary = this.aiConfig.getModel();
    const fallbacks =
      typeof this.aiConfig.getFallbackModels === 'function'
        ? this.aiConfig.getFallbackModels()
        : [];
    return [...new Set([primary, ...fallbacks])];
  }

  async generateContent(
    params: Omit<GenerateContentParameters, 'model'> & { model?: string },
  ): Promise<GenerateContentResponse> {
    const { response } = await this.generateContentWithMeta(params);
    return response;
  }

  async generateContentWithMeta(
    params: Omit<GenerateContentParameters, 'model'> & { model?: string },
  ): Promise<GeminiGenerateResult> {
    const client = this.getClient();
    const modelChain = this.resolveModelChain(params.model);
    const primaryModel = modelChain[0];
    const timeoutMs = this.aiConfig.getTimeoutMs();
    const configTotalBudget =
      typeof this.aiConfig.getTotalRetryTimeoutMs === 'function'
        ? this.aiConfig.getTotalRetryTimeoutMs()
        : Math.min(40000, Math.max(15000, timeoutMs + 10000));
    const totalBudgetMs = this.retryConfig.maxTotalDurationMs ?? configTotalBudget;
    const deadlineMs = this.retryConfig.now() + totalBudgetMs;
    const callerSignal = params.config?.abortSignal;
    const primaryMaxRetries = Math.min(3, Math.max(0, Math.floor(this.retryConfig.maxRetries)));
    const fallbackMaxRetries = Math.min(
      2,
      Math.max(0, Math.floor(this.retryConfig.fallbackMaxRetries)),
    );

    let lastError: unknown;
    for (let modelIndex = 0; modelIndex < modelChain.length; modelIndex += 1) {
      const model = modelChain[modelIndex];
      const maxRetries = modelIndex === 0 ? primaryMaxRetries : fallbackMaxRetries;
      const totalAttempts = maxRetries + 1;

      for (let attempt = 0; attempt < totalAttempts; attempt += 1) {
        if (callerSignal?.aborted) {
          throw lastError ?? new DOMException('Request aborted', 'AbortError');
        }

        const remainingMs = deadlineMs - this.retryConfig.now();
        if (remainingMs <= 0) {
          throw lastError ?? new DOMException('AI retry budget exhausted', 'TimeoutError');
        }

        const attemptTimeoutMs = Math.max(1000, Math.min(timeoutMs, remainingMs));
        const abortSignal = callerSignal ?? AbortSignal.timeout(attemptTimeoutMs);
        try {
          const response = await client.models.generateContent({
            ...params,
            model,
            config: {
              ...params.config,
              abortSignal,
            },
          });

          if (modelIndex > 0) {
            this.logger.warn(
              `[GeminiFallback] Model "${primaryModel}" sedang gangguan; berhasil menggunakan model alternatif "${model}".`,
            );
          }

          return { response, model };
        } catch (error) {
          lastError = error;
          if (callerSignal?.aborted) {
            throw error;
          }

          const canRetrySameModel = attempt < maxRetries && isRetryableGeminiError(error);
          if (!canRetrySameModel) {
            break;
          }

          const delayMs = this.computeBackoffDelayMs(attempt);
          const remainingAfterError = deadlineMs - this.retryConfig.now();
          if (remainingAfterError <= delayMs) {
            this.logger.warn(
              `[GeminiRetry] Batas waktu total tercapai pada model "${model}" (sisa ${remainingAfterError}ms < jeda ${delayMs}ms); menghentikan retry.`,
            );
            break;
          }

          const status = extractErrorStatus(error);
          const safeMsg = redactKeys(extractErrorMessage(error)).slice(0, 180);
          this.logger.warn(
            `[GeminiRetry] Gangguan sementara (model=${model}, status=${status ?? 'n/a'}) pada percobaan ${attempt + 1}/${totalAttempts}. Mencoba ulang dalam ${delayMs}ms: ${safeMsg}`,
          );
          await this.retryConfig.sleep(delayMs);
        }
      }

      const hasNextModel = modelIndex < modelChain.length - 1;
      const remainingBeforeFallback = deadlineMs - this.retryConfig.now();
      const canFallback =
        hasNextModel &&
        !callerSignal?.aborted &&
        remainingBeforeFallback > 0 &&
        isFallbackEligibleGeminiError(lastError);

      if (!canFallback) {
        break;
      }

      const status = extractErrorStatus(lastError);
      this.logger.warn(
        `[GeminiFallback] Model "${model}" gagal (status=${status ?? 'n/a'}). Beralih ke model alternatif "${modelChain[modelIndex + 1]}" (sisa budget ${remainingBeforeFallback}ms).`,
      );
    }

    throw lastError;
  }
}

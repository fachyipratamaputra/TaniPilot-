import {
  BadGatewayException,
  GatewayTimeoutException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';

@Injectable()
export class AiErrorHandler {
  private readonly logger = new Logger(AiErrorHandler.name);

  handleGeminiError(error: unknown, context: string): never {
    if (error instanceof HttpException) {
      throw error;
    }

    const rawMessage =
      error instanceof Error
        ? error.message
        : typeof (error as { message?: unknown })?.message === 'string'
          ? (error as { message: string }).message
          : String(error);
    const status =
      typeof (error as { status?: unknown })?.status === 'number'
        ? (error as { status: number }).status
        : undefined;
    const lower = rawMessage.toLowerCase();

    // Redact any accidental key-like strings from log output
    const safeLogMessage = rawMessage.replace(/AIza[0-9A-Za-z_-]{10,}/g, '[REDACTED_KEY]');
    this.logger.warn(`[${context}] Gemini error (status=${status ?? 'n/a'}): ${safeLogMessage}`);

    if (
      status === 429 ||
      lower.includes('429') ||
      lower.includes('resource_exhausted') ||
      lower.includes('quota') ||
      lower.includes('rate limit')
    ) {
      throw new HttpException(
        'Layanan asisten AI sedang menerima banyak permintaan. Mohon tunggu sebentar lalu coba kembali.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    if (
      status === 503 ||
      status === 529 ||
      lower.includes('high demand') ||
      lower.includes('overloaded') ||
      lower.includes('service unavailable') ||
      (status !== 404 && lower.includes('unavailable'))
    ) {
      throw new ServiceUnavailableException(
        'Layanan asisten AI sedang sibuk karena tingginya permintaan. Mohon coba kembali beberapa saat lagi.',
      );
    }

    if (
      status === 504 ||
      lower.includes('timeout') ||
      lower.includes('timed out') ||
      lower.includes('aborted') ||
      (error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError'))
    ) {
      throw new GatewayTimeoutException(
        'Permintaan ke layanan asisten AI melewati batas waktu tunggu. Silakan coba kembali.',
      );
    }

    if (status === 502) {
      throw new ServiceUnavailableException(
        'Layanan asisten AI sedang sibuk karena gangguan sementara. Mohon coba kembali beberapa saat lagi.',
      );
    }

    if (
      status === 401 ||
      status === 403 ||
      lower.includes('api key not valid') ||
      lower.includes('api_key_invalid') ||
      lower.includes('permission denied')
    ) {
      throw new ServiceUnavailableException(
        'GEMINI_API_KEY tidak valid atau tidak memiliki izin akses model yang dikonfigurasi.',
      );
    }

    if (
      status === 404 ||
      lower.includes('model') && (lower.includes('not found') || lower.includes('not supported'))
    ) {
      throw new ServiceUnavailableException(
        'Model Gemini yang dipilih pada GEMINI_MODEL saat ini tidak tersedia atau tidak mendukung operasi ini.',
      );
    }

    throw new BadGatewayException(
      'Layanan asisten AI sedang mengalami gangguan sementara. Silakan coba kembali beberapa saat lagi.',
    );
  }
}

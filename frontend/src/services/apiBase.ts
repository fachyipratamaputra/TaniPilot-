const DEFAULT_DEV_API_BASE = 'http://localhost:3000/api/v1';
export const DEFAULT_API_TIMEOUT_MS = 25000;

function isLocalHostname(hostname: string): boolean {
  const normalized = hostname.toLowerCase();
  return (
    normalized === 'localhost' ||
    normalized === '127.0.0.1' ||
    normalized === '[::1]' ||
    normalized === '::1'
  );
}

/**
 * Menentukan base URL backend secara aman tanpa hardcode IP dan tanpa mengubah URL production:
 * - Production dengan URL server nyata (non-localhost): selalu memakai nilai env apa adanya.
 * - Development / preview dari perangkat lain (mis. browser HP melalui LAN): jika URL backend
 *   masih menunjuk ke localhost/127.0.0.1 (mis. terbawa dari `.env.local`), gunakan path relatif
 *   `/api/v1` agar diteruskan melalui proxy komputer host dan tidak memicu Failed to fetch /
 *   mixed content pada perangkat HP.
 */
export function resolveApiBaseUrl(): string {
  const env = import.meta.env as Record<string, string | undefined>;
  const configured = (env.VITE_API_BASE_URL || env.VITE_API_URL || '').trim();
  const rawBase = (configured || DEFAULT_DEV_API_BASE).replace(/\/+$/, '');

  if (typeof window !== 'undefined') {
    try {
      const parsed = new URL(rawBase);
      const browserHost = window.location.hostname;
      if (isLocalHostname(parsed.hostname) && browserHost && !isLocalHostname(browserHost)) {
        return parsed.pathname.replace(/\/+$/, '') || '/api/v1';
      }
    } catch {
      // Biarkan rawBase apa adanya jika sudah berupa path relatif (mis. /api/v1)
    }
  }

  return rawBase;
}

export const API_BASE_URL = resolveApiBaseUrl();

export class ApiHttpError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiHttpError';
    this.status = status;
  }
}

export function getErrorStatus(err: unknown): number | undefined {
  if (err instanceof ApiHttpError) return err.status;
  if (err && typeof err === 'object' && 'status' in err) {
    const status = (err as { status?: unknown }).status;
    if (typeof status === 'number' && Number.isInteger(status)) return status;
  }
  return undefined;
}

export function isTimeoutError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const msg = err.message.toLowerCase();
  return err.name === 'AbortError' || msg.includes('batas waktu') || msg.includes('timeout');
}

export function isNetworkFetchError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const msg = err.message.toLowerCase();
  return (
    err.name === 'TypeError' ||
    err.name === 'AbortError' ||
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('load failed') ||
    msg.includes('network request failed') ||
    msg.includes('aborted')
  );
}

export function toFriendlyNetworkError(err: unknown): Error {
  if (err instanceof Error && err.name === 'AbortError') {
    return new Error(
      'Permintaan ke server kebun melebihi batas waktu. Periksa koneksi internet Anda lalu coba lagi.',
    );
  }
  if (isNetworkFetchError(err)) {
    return new Error(
      'Tidak dapat terhubung ke server kebun saat ini. Pastikan koneksi internet aktif dan layanan backend dapat dijangkau, lalu coba lagi.',
    );
  }
  return err instanceof Error ? err : new Error('Terjadi gangguan saat menghubungi server.');
}

export function isJsonContentType(response: Response): boolean {
  const contentType = response.headers?.get?.('content-type') ?? '';
  return contentType.toLowerCase().includes('application/json');
}

export async function parseJsonSafely<T>(response: Response): Promise<T> {
  if (!isJsonContentType(response)) {
    throw new Error(
      'Layanan server kebun belum mengembalikan format data yang valid. Periksa konfigurasi alamat backend lalu coba lagi.',
    );
  }
  try {
    return (await response.json()) as T;
  } catch {
    throw new Error(
      'Respons dari server kebun tidak dapat dibaca. Silakan coba muat ulang beberapa saat lagi.',
    );
  }
}

export async function fetchApi(
  url: string,
  init?: RequestInit,
  timeoutMs = DEFAULT_API_TIMEOUT_MS,
): Promise<Response> {
  const controller =
    typeof AbortController !== 'undefined' && !init?.signal ? new AbortController() : null;
  const timer =
    controller && timeoutMs > 0
      ? setTimeout(() => {
          controller.abort();
        }, timeoutMs)
      : null;

  try {
    return await fetch(url, {
      ...init,
      ...(controller ? { signal: controller.signal } : {}),
    });
  } catch (err) {
    throw toFriendlyNetworkError(err);
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
}

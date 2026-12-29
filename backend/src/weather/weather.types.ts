export const WEATHER_PROVIDERS = Symbol('WEATHER_PROVIDERS');

export type WeatherProviderId = 'open-meteo' | 'bmkg';
export type WeatherProviderMode = WeatherProviderId | 'auto';
export type WeatherCanonicalProvider = 'OPEN_METEO' | 'BMKG';

export type WeatherLocationSource =
  | 'device_gps'
  | 'profile_location'
  | 'manual'
  | 'orchard_block'
  | 'none';

export type WeatherDataQuality =
  | 'AVAILABLE'
  | 'PARTIAL'
  | 'MISSING_LOCATION'
  | 'MISSING_ADM4'
  | 'UNAVAILABLE';

export interface WeatherCurrentObservation {
  time: string;
  temperatureC: number | null;
  relativeHumidityPct: number | null;
  weatherCode: number | null;
  conditionLabel: string;
  precipitationMm: number | null;
  rainMm: number | null;
  windSpeedKmh: number | null;
  windDirection?: string | null;
  cloudCoverPct?: number | null;
}

export interface WeatherDailyForecast {
  date: string;
  weatherCode: number | null;
  conditionLabel: string;
  tempMinC: number | null;
  tempMaxC: number | null;
  precipitationSumMm: number | null;
  precipitationProbabilityMaxPct: number | null;
  windSpeedMaxKmh: number | null;
}

export interface WeatherHourlyForecast {
  time: string;
  temperatureC: number | null;
  relativeHumidityPct: number | null;
  weatherCode: number | null;
  conditionLabel: string;
  precipitationProbabilityPct: number | null;
  precipitationMm: number | null;
  windSpeedKmh: number | null;
  windDirection?: string | null;
}

export interface WeatherLocationMetadata {
  orchardId: string | null;
  blockId: string | null;
  name: string | null;
  adm4Code: string | null;
  coordinates: {
    latitude: number;
    longitude: number;
  } | null;
}

export interface WeatherProviderAttempt {
  provider: WeatherProviderId;
  status: 'SUCCESS' | 'FAILED' | 'SKIPPED';
  reason?: string;
  durationMs?: number;
  httpStatus?: number;
}

export interface WeatherLocationQuery {
  orchardId: string | null;
  blockId: string | null;
  locationName: string | null;
  locationSource: WeatherLocationSource;
  latitude: number | null;
  longitude: number | null;
  adm4Code: string | null;
}

export interface WeatherProviderOutput {
  provider: WeatherCanonicalProvider;
  source: WeatherProviderId;
  available: boolean;
  dataQuality: WeatherDataQuality;
  locationName: string | null;
  adm4Code: string | null;
  coordinates: {
    latitude: number;
    longitude: number;
  } | null;
  timezone: string | null;
  forecastTime: string | null;
  analysisDate: string | null;
  fetchedAt: string;
  current: WeatherCurrentObservation | null;
  daily: WeatherDailyForecast[];
  hourlyPreview: WeatherHourlyForecast[];
  limitations: string[];
}

export interface WeatherProvider {
  readonly id: WeatherProviderId;
  readonly canonicalName: WeatherCanonicalProvider;
  readonly displayName: string;
  canHandle(query: WeatherLocationQuery): { ok: boolean; reason?: string; missingConfig?: string[] };
  fetchForecast(
    query: WeatherLocationQuery,
    options?: { timeoutMs?: number },
  ): Promise<WeatherProviderOutput>;
}

export interface WeatherForecastResult {
  available: boolean;
  needsLocation: boolean;
  message?: string;
  /** Identitas provider sumber (huruf besar kanonik) atau null jika tidak ada data valid. */
  provider: WeatherCanonicalProvider | null;
  /** Identitas provider kompatibel ke belakang (`'open-meteo' | 'bmkg' | 'none'`). */
  source: WeatherProviderId | 'none';
  /** Mode provider yang diminta pengguna/konfigurasi. */
  requestedProvider: WeatherProviderMode;
  /** True apabila provider utama gagal/dilewati dan data berasal dari provider alternatif. */
  fallbackUsed: boolean;
  dataQuality: WeatherDataQuality;
  locationSource: WeatherLocationSource;
  locationName: string | null;
  orchardId: string | null;
  blockId: string | null;
  adm4Code: string | null;
  coordinates: {
    latitude: number;
    longitude: number;
  } | null;
  location: WeatherLocationMetadata;
  timezone: string | null;
  /** Waktu prakiraan utama dari provider (terpisah dari `fetchedAt`). */
  forecastTime: string | null;
  /** Waktu pembaruan/analisis data dari provider jika tersedia (mis. BMKG `analysis_date`). */
  analysisDate: string | null;
  fetchedAt: string;
  current: WeatherCurrentObservation | null;
  daily: WeatherDailyForecast[];
  hourlyPreview: WeatherHourlyForecast[];
  providerAttempts: WeatherProviderAttempt[];
  missingConfig?: string[];
  limitations?: string[];
  /** Hasil terpisah per provider saat `compareProviders: true` (tidak pernah digabung tanpa label). */
  comparison?: WeatherProviderOutput[];
}

/** Konversi angka finite yang membedakan nilai nol (`0`) dari nilai tidak tersedia (`null`). */
export function toFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value.trim());
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return null;
}

export function isValidLatLon(lat: unknown, lon: unknown): lat is number {
  return (
    typeof lat === 'number' &&
    typeof lon === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= -90 &&
    lat <= 90 &&
    lon >= -180 &&
    lon <= 180
  );
}

const ADM4_DOTTED_REGEX = /^\d{2}\.\d{2}\.\d{2}\.\d{4}$/;
const ADM4_DIGITS_REGEX = /^\d{10}$/;

/**
 * Validasi dan normalisasi kode wilayah desa/kelurahan ADM4 Kepmendagri (`XX.XX.XX.XXXX`).
 * Menerima format bertitik (`31.71.01.1001`) maupun 10 digit (`3171011001`).
 * Mengembalikan `null` jika tidak valid — tidak pernah menebak kode wilayah.
 */
export function normalizeAdm4Code(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (ADM4_DOTTED_REGEX.test(trimmed)) return trimmed;
  if (ADM4_DIGITS_REGEX.test(trimmed)) {
    return `${trimmed.slice(0, 2)}.${trimmed.slice(2, 4)}.${trimmed.slice(4, 6)}.${trimmed.slice(6, 10)}`;
  }
  return null;
}

export function parseWeatherProviderMode(raw: unknown): WeatherProviderMode | null {
  if (typeof raw !== 'string') return null;
  const normalized = raw.trim().toLowerCase().replace(/_/g, '-');
  if (normalized === 'open-meteo' || normalized === 'openmeteo') return 'open-meteo';
  if (normalized === 'bmkg') return 'bmkg';
  if (normalized === 'auto') return 'auto';
  return null;
}

import type {
  UserLocationContext,
  WeatherForecast,
  WeatherProviderId,
  WeatherProviderMode,
} from '../types';

export const LOCATION_CACHE_TTL_MS = 15 * 60 * 1000; // 15 menit
export const WEATHER_CACHE_TTL_MS = 10 * 60 * 1000; // 10 menit
export const SIGNIFICANT_MOVE_KM = 1.0; // > 1 km dianggap berpindah lokasi signifikan

interface TimedCache<T> {
  value: T;
  savedAt: number;
}

export interface GeolocationAvailability {
  available: boolean;
  secureContext: boolean;
  reason?: string;
}

export function checkGeolocationAvailability(): GeolocationAvailability {
  if (typeof window !== 'undefined' && window.isSecureContext === false) {
    return {
      available: false,
      secureContext: false,
      reason:
        'Akses lokasi otomatis (GPS) memerlukan koneksi HTTPS (atau localhost). Saat aplikasi dibuka melalui HTTP lokal, browser menonaktifkan akses GPS.',
    };
  }
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return {
      available: false,
      secureContext: typeof window !== 'undefined' ? Boolean(window.isSecureContext) : true,
      reason: 'Perangkat atau browser ini tidak mendukung layanan lokasi (GPS).',
    };
  }
  return {
    available: true,
    secureContext: true,
  };
}

/**
 * Rumus Haversine untuk menghitung jarak (km) antara dua koordinat.
 */
export function calculateDistanceKm(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number },
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.latitude - a.latitude);
  const dLon = toRad(b.longitude - a.longitude);
  const lat1 = toRad(a.latitude);
  const lat2 = toRad(b.latitude);
  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export function isSignificantLocationMove(
  prev: { latitude: number; longitude: number } | null | undefined,
  next: { latitude: number; longitude: number },
  thresholdKm = SIGNIFICANT_MOVE_KM,
): boolean {
  if (!prev) return true;
  return calculateDistanceKm(prev, next) >= thresholdKm;
}

function locationKey(userId: string): string {
  return `tanipilot_loc_cache_v1:${userId}`;
}

function canonicalAdm4ForCache(value: string | null | undefined): string {
  const trimmed = value?.trim() ?? '';
  if (/^\d{10}$/.test(trimmed)) {
    return `${trimmed.slice(0, 2)}.${trimmed.slice(2, 4)}.${trimmed.slice(4, 6)}.${trimmed.slice(6)}`;
  }
  return trimmed;
}

export function buildWeatherCacheKey(
  userId: string,
  params: {
    provider?: WeatherProviderMode;
    latitude?: number | null;
    longitude?: number | null;
    orchardId?: string | null;
    blockId?: string | null;
    adm4Code?: string | null;
  },
): string {
  const requestedProvider = params.provider ?? 'default';
  const orchardId = params.orchardId?.trim() ?? '';
  const blockId = params.blockId?.trim() ?? '';
  const location =
    orchardId || blockId
      ? `farm:${encodeURIComponent(orchardId)}:${encodeURIComponent(blockId)}`
      : typeof params.latitude === 'number' && typeof params.longitude === 'number'
        ? `coordinates:${params.latitude.toFixed(4)},${params.longitude.toFixed(4)}`
        : 'profile';
  const canonicalAdm4 = canonicalAdm4ForCache(params.adm4Code);
  const adm4Code = canonicalAdm4
    ? encodeURIComponent(canonicalAdm4)
    : 'none';

  return `tanipilot_wx_cache_v2:${encodeURIComponent(userId)}:requested:${requestedProvider}:location:${location}:adm4:${adm4Code}`;
}

export function readCachedLocation(
  userId: string,
  ttlMs = LOCATION_CACHE_TTL_MS,
): UserLocationContext | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(locationKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as TimedCache<UserLocationContext>;
    if (!parsed?.value || typeof parsed.savedAt !== 'number') return null;
    if (Date.now() - parsed.savedAt > ttlMs) {
      window.localStorage.removeItem(locationKey(userId));
      return null;
    }
    const { latitude, longitude } = parsed.value;
    if (
      typeof latitude !== 'number' ||
      !Number.isFinite(latitude) ||
      typeof longitude !== 'number' ||
      !Number.isFinite(longitude)
    ) {
      return null;
    }
    return parsed.value;
  } catch {
    return null;
  }
}

export function writeCachedLocation(userId: string, loc: UserLocationContext): void {
  if (typeof window === 'undefined') return;
  try {
    const payload: TimedCache<UserLocationContext> = {
      value: loc,
      savedAt: Date.now(),
    };
    window.localStorage.setItem(locationKey(userId), JSON.stringify(payload));
  } catch {
    // Abaikan jika storage penuh atau dibatasi browser
  }
}

export function readCachedWeather(
  key: string,
  ttlMs = WEATHER_CACHE_TTL_MS,
): WeatherForecast | null {
  if (typeof window === 'undefined') return null;
  const requestedProvider = key.match(/:requested:([^:]+):/)?.[1] ?? 'default';
  const expectedAdm4 = key.match(/:adm4:([^:]+)$/)?.[1] ?? 'none';
  const actualProviders: WeatherProviderId[] =
    requestedProvider === 'bmkg'
      ? ['bmkg', 'open-meteo']
      : requestedProvider === 'open-meteo'
        ? ['open-meteo', 'bmkg']
        : ['bmkg', 'open-meteo'];

  for (const actualProvider of actualProviders) {
    const actualKey = `${key}:actual:${actualProvider}`;
    try {
      const raw = window.localStorage.getItem(actualKey);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as TimedCache<WeatherForecast> & {
        actualProvider?: WeatherProviderId;
      };
      if (
        !parsed?.value ||
        typeof parsed.savedAt !== 'number' ||
        parsed.actualProvider !== actualProvider ||
        parsed.value.source !== actualProvider
      ) {
        continue;
      }
      if (
        requestedProvider !== 'default' &&
        parsed.value.requestedProvider !== requestedProvider
      ) {
        continue;
      }
      const canonicalActualAdm4 = canonicalAdm4ForCache(parsed.value.adm4Code);
      const actualAdm4 = canonicalActualAdm4
        ? encodeURIComponent(canonicalActualAdm4)
        : 'none';
      if (actualAdm4 !== expectedAdm4) continue;
      if (Date.now() - parsed.savedAt > ttlMs) {
        window.localStorage.removeItem(actualKey);
        continue;
      }
      return parsed.value;
    } catch {
      continue;
    }
  }

  return null;
}

export function writeCachedWeather(key: string, data: WeatherForecast): void {
  if (
    typeof window === 'undefined' ||
    !data.available ||
    (data.source !== 'bmkg' && data.source !== 'open-meteo')
  ) {
    return;
  }
  const requestedProvider = key.match(/:requested:([^:]+):/)?.[1] ?? 'default';
  const expectedAdm4 = key.match(/:adm4:([^:]+)$/)?.[1] ?? 'none';
  const canonicalActualAdm4 = canonicalAdm4ForCache(data.adm4Code);
  const actualAdm4 = canonicalActualAdm4
    ? encodeURIComponent(canonicalActualAdm4)
    : 'none';
  if (
    (requestedProvider !== 'default' && data.requestedProvider !== requestedProvider) ||
    actualAdm4 !== expectedAdm4
  ) {
    return;
  }

  try {
    const payload: TimedCache<WeatherForecast> & { actualProvider: WeatherProviderId } = {
      value: data,
      savedAt: Date.now(),
      actualProvider: data.source,
    };
    window.localStorage.setItem(`${key}:actual:${data.source}`, JSON.stringify(payload));
  } catch {
    // Abaikan jika storage penuh atau dibatasi browser
  }
}

export function clearUserLocationAndWeatherCache(userId: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(locationKey(userId));
    const prefixes = [
      `tanipilot_wx_cache_v1:${userId}:`,
      `tanipilot_wx_cache_v2:${encodeURIComponent(userId)}:`,
    ];
    const toRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (k && prefixes.some((prefix) => k.startsWith(prefix))) {
        toRemove.push(k);
      }
    }
    for (const k of toRemove) {
      window.localStorage.removeItem(k);
    }
  } catch {
    // Abaikan
  }
}

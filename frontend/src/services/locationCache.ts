import type { UserLocationContext, WeatherForecast, WeatherProviderMode } from '../types';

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

export function buildWeatherCacheKey(
  userId: string,
  params: {
    provider?: WeatherProviderMode;
    latitude?: number | null;
    longitude?: number | null;
    orchardId?: string | null;
    blockId?: string | null;
  },
): string {
  const provider = params.provider ?? 'auto';
  if (typeof params.latitude === 'number' && typeof params.longitude === 'number') {
    return `tanipilot_wx_cache_v1:${userId}:${provider}:${params.latitude.toFixed(2)},${params.longitude.toFixed(2)}`;
  }
  if (params.blockId) {
    return `tanipilot_wx_cache_v1:${userId}:${provider}:blk:${params.blockId}`;
  }
  if (params.orchardId) {
    return `tanipilot_wx_cache_v1:${userId}:${provider}:orc:${params.orchardId}`;
  }
  return `tanipilot_wx_cache_v1:${userId}:${provider}:profile`;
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
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as TimedCache<WeatherForecast>;
    if (!parsed?.value || typeof parsed.savedAt !== 'number') return null;
    if (Date.now() - parsed.savedAt > ttlMs) {
      window.localStorage.removeItem(key);
      return null;
    }
    return parsed.value;
  } catch {
    return null;
  }
}

export function writeCachedWeather(key: string, data: WeatherForecast): void {
  if (typeof window === 'undefined' || !data.available) return;
  try {
    const payload: TimedCache<WeatherForecast> = {
      value: data,
      savedAt: Date.now(),
    };
    window.localStorage.setItem(key, JSON.stringify(payload));
  } catch {
    // Abaikan jika storage penuh atau dibatasi browser
  }
}

export function clearUserLocationAndWeatherCache(userId: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(locationKey(userId));
    const prefix = `tanipilot_wx_cache_v1:${userId}:`;
    const toRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith(prefix)) {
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

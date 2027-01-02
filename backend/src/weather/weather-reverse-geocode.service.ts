import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { isValidLatLon } from './weather.types';

export interface ReverseGeocodeResult {
  resolved: boolean;
  latitude: number;
  longitude: number;
  label: string | null;
  village: string | null;
  district: string | null;
  city: string | null;
  province: string | null;
  country: string | null;
  /** Selalu null dari reverse geocoder generik — jangan pernah mengarang kode ADM4 BMKG. */
  adm4Code: null;
  source: 'nominatim' | 'none';
  cached: boolean;
  message?: string;
}

interface CacheEntry {
  result: Omit<ReverseGeocodeResult, 'cached'>;
  expiresAt: number;
}

interface NominatimAddress {
  village?: unknown;
  suburb?: unknown;
  hamlet?: unknown;
  neighbourhood?: unknown;
  city_district?: unknown;
  district?: unknown;
  subdistrict?: unknown;
  municipality?: unknown;
  city?: unknown;
  town?: unknown;
  county?: unknown;
  regency?: unknown;
  state?: unknown;
  province?: unknown;
  country?: unknown;
}

interface NominatimResponse {
  display_name?: unknown;
  address?: NominatimAddress;
}

function cleanString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 jam
const MAX_CACHE_ENTRIES = 500;

@Injectable()
export class WeatherReverseGeocodeService {
  private readonly logger = new Logger(WeatherReverseGeocodeService.name);
  private readonly cache = new Map<string, CacheEntry>();

  private getBaseUrl(): string {
    return (
      process.env.REVERSE_GEOCODE_BASE_URL?.trim() ||
      'https://nominatim.openstreetmap.org/reverse'
    );
  }

  private getCacheKey(latitude: number, longitude: number): string {
    // Bulatkan ke 3 desimal (~110m) untuk efisiensi cache tanpa kehilangan akurasi tingkat kelurahan/kecamatan
    return `${latitude.toFixed(3)},${longitude.toFixed(3)}`;
  }

  private setCache(key: string, result: Omit<ReverseGeocodeResult, 'cached'>): void {
    if (this.cache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey) {
        this.cache.delete(oldestKey);
      }
    }
    this.cache.set(key, {
      result,
      expiresAt: Date.now() + CACHE_TTL_MS,
    });
  }

  clearCache(): void {
    this.cache.clear();
  }

  async reverseGeocode(latitude: number, longitude: number): Promise<ReverseGeocodeResult> {
    if (!isValidLatLon(latitude, longitude)) {
      throw new BadRequestException(
        'Koordinat lokasi tidak valid. Latitude harus antara -90 dan 90, serta longitude antara -180 dan 180.',
      );
    }

    const key = this.getCacheKey(latitude, longitude);
    const cached = this.cache.get(key);
    if (cached && cached.expiresAt > Date.now()) {
      return { ...cached.result, latitude, longitude, cached: true };
    }
    if (cached) {
      this.cache.delete(key);
    }

    const fallback: Omit<ReverseGeocodeResult, 'cached'> = {
      resolved: false,
      latitude,
      longitude,
      label: null,
      village: null,
      district: null,
      city: null,
      province: null,
      country: null,
      adm4Code: null,
      source: 'none',
      message: 'Nama wilayah belum dapat diidentifikasi otomatis dari koordinat saat ini.',
    };

    try {
      const url = new URL(this.getBaseUrl());
      url.searchParams.set('format', 'jsonv2');
      url.searchParams.set('lat', String(latitude));
      url.searchParams.set('lon', String(longitude));
      url.searchParams.set('zoom', '14');
      url.searchParams.set('addressdetails', '1');
      url.searchParams.set('accept-language', 'id');

      const response = await fetch(url.toString(), {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'Agrowana/1.0 (Agricultural Weather Location Service)',
        },
        signal: AbortSignal.timeout(5000),
      });

      if (!response.ok) {
        this.logger.warn(`Reverse geocode mengembalikan HTTP ${response.status}.`);
        return { ...fallback, cached: false };
      }

      const raw = (await response.json()) as NominatimResponse;
      const addr = raw?.address ?? {};

      const village =
        cleanString(addr.village) ??
        cleanString(addr.suburb) ??
        cleanString(addr.hamlet) ??
        cleanString(addr.neighbourhood);
      const district =
        cleanString(addr.city_district) ??
        cleanString(addr.district) ??
        cleanString(addr.subdistrict) ??
        cleanString(addr.municipality);
      const city =
        cleanString(addr.city) ??
        cleanString(addr.town) ??
        cleanString(addr.regency) ??
        cleanString(addr.county);
      const province = cleanString(addr.state) ?? cleanString(addr.province);
      const country = cleanString(addr.country);

      // Susun label wilayah dari spesifik ke umum tanpa duplikasi
      const rawParts = [village, district, city, province].filter(
        (v): v is string => Boolean(v),
      );
      const uniqueParts: string[] = [];
      for (const part of rawParts) {
        if (!uniqueParts.some((p) => p.toLowerCase() === part.toLowerCase())) {
          uniqueParts.push(part);
        }
      }
      const label =
        uniqueParts.length > 0
          ? uniqueParts.slice(-3).join(', ')
          : cleanString(raw?.display_name)?.split(',').slice(0, 2).join(',').trim() || null;

      if (!label) {
        return { ...fallback, cached: false };
      }

      const result: Omit<ReverseGeocodeResult, 'cached'> = {
        resolved: true,
        latitude,
        longitude,
        label,
        village,
        district,
        city,
        province,
        country,
        adm4Code: null,
        source: 'nominatim',
      };
      this.setCache(key, result);
      return { ...result, cached: false };
    } catch (error) {
      this.logger.warn(
        `Reverse geocode gagal: ${error instanceof Error ? error.message : String(error)}`,
      );
      return { ...fallback, cached: false };
    }
  }
}

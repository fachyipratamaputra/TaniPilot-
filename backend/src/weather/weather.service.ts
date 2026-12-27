import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { FarmRepository } from '../database/repositories/farm.repository';
import { UsersRepository } from '../database/repositories/users.repository';

export type WeatherLocationSource =
  | 'device_gps'
  | 'profile_location'
  | 'manual'
  | 'orchard_block'
  | 'none';

export interface WeatherForecastResult {
  available: boolean;
  needsLocation: boolean;
  message?: string;
  source: 'open-meteo';
  locationSource: WeatherLocationSource;
  locationName: string | null;
  orchardId: string | null;
  blockId: string | null;
  coordinates: {
    latitude: number;
    longitude: number;
  } | null;
  timezone: string | null;
  fetchedAt: string;
  current: {
    time: string;
    temperatureC: number | null;
    relativeHumidityPct: number | null;
    weatherCode: number | null;
    conditionLabel: string;
    precipitationMm: number | null;
    rainMm: number | null;
    windSpeedKmh: number | null;
  } | null;
  daily: Array<{
    date: string;
    weatherCode: number | null;
    conditionLabel: string;
    tempMinC: number | null;
    tempMaxC: number | null;
    precipitationSumMm: number | null;
    precipitationProbabilityMaxPct: number | null;
    windSpeedMaxKmh: number | null;
  }>;
  hourlyPreview: Array<{
    time: string;
    temperatureC: number | null;
    relativeHumidityPct: number | null;
    weatherCode: number | null;
    conditionLabel: string;
    precipitationProbabilityPct: number | null;
    precipitationMm: number | null;
    windSpeedKmh: number | null;
  }>;
}

interface OpenMeteoRawResponse {
  timezone?: string;
  current?: {
    time?: string;
    temperature_2m?: number;
    relative_humidity_2m?: number;
    precipitation?: number;
    rain?: number;
    weather_code?: number;
    wind_speed_10m?: number;
  };
  hourly?: {
    time?: string[];
    temperature_2m?: Array<number | null>;
    relative_humidity_2m?: Array<number | null>;
    precipitation_probability?: Array<number | null>;
    precipitation?: Array<number | null>;
    weather_code?: Array<number | null>;
    wind_speed_10m?: Array<number | null>;
  };
  daily?: {
    time?: string[];
    weather_code?: Array<number | null>;
    temperature_2m_min?: Array<number | null>;
    temperature_2m_max?: Array<number | null>;
    precipitation_sum?: Array<number | null>;
    precipitation_probability_max?: Array<number | null>;
    wind_speed_10m_max?: Array<number | null>;
  };
}

function mapWmoWeatherCode(code: number | null | undefined): string {
  if (code === null || code === undefined || !Number.isFinite(code)) return 'Tidak diketahui';
  if (code === 0) return 'Cerah';
  if (code === 1) return 'Cerah berawan';
  if (code === 2) return 'Berawan sebagian';
  if (code === 3) return 'Mendung';
  if (code === 45 || code === 48) return 'Berkabut';
  if (code >= 51 && code <= 55) return 'Gerimis';
  if (code === 56 || code === 57) return 'Gerimis dingin';
  if (code === 61) return 'Hujan ringan';
  if (code === 63) return 'Hujan sedang';
  if (code === 65) return 'Hujan lebat';
  if (code === 66 || code === 67) return 'Hujan dingin';
  if (code >= 71 && code <= 77) return 'Salju';
  if (code === 80) return 'Hujan lokal ringan';
  if (code === 81) return 'Hujan lokal sedang';
  if (code === 82) return 'Hujan lokal lebat';
  if (code === 95) return 'Badai petir';
  if (code === 96 || code === 99) return 'Badai petir disertai es';
  return 'Bervariasi';
}

function isValidLatLon(lat: unknown, lon: unknown): lat is number {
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

@Injectable()
export class WeatherService {
  constructor(
    private readonly farm: FarmRepository,
    @Optional() private readonly users?: UsersRepository,
  ) {}

  async getForecastForOwner(
    ownerId: string,
    params: {
      orchardId?: string;
      blockId?: string;
      latitude?: number;
      longitude?: number;
      locationLabel?: string;
      locationSource?: Exclude<WeatherLocationSource, 'none' | 'orchard_block'>;
    },
  ): Promise<WeatherForecastResult> {
    let latitude: number | null = null;
    let longitude: number | null = null;
    let locationName: string | null = null;
    let resolvedOrchardId: string | null = null;
    let resolvedBlockId: string | null = null;
    let locationSource: WeatherLocationSource = 'none';

    const hasExplicitLat = params.latitude !== undefined && params.latitude !== null;
    const hasExplicitLon = params.longitude !== undefined && params.longitude !== null;

    if (hasExplicitLat || hasExplicitLon) {
      if (!isValidLatLon(params.latitude, params.longitude)) {
        throw new BadRequestException(
          'Koordinat lokasi tidak valid. Latitude harus antara -90 dan 90, serta longitude antara -180 dan 180.',
        );
      }
      latitude = params.latitude;
      longitude = params.longitude as number;
      locationSource = params.locationSource ?? 'device_gps';
      locationName =
        params.locationLabel?.trim() ||
        `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`;
    } else if (params.blockId) {
      const block = await this.farm.requireBlockWithOrchard(ownerId, params.blockId, {
        notFound: 'Blok kebun tidak ditemukan.',
        forbidden: 'Anda tidak memiliki akses ke blok kebun ini.',
      });
      resolvedBlockId = block.id;
      resolvedOrchardId = block.orchardId;
      locationName = `${block.orchard.name} (${block.name}) — ${block.orchard.location}`;
      latitude = block.latitude ?? block.orchard.latitude ?? null;
      longitude = block.longitude ?? block.orchard.longitude ?? null;
      if (latitude !== null && longitude !== null) {
        locationSource = 'orchard_block';
      }
    } else if (params.orchardId) {
      const orchard = await this.farm.getOrchard(ownerId, params.orchardId);
      resolvedOrchardId = orchard.id;
      locationName = `${orchard.name} — ${orchard.location}`;
      latitude = orchard.latitude ?? null;
      longitude = orchard.longitude ?? null;
      if (latitude !== null && longitude !== null) {
        locationSource = 'orchard_block';
      }
    } else {
      // Gunakan lokasi Pengelola Kebun dari profil Firestore (JANGAN fallback diam-diam ke koordinat blok kebun)
      let profile: { preferences: unknown } | null = null;
      if (this.users) {
        try {
          profile = await this.users.getProfile(ownerId);
        } catch (error) {
          if (!(error instanceof NotFoundException)) {
            throw error;
          }
        }
      }
      const prefs = (profile?.preferences as Record<string, unknown> | null) ?? null;
      const savedLoc =
        prefs?.weatherLocation && typeof prefs.weatherLocation === 'object'
          ? (prefs.weatherLocation as Record<string, unknown>)
          : null;
      const savedLat = typeof savedLoc?.latitude === 'number' ? savedLoc.latitude : null;
      const savedLon = typeof savedLoc?.longitude === 'number' ? savedLoc.longitude : null;
      if (savedLat !== null && savedLon !== null && isValidLatLon(savedLat, savedLon)) {
        latitude = savedLat;
        longitude = savedLon;
        locationSource = 'profile_location';
        locationName =
          typeof savedLoc?.label === 'string' && savedLoc.label.trim()
            ? savedLoc.label.trim()
            : `${savedLat.toFixed(4)}, ${savedLon.toFixed(4)}`;
      }
    }

    if (latitude === null || longitude === null) {
      return {
        available: false,
        needsLocation: true,
        message:
          'Lokasi Anda belum tersedia. Aktifkan izin lokasi perangkat (GPS) atau simpan lokasi Anda pada profil agar cuaca terkini dapat diambil secara akurat.',
        source: 'open-meteo',
        locationSource: 'none',
        locationName,
        orchardId: resolvedOrchardId,
        blockId: resolvedBlockId,
        coordinates: null,
        timezone: null,
        fetchedAt: new Date().toISOString(),
        current: null,
        daily: [],
        hourlyPreview: [],
      };
    }

    const url = new URL('https://api.open-meteo.com/v1/forecast');
    url.searchParams.set('latitude', String(latitude));
    url.searchParams.set('longitude', String(longitude));
    url.searchParams.set(
      'current',
      'temperature_2m,relative_humidity_2m,precipitation,rain,weather_code,wind_speed_10m',
    );
    url.searchParams.set(
      'hourly',
      'temperature_2m,relative_humidity_2m,precipitation_probability,precipitation,weather_code,wind_speed_10m',
    );
    url.searchParams.set(
      'daily',
      'weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_speed_10m_max',
    );
    url.searchParams.set('timezone', 'auto');
    url.searchParams.set('forecast_days', '7');

    let response: Response;
    try {
      response = await fetch(url.toString(), {
        signal: AbortSignal.timeout(10000),
      });
    } catch (error) {
      throw new ServiceUnavailableException(
        `Layanan cuaca sedang tidak dapat dihubungi saat ini: ${error instanceof Error ? error.message : String(error)}`,
      );
    }

    if (!response.ok) {
      throw new ServiceUnavailableException(
        `Layanan cuaca sementara mengembalikan kendala (status ${response.status}).`,
      );
    }

    const raw = (await response.json()) as OpenMeteoRawResponse;

    const dailyTimes = raw.daily?.time ?? [];
    const daily = dailyTimes.map((date, idx) => {
      const code = raw.daily?.weather_code?.[idx] ?? null;
      return {
        date,
        weatherCode: code,
        conditionLabel: mapWmoWeatherCode(code),
        tempMinC: raw.daily?.temperature_2m_min?.[idx] ?? null,
        tempMaxC: raw.daily?.temperature_2m_max?.[idx] ?? null,
        precipitationSumMm: raw.daily?.precipitation_sum?.[idx] ?? null,
        precipitationProbabilityMaxPct: raw.daily?.precipitation_probability_max?.[idx] ?? null,
        windSpeedMaxKmh: raw.daily?.wind_speed_10m_max?.[idx] ?? null,
      };
    });

    const hourlyTimes = raw.hourly?.time ?? [];
    const hourlyPreview = hourlyTimes.slice(0, 24).map((time, idx) => {
      const code = raw.hourly?.weather_code?.[idx] ?? null;
      return {
        time,
        temperatureC: raw.hourly?.temperature_2m?.[idx] ?? null,
        relativeHumidityPct: raw.hourly?.relative_humidity_2m?.[idx] ?? null,
        weatherCode: code,
        conditionLabel: mapWmoWeatherCode(code),
        precipitationProbabilityPct: raw.hourly?.precipitation_probability?.[idx] ?? null,
        precipitationMm: raw.hourly?.precipitation?.[idx] ?? null,
        windSpeedKmh: raw.hourly?.wind_speed_10m?.[idx] ?? null,
      };
    });

    const currentCode = raw.current?.weather_code ?? null;

    return {
      available: true,
      needsLocation: false,
      source: 'open-meteo',
      locationSource,
      locationName,
      orchardId: resolvedOrchardId,
      blockId: resolvedBlockId,
      coordinates: { latitude, longitude },
      timezone: raw.timezone ?? null,
      fetchedAt: new Date().toISOString(),
      current: raw.current
        ? {
            time: raw.current.time ?? new Date().toISOString(),
            temperatureC: raw.current.temperature_2m ?? null,
            relativeHumidityPct: raw.current.relative_humidity_2m ?? null,
            weatherCode: currentCode,
            conditionLabel: mapWmoWeatherCode(currentCode),
            precipitationMm: raw.current.precipitation ?? null,
            rainMm: raw.current.rain ?? null,
            windSpeedKmh: raw.current.wind_speed_10m ?? null,
          }
        : null,
      daily,
      hourlyPreview,
    };
  }
}

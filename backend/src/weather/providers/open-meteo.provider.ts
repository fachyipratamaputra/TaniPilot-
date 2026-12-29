import { Injectable } from '@nestjs/common';
import {
  isValidLatLon,
  toFiniteNumber,
  type WeatherLocationQuery,
  type WeatherProvider,
  type WeatherProviderOutput,
} from '../weather.types';

interface OpenMeteoRawResponse {
  timezone?: unknown;
  current?: {
    time?: unknown;
    temperature_2m?: unknown;
    relative_humidity_2m?: unknown;
    precipitation?: unknown;
    rain?: unknown;
    weather_code?: unknown;
    wind_speed_10m?: unknown;
  };
  hourly?: {
    time?: unknown;
    temperature_2m?: unknown;
    relative_humidity_2m?: unknown;
    precipitation_probability?: unknown;
    precipitation?: unknown;
    weather_code?: unknown;
    wind_speed_10m?: unknown;
  };
  daily?: {
    time?: unknown;
    weather_code?: unknown;
    temperature_2m_min?: unknown;
    temperature_2m_max?: unknown;
    precipitation_sum?: unknown;
    precipitation_probability_max?: unknown;
    wind_speed_10m_max?: unknown;
  };
}

export function mapWmoWeatherCode(code: number | null | undefined): string {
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

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

@Injectable()
export class OpenMeteoWeatherProvider implements WeatherProvider {
  readonly id = 'open-meteo' as const;
  readonly canonicalName = 'OPEN_METEO' as const;
  readonly displayName = 'Open-Meteo';

  private getBaseUrl(): string {
    const configured = process.env.OPEN_METEO_API_BASE_URL?.trim();
    return configured || 'https://api.open-meteo.com/v1/forecast';
  }

  canHandle(query: WeatherLocationQuery) {
    if (query.latitude === null || query.longitude === null || !isValidLatLon(query.latitude, query.longitude)) {
      return {
        ok: false,
        reason: 'Koordinat latitude/longitude belum tersedia atau tidak valid untuk Open-Meteo.',
        missingConfig: ['latitude', 'longitude'],
      };
    }
    return { ok: true };
  }

  async fetchForecast(
    query: WeatherLocationQuery,
    options?: { timeoutMs?: number },
  ): Promise<WeatherProviderOutput> {
    const check = this.canHandle(query);
    if (!check.ok || query.latitude === null || query.longitude === null) {
      throw new Error(check.reason ?? 'Koordinat tidak valid untuk Open-Meteo.');
    }

    const url = new URL(this.getBaseUrl());
    url.searchParams.set('latitude', String(query.latitude));
    url.searchParams.set('longitude', String(query.longitude));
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

    const timeoutMs = options?.timeoutMs ?? 10000;
    const response = await fetch(url.toString(), {
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!response.ok) {
      const error = new Error(`Open-Meteo mengembalikan status HTTP ${response.status}.`) as Error & {
        httpStatus?: number;
      };
      error.httpStatus = response.status;
      throw error;
    }

    let parsed: unknown;
    try {
      parsed = await response.json();
    } catch {
      throw new Error('Respons JSON dari Open-Meteo tidak valid atau kosong.');
    }

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Format respons Open-Meteo tidak valid (bukan objek JSON).');
    }

    const raw = parsed as OpenMeteoRawResponse;
    const dailyTimes = asArray(raw.daily?.time).filter((v): v is string => typeof v === 'string');
    const hourlyTimes = asArray(raw.hourly?.time).filter((v): v is string => typeof v === 'string');
    const hasCurrent = Boolean(raw.current && typeof raw.current === 'object' && !Array.isArray(raw.current));

    if (!hasCurrent && dailyTimes.length === 0 && hourlyTimes.length === 0) {
      throw new Error('Respons Open-Meteo tidak memuat data cuaca saat ini maupun prakiraan.');
    }

    const dailyWeatherCodes = asArray(raw.daily?.weather_code);
    const dailyTempMin = asArray(raw.daily?.temperature_2m_min);
    const dailyTempMax = asArray(raw.daily?.temperature_2m_max);
    const dailyPrecipSum = asArray(raw.daily?.precipitation_sum);
    const dailyPrecipProb = asArray(raw.daily?.precipitation_probability_max);
    const dailyWindMax = asArray(raw.daily?.wind_speed_10m_max);

    const daily = dailyTimes.map((date, idx) => {
      const code = toFiniteNumber(dailyWeatherCodes[idx]);
      return {
        date,
        weatherCode: code,
        conditionLabel: mapWmoWeatherCode(code),
        tempMinC: toFiniteNumber(dailyTempMin[idx]),
        tempMaxC: toFiniteNumber(dailyTempMax[idx]),
        precipitationSumMm: toFiniteNumber(dailyPrecipSum[idx]),
        precipitationProbabilityMaxPct: toFiniteNumber(dailyPrecipProb[idx]),
        windSpeedMaxKmh: toFiniteNumber(dailyWindMax[idx]),
      };
    });

    const hourlyTemp = asArray(raw.hourly?.temperature_2m);
    const hourlyHumidity = asArray(raw.hourly?.relative_humidity_2m);
    const hourlyProb = asArray(raw.hourly?.precipitation_probability);
    const hourlyPrecip = asArray(raw.hourly?.precipitation);
    const hourlyCode = asArray(raw.hourly?.weather_code);
    const hourlyWind = asArray(raw.hourly?.wind_speed_10m);

    const hourlyPreview = hourlyTimes.slice(0, 24).map((time, idx) => {
      const code = toFiniteNumber(hourlyCode[idx]);
      return {
        time,
        temperatureC: toFiniteNumber(hourlyTemp[idx]),
        relativeHumidityPct: toFiniteNumber(hourlyHumidity[idx]),
        weatherCode: code,
        conditionLabel: mapWmoWeatherCode(code),
        precipitationProbabilityPct: toFiniteNumber(hourlyProb[idx]),
        precipitationMm: toFiniteNumber(hourlyPrecip[idx]),
        windSpeedKmh: toFiniteNumber(hourlyWind[idx]),
      };
    });

    const currentCode = hasCurrent ? toFiniteNumber(raw.current?.weather_code) : null;
    const currentTime =
      hasCurrent && typeof raw.current?.time === 'string' && raw.current.time.trim()
        ? raw.current.time.trim()
        : null;
    const fetchedAt = new Date().toISOString();

    const current = hasCurrent
      ? {
          time: currentTime ?? fetchedAt,
          temperatureC: toFiniteNumber(raw.current?.temperature_2m),
          relativeHumidityPct: toFiniteNumber(raw.current?.relative_humidity_2m),
          weatherCode: currentCode,
          conditionLabel: mapWmoWeatherCode(currentCode),
          precipitationMm: toFiniteNumber(raw.current?.precipitation),
          rainMm: toFiniteNumber(raw.current?.rain),
          windSpeedKmh: toFiniteNumber(raw.current?.wind_speed_10m),
        }
      : null;

    const limitations: string[] = [
      'Data berasal dari model prakiraan/pengamatan cuaca Open-Meteo dan bukan pengukuran kelembapan tanah langsung di blok kebun.',
    ];
    if (!current || current.temperatureC === null || current.relativeHumidityPct === null) {
      limitations.push('Sebagian parameter cuaca saat ini tidak tersedia dari respons Open-Meteo.');
    }

    const isPartial = !current || current.temperatureC === null || current.relativeHumidityPct === null;

    return {
      provider: this.canonicalName,
      source: this.id,
      available: true,
      dataQuality: isPartial ? 'PARTIAL' : 'AVAILABLE',
      locationName: query.locationName,
      adm4Code: query.adm4Code,
      coordinates: { latitude: query.latitude, longitude: query.longitude },
      timezone: typeof raw.timezone === 'string' && raw.timezone.trim() ? raw.timezone.trim() : null,
      forecastTime: currentTime ?? daily[0]?.date ?? hourlyPreview[0]?.time ?? null,
      analysisDate: null,
      fetchedAt,
      current,
      daily,
      hourlyPreview,
      limitations,
    };
  }
}

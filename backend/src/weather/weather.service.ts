import {
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';

export interface WeatherForecastResult {
  available: boolean;
  needsLocation: boolean;
  message?: string;
  source: 'open-meteo';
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
    precipitationMm: number | null;
    rainMm: number | null;
    windSpeedKmh: number | null;
  } | null;
  daily: Array<{
    date: string;
    tempMinC: number | null;
    tempMaxC: number | null;
    precipitationSumMm: number | null;
    precipitationProbabilityMaxPct: number | null;
    windSpeedMaxKmh: number | null;
  }>;
  hourlyPreview: Array<{
    time: string;
    temperatureC: number | null;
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
    precipitation?: number;
    rain?: number;
    wind_speed_10m?: number;
  };
  hourly?: {
    time?: string[];
    temperature_2m?: Array<number | null>;
    precipitation_probability?: Array<number | null>;
    precipitation?: Array<number | null>;
    wind_speed_10m?: Array<number | null>;
  };
  daily?: {
    time?: string[];
    temperature_2m_min?: Array<number | null>;
    temperature_2m_max?: Array<number | null>;
    precipitation_sum?: Array<number | null>;
    precipitation_probability_max?: Array<number | null>;
    wind_speed_10m_max?: Array<number | null>;
  };
}

@Injectable()
export class WeatherService {
  constructor(private readonly prisma: PrismaService) {}

  async getForecastForOwner(
    ownerId: string,
    params: { orchardId?: string; blockId?: string },
  ): Promise<WeatherForecastResult> {
    let latitude: number | null = null;
    let longitude: number | null = null;
    let locationName: string | null = null;
    let resolvedOrchardId: string | null = null;
    let resolvedBlockId: string | null = null;

    if (params.blockId) {
      const block = await this.prisma.block.findUnique({
        where: { id: params.blockId },
        include: { orchard: true },
      });
      if (!block) {
        throw new NotFoundException('Blok kebun tidak ditemukan.');
      }
      if (block.ownerId !== ownerId) {
        throw new ForbiddenException('Anda tidak memiliki akses ke blok kebun ini.');
      }
      resolvedBlockId = block.id;
      resolvedOrchardId = block.orchardId;
      locationName = `${block.orchard.name} (${block.name}) — ${block.orchard.location}`;
      latitude = block.latitude ?? block.orchard.latitude ?? null;
      longitude = block.longitude ?? block.orchard.longitude ?? null;
    } else if (params.orchardId) {
      const orchard = await this.prisma.orchard.findUnique({
        where: { id: params.orchardId },
      });
      if (!orchard) {
        throw new NotFoundException('Data kebun tidak ditemukan.');
      }
      if (orchard.ownerId !== ownerId) {
        throw new ForbiddenException('Anda tidak memiliki akses ke kebun ini.');
      }
      resolvedOrchardId = orchard.id;
      locationName = `${orchard.name} — ${orchard.location}`;
      latitude = orchard.latitude ?? null;
      longitude = orchard.longitude ?? null;
    } else {
      const orchards = await this.prisma.orchard.findMany({
        where: { ownerId, isSimulation: false },
        orderBy: { createdAt: 'asc' },
      });
      const orchardWithCoords = orchards.find(
        (o) => typeof o.latitude === 'number' && typeof o.longitude === 'number',
      );
      const targetOrchard = orchardWithCoords ?? orchards[0] ?? null;
      if (targetOrchard) {
        resolvedOrchardId = targetOrchard.id;
        locationName = `${targetOrchard.name} — ${targetOrchard.location}`;
        latitude = targetOrchard.latitude ?? null;
        longitude = targetOrchard.longitude ?? null;
      }
    }

    if (latitude === null || longitude === null) {
      return {
        available: false,
        needsLocation: true,
        message:
          'Koordinat lokasi kebun/blok (latitude & longitude) belum tersedia. Silakan lengkapi koordinat kebun terlebih dahulu agar prakiraan cuaca Open-Meteo dapat diambil tanpa perkiraan lokasi.',
        source: 'open-meteo',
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
    url.searchParams.set('current', 'temperature_2m,precipitation,rain,wind_speed_10m');
    url.searchParams.set(
      'hourly',
      'temperature_2m,precipitation_probability,precipitation,wind_speed_10m',
    );
    url.searchParams.set(
      'daily',
      'temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_speed_10m_max',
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
        `Gagal menghubungi layanan cuaca Open-Meteo: ${error instanceof Error ? error.message : String(error)}`,
      );
    }

    if (!response.ok) {
      throw new ServiceUnavailableException(
        `Open-Meteo mengembalikan status HTTP ${response.status}.`,
      );
    }

    const raw = (await response.json()) as OpenMeteoRawResponse;

    const dailyTimes = raw.daily?.time ?? [];
    const daily = dailyTimes.map((date, idx) => ({
      date,
      tempMinC: raw.daily?.temperature_2m_min?.[idx] ?? null,
      tempMaxC: raw.daily?.temperature_2m_max?.[idx] ?? null,
      precipitationSumMm: raw.daily?.precipitation_sum?.[idx] ?? null,
      precipitationProbabilityMaxPct: raw.daily?.precipitation_probability_max?.[idx] ?? null,
      windSpeedMaxKmh: raw.daily?.wind_speed_10m_max?.[idx] ?? null,
    }));

    const hourlyTimes = raw.hourly?.time ?? [];
    const hourlyPreview = hourlyTimes.slice(0, 24).map((time, idx) => ({
      time,
      temperatureC: raw.hourly?.temperature_2m?.[idx] ?? null,
      precipitationProbabilityPct: raw.hourly?.precipitation_probability?.[idx] ?? null,
      precipitationMm: raw.hourly?.precipitation?.[idx] ?? null,
      windSpeedKmh: raw.hourly?.wind_speed_10m?.[idx] ?? null,
    }));

    return {
      available: true,
      needsLocation: false,
      source: 'open-meteo',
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

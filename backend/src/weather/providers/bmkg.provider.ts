import { Injectable } from '@nestjs/common';
import {
  normalizeAdm4Code,
  toFiniteNumber,
  type WeatherDailyForecast,
  type WeatherHourlyForecast,
  type WeatherLocationQuery,
  type WeatherProvider,
  type WeatherProviderOutput,
} from '../weather.types';

interface BmkgLocationRaw {
  adm1?: unknown;
  adm2?: unknown;
  adm3?: unknown;
  adm4?: unknown;
  provinsi?: unknown;
  kotkab?: unknown;
  kecamatan?: unknown;
  desa?: unknown;
  lat?: unknown;
  lon?: unknown;
  timezone?: unknown;
}

interface BmkgForecastItemRaw {
  datetime?: unknown;
  local_datetime?: unknown;
  utc_datetime?: unknown;
  analysis_date?: unknown;
  t?: unknown;
  hu?: unknown;
  tcc?: unknown;
  tp?: unknown;
  weather?: unknown;
  weather_desc?: unknown;
  weather_desc_en?: unknown;
  ws?: unknown;
  wd?: unknown;
}

interface BmkgRawResponse {
  lokasi?: BmkgLocationRaw;
  data?: Array<{
    lokasi?: BmkgLocationRaw;
    cuaca?: unknown;
  }>;
}

function mapBmkgWeatherCode(code: number | null): string {
  if (code === null) return 'Tidak diketahui';
  if (code === 0 || code === 1) return 'Cerah';
  if (code === 2) return 'Cerah Berawan';
  if (code === 3) return 'Berawan';
  if (code === 4) return 'Berawan Tebal';
  if (code === 10) return 'Udara Kabur';
  if (code === 45) return 'Kabut';
  if (code === 60 || code === 61) return 'Hujan Ringan';
  if (code === 63) return 'Hujan Sedang';
  if (code === 65) return 'Hujan Lebat';
  if (code === 95 || code === 96 || code === 99) return 'Hujan Petir';
  return 'Bervariasi';
}

function flattenBmkgEntries(rawCuaca: unknown): BmkgForecastItemRaw[] {
  if (!Array.isArray(rawCuaca)) return [];
  const entries: BmkgForecastItemRaw[] = [];
  for (const group of rawCuaca) {
    if (Array.isArray(group)) {
      for (const item of group) {
        if (item && typeof item === 'object' && !Array.isArray(item)) {
          entries.push(item as BmkgForecastItemRaw);
        }
      }
    } else if (group && typeof group === 'object') {
      entries.push(group as BmkgForecastItemRaw);
    }
  }
  return entries;
}

function resolveForecastTime(entry: BmkgForecastItemRaw): string | null {
  if (typeof entry.local_datetime === 'string' && entry.local_datetime.trim()) {
    return entry.local_datetime.trim();
  }
  if (typeof entry.datetime === 'string' && entry.datetime.trim()) {
    return entry.datetime.trim();
  }
  if (typeof entry.utc_datetime === 'string' && entry.utc_datetime.trim()) {
    return entry.utc_datetime.trim();
  }
  return null;
}

function parseEntryTimestampMs(entry: BmkgForecastItemRaw): number | null {
  if (typeof entry.datetime === 'string' && entry.datetime.trim()) {
    const ms = Date.parse(entry.datetime.trim());
    if (Number.isFinite(ms)) return ms;
  }
  if (typeof entry.utc_datetime === 'string' && entry.utc_datetime.trim()) {
    const iso = `${entry.utc_datetime.trim().replace(' ', 'T')}Z`;
    const ms = Date.parse(iso);
    if (Number.isFinite(ms)) return ms;
  }
  return null;
}

function buildBmkgLocationLabel(loc: BmkgLocationRaw | undefined, fallback: string | null): string | null {
  if (!loc) return fallback;
  const parts = [loc.desa, loc.kecamatan, loc.kotkab, loc.provinsi]
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .map((v) => v.trim());
  if (parts.length === 0) return fallback;
  const area = parts.join(', ');
  return fallback && !fallback.includes(area) ? `${fallback} (${area})` : area;
}

function selectClosestEntry(entries: BmkgForecastItemRaw[], nowMs: number): BmkgForecastItemRaw {
  let best = entries[0];
  let bestDiff = Number.POSITIVE_INFINITY;
  for (const entry of entries) {
    const ts = parseEntryTimestampMs(entry);
    if (ts === null) continue;
    const diff = Math.abs(ts - nowMs);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = entry;
    }
  }
  return best;
}

function aggregateDaily(entries: BmkgForecastItemRaw[]): WeatherDailyForecast[] {
  const byDate = new Map<
    string,
    {
      temps: number[];
      winds: number[];
      precips: number[];
      codes: Array<{ code: number | null; label: string }>;
    }
  >();

  for (const entry of entries) {
    const timeStr = resolveForecastTime(entry);
    if (!timeStr) continue;
    const dateKey = timeStr.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) continue;

    let bucket = byDate.get(dateKey);
    if (!bucket) {
      bucket = { temps: [], winds: [], precips: [], codes: [] };
      byDate.set(dateKey, bucket);
    }

    const temp = toFiniteNumber(entry.t);
    if (temp !== null) bucket.temps.push(temp);
    const wind = toFiniteNumber(entry.ws);
    if (wind !== null) bucket.winds.push(wind);
    // Hanya akumulasi tp bila benar-benar tersedia sebagai angka — jangan mengarang 0!
    const precip = toFiniteNumber(entry.tp);
    if (precip !== null) bucket.precips.push(precip);

    const code = toFiniteNumber(entry.weather);
    const label =
      typeof entry.weather_desc === 'string' && entry.weather_desc.trim()
        ? entry.weather_desc.trim()
        : mapBmkgWeatherCode(code);
    bucket.codes.push({ code, label });
  }

  return Array.from(byDate.entries()).map(([date, bucket]) => {
    const mid = bucket.codes[Math.floor(bucket.codes.length / 2)] ?? bucket.codes[0];
    return {
      date,
      weatherCode: mid?.code ?? null,
      conditionLabel: mid?.label ?? 'Tidak diketahui',
      tempMinC: bucket.temps.length > 0 ? Math.min(...bucket.temps) : null,
      tempMaxC: bucket.temps.length > 0 ? Math.max(...bucket.temps) : null,
      precipitationSumMm:
        bucket.precips.length > 0
          ? Number(bucket.precips.reduce((sum, val) => sum + val, 0).toFixed(2))
          : null,
      precipitationProbabilityMaxPct: null,
      windSpeedMaxKmh: bucket.winds.length > 0 ? Math.max(...bucket.winds) : null,
    };
  });
}

@Injectable()
export class BmkgWeatherProvider implements WeatherProvider {
  readonly id = 'bmkg' as const;
  readonly canonicalName = 'BMKG' as const;
  readonly displayName = 'BMKG';

  private getBaseUrl(): string {
    const configured = process.env.BMKG_API_BASE_URL?.trim();
    return configured || 'https://api.bmkg.go.id/publik/prakiraan-cuaca';
  }

  canHandle(query: WeatherLocationQuery) {
    const adm4 = normalizeAdm4Code(query.adm4Code);
    if (!adm4) {
      return {
        ok: false,
        reason:
          'Kode wilayah desa/kelurahan (ADM4) belum dikonfigurasi untuk lokasi ini. API BMKG memerlukan kode ADM4 Kemendagri (format XX.XX.XX.XXXX) dan tidak dapat menebak dari koordinat.',
        missingConfig: ['adm4Code'],
      };
    }
    return { ok: true };
  }

  async fetchForecast(
    query: WeatherLocationQuery,
    options?: { timeoutMs?: number },
  ): Promise<WeatherProviderOutput> {
    const adm4 = normalizeAdm4Code(query.adm4Code);
    if (!adm4) {
      throw new Error(
        'Kode wilayah desa/kelurahan (ADM4) belum tersedia atau tidak valid untuk BMKG.',
      );
    }

    const url = new URL(this.getBaseUrl());
    url.searchParams.set('adm4', adm4);

    const timeoutMs = options?.timeoutMs ?? 10000;
    const response = await fetch(url.toString(), {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'TaniPilot/1.0 (Agricultural Weather Integration)',
      },
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!response.ok) {
      const error = new Error(
        response.status === 404
          ? `Lokasi BMKG untuk kode wilayah ADM4 ${adm4} tidak ditemukan (HTTP 404).`
          : `BMKG mengembalikan status HTTP ${response.status}.`,
      ) as Error & { httpStatus?: number };
      error.httpStatus = response.status;
      throw error;
    }

    const text = await response.text();
    if (!text.trim()) {
      throw new Error('Respons dari BMKG kosong.');
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new Error('Respons JSON dari BMKG tidak valid.');
    }

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Format respons BMKG tidak valid (bukan objek JSON).');
    }

    const raw = parsed as BmkgRawResponse;
    const dataBlock = Array.isArray(raw.data) && raw.data.length > 0 ? raw.data[0] : null;
    if (!dataBlock || typeof dataBlock !== 'object') {
      throw new Error(`Data prakiraan BMKG untuk kode ADM4 ${adm4} tidak tersedia atau kosong.`);
    }

    const entries = flattenBmkgEntries(dataBlock.cuaca);
    if (entries.length === 0) {
      throw new Error(`Array prakiraan cuaca BMKG untuk kode ADM4 ${adm4} kosong.`);
    }

    const locMeta = raw.lokasi ?? dataBlock.lokasi;
    const lat = toFiniteNumber(locMeta?.lat);
    const lon = toFiniteNumber(locMeta?.lon);
    const resolvedTimezone =
      typeof raw.lokasi?.timezone === 'string' && raw.lokasi.timezone.trim()
        ? raw.lokasi.timezone.trim()
        : typeof dataBlock.lokasi?.timezone === 'string' && dataBlock.lokasi.timezone.trim()
          ? dataBlock.lokasi.timezone.trim()
          : null;

    const fetchedAt = new Date().toISOString();
    const selected = selectClosestEntry(entries, Date.now());
    const currentCode = toFiniteNumber(selected.weather);
    const currentLabel =
      typeof selected.weather_desc === 'string' && selected.weather_desc.trim()
        ? selected.weather_desc.trim()
        : mapBmkgWeatherCode(currentCode);
    const forecastTime = resolveForecastTime(selected) ?? fetchedAt;
    const analysisDate =
      typeof selected.analysis_date === 'string' && selected.analysis_date.trim()
        ? selected.analysis_date.trim()
        : null;
    const precipitationMm = toFiniteNumber(selected.tp);

    const hourlyPreview: WeatherHourlyForecast[] = entries.slice(0, 24).map((entry) => {
      const code = toFiniteNumber(entry.weather);
      const label =
        typeof entry.weather_desc === 'string' && entry.weather_desc.trim()
          ? entry.weather_desc.trim()
          : mapBmkgWeatherCode(code);
      return {
        time: resolveForecastTime(entry) ?? fetchedAt,
        temperatureC: toFiniteNumber(entry.t),
        relativeHumidityPct: toFiniteNumber(entry.hu),
        weatherCode: code,
        conditionLabel: label,
        precipitationProbabilityPct: null,
        precipitationMm: toFiniteNumber(entry.tp),
        windSpeedKmh: toFiniteNumber(entry.ws),
        windDirection: typeof entry.wd === 'string' && entry.wd.trim() ? entry.wd.trim() : null,
      };
    });

    const daily = aggregateDaily(entries);
    const hasAnyPrecipData = entries.some((entry) => toFiniteNumber(entry.tp) !== null);

    const limitations: string[] = [
      'Data berasal dari API Prakiraan Cuaca Terbuka BMKG tingkat desa/kelurahan (interval 3 jam) dan bukan pengukuran kelembapan tanah langsung di blok kebun.',
    ];
    if (!hasAnyPrecipData) {
      limitations.push(
        'Nilai curah hujan numerik (tp, mm) tidak disertakan oleh respons BMKG pada periode ini sehingga ditandai null (tidak diketahui, bukan 0 mm).',
      );
    }

    const tempVal = toFiniteNumber(selected.t);
    const humVal = toFiniteNumber(selected.hu);
    const isPartial = tempVal === null || humVal === null || !hasAnyPrecipData;

    return {
      provider: this.canonicalName,
      source: this.id,
      available: true,
      dataQuality: isPartial ? 'PARTIAL' : 'AVAILABLE',
      locationName: buildBmkgLocationLabel(locMeta, query.locationName),
      adm4Code:
        typeof locMeta?.adm4 === 'string' && locMeta.adm4.trim()
          ? locMeta.adm4.trim()
          : adm4,
      coordinates:
        lat !== null && lon !== null
          ? { latitude: lat, longitude: lon }
          : query.latitude !== null && query.longitude !== null
            ? { latitude: query.latitude, longitude: query.longitude }
            : null,
      timezone: resolvedTimezone,
      forecastTime,
      analysisDate,
      fetchedAt,
      current: {
        time: forecastTime,
        temperatureC: tempVal,
        relativeHumidityPct: humVal,
        weatherCode: currentCode,
        conditionLabel: currentLabel,
        precipitationMm,
        rainMm: null,
        windSpeedKmh: toFiniteNumber(selected.ws),
        windDirection: typeof selected.wd === 'string' && selected.wd.trim() ? selected.wd.trim() : null,
        cloudCoverPct: toFiniteNumber(selected.tcc),
      },
      daily,
      hourlyPreview,
      limitations,
    };
  }
}

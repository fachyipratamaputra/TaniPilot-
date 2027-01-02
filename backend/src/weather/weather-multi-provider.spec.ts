import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import type { GetWeatherDataInput } from '../ai/contracts/external-modules.contracts';
import { buildToolResultSummary } from '../ai/tools/tool-evidence.sanitizer';
import { ToolRegistryService } from '../ai/tools/tool-registry.service';
import type { FunctionCallingService } from '../ai/function-calling.service';
import type { FarmRepository } from '../database/repositories/farm.repository';
import type { UsersRepository } from '../database/repositories/users.repository';
import { BmkgWeatherProvider } from './providers/bmkg.provider';
import { OpenMeteoWeatherProvider } from './providers/open-meteo.provider';
import { WeatherService } from './weather.service';
import { normalizeAdm4Code, parseWeatherProviderMode } from './weather.types';

const OWNER_ID = '11111111-1111-4111-8111-111111111111';
const ORCHARD_ID = '22222222-2222-4222-8222-222222222222';
const BLOCK_ID = '33333333-3333-4333-8333-333333333333';

function makeOpenMeteoJson(overrides?: Partial<{ temp: number; humidity: number; precip: number; wind: number; code: number }>) {
  return {
    timezone: 'Asia/Jakarta',
    current: {
      time: '2026-12-30T00:15',
      temperature_2m: overrides?.temp ?? 22.5,
      relative_humidity_2m: overrides?.humidity ?? 91,
      precipitation: overrides?.precip ?? 0.4,
      rain: overrides?.precip ?? 0.4,
      weather_code: overrides?.code ?? 61,
      wind_speed_10m: overrides?.wind ?? 5.5,
    },
    daily: {
      time: ['2026-12-30'],
      weather_code: [61],
      temperature_2m_min: [19],
      temperature_2m_max: [27],
      precipitation_sum: [4.5],
      precipitation_probability_max: [80],
      wind_speed_10m_max: [12],
    },
    hourly: {
      time: ['2026-12-30T00:00'],
      temperature_2m: [22.5],
      relative_humidity_2m: [91],
      precipitation_probability: [75],
      precipitation: [0.4],
      weather_code: [61],
      wind_speed_10m: [5.5],
    },
  };
}

function makeBmkgJson(options?: { includeTp?: boolean; tp?: number; temp?: number; hu?: number; ws?: number }) {
  const nowIso = new Date().toISOString();
  const baseEntry: Record<string, unknown> = {
    datetime: nowIso,
    local_datetime: '2026-12-30 00:00:00',
    utc_datetime: '2026-12-29 17:00:00',
    analysis_date: '2026-12-29T12:00:00',
    t: options?.temp ?? 26,
    hu: options?.hu ?? 92,
    tcc: 93,
    weather: 3,
    weather_desc: 'Berawan',
    weather_desc_en: 'Mostly Cloudy',
    ws: options?.ws ?? 7.2,
    wd: 'W',
  };
  if (options?.includeTp) {
    baseEntry.tp = options.tp ?? 0.2;
  }

  return {
    lokasi: {
      adm1: '31',
      adm2: '31.71',
      adm3: '31.71.01',
      adm4: '31.71.01.1001',
      provinsi: 'DKI Jakarta',
      kotkab: 'Kota Adm. Jakarta Pusat',
      kecamatan: 'Gambir',
      desa: 'Gambir',
      lon: 106.8267,
      lat: -6.1764,
      timezone: 'Asia/Jakarta',
    },
    data: [
      {
        lokasi: {
          adm4: '31.71.01.1001',
          timezone: '+0700',
        },
        cuaca: [[baseEntry]],
      },
    ],
  };
}

function makeMockFarm(orchardOverrides?: Record<string, unknown>, blockOverrides?: Record<string, unknown>) {
  const orchard = {
    id: ORCHARD_ID,
    ownerId: OWNER_ID,
    name: 'Kebun Jeruk Batu',
    location: 'Batu, Malang',
    latitude: -7.8671,
    longitude: 112.5239,
    adm4Code: '31.71.01.1001',
    primaryCrop: 'CITRUS',
    ...orchardOverrides,
  };
  const block = {
    id: BLOCK_ID,
    orchardId: ORCHARD_ID,
    ownerId: OWNER_ID,
    name: 'BLOK-JERUK-01',
    latitude: null,
    longitude: null,
    adm4Code: null,
    orchard,
    ...blockOverrides,
  };
  return {
    getOrchard: jest.fn().mockResolvedValue(orchard),
    requireBlockWithOrchard: jest.fn().mockResolvedValue(block),
    listOrchards: jest.fn().mockResolvedValue([orchard]),
  } as unknown as FarmRepository;
}

describe('Multi-Provider Weather API (Open-Meteo + BMKG)', () => {
  const originalFetch = global.fetch;
  const originalEnvProvider = process.env.WEATHER_PROVIDER;
  const originalEnvFallback = process.env.WEATHER_FALLBACK_ENABLED;

  beforeEach(() => {
    delete process.env.WEATHER_PROVIDER;
    delete process.env.WEATHER_FALLBACK_ENABLED;
  });

  afterEach(() => {
    global.fetch = originalFetch;
    if (originalEnvProvider === undefined) delete process.env.WEATHER_PROVIDER;
    else process.env.WEATHER_PROVIDER = originalEnvProvider;
    if (originalEnvFallback === undefined) delete process.env.WEATHER_FALLBACK_ENABLED;
    else process.env.WEATHER_FALLBACK_ENABLED = originalEnvFallback;
    jest.restoreAllMocks();
  });

  describe('Helper validasi ADM4 dan mode provider', () => {
    it('normalizes valid dotted and 10-digit ADM4 codes and rejects invalid inputs', () => {
      expect(normalizeAdm4Code('31.71.01.1001')).toBe('31.71.01.1001');
      expect(normalizeAdm4Code('3171011001')).toBe('31.71.01.1001');
      expect(normalizeAdm4Code('31.71')).toBeNull();
      expect(normalizeAdm4Code('abc')).toBeNull();
      expect(normalizeAdm4Code(null)).toBeNull();
    });

    it('parses provider mode values safely', () => {
      expect(parseWeatherProviderMode('bmkg')).toBe('bmkg');
      expect(parseWeatherProviderMode('OPEN_METEO')).toBe('open-meteo');
      expect(parseWeatherProviderMode('auto')).toBe('auto');
      expect(parseWeatherProviderMode('unknown')).toBeNull();
    });
  });

  describe('A. OpenMeteoWeatherProvider', () => {
    it('fetches and normalizes valid Open-Meteo data', async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => makeOpenMeteoJson(),
      }) as unknown as typeof fetch;

      const provider = new OpenMeteoWeatherProvider();
      const result = await provider.fetchForecast({
        orchardId: ORCHARD_ID,
        blockId: BLOCK_ID,
        locationName: 'Kebun Jeruk Batu',
        locationSource: 'orchard_block',
        latitude: -7.8671,
        longitude: 112.5239,
        adm4Code: null,
      });

      expect(result.provider).toBe('OPEN_METEO');
      expect(result.source).toBe('open-meteo');
      expect(result.dataQuality).toBe('AVAILABLE');
      expect(result.current?.temperatureC).toBe(22.5);
      expect(result.current?.relativeHumidityPct).toBe(91);
      expect(result.current?.precipitationMm).toBe(0.4);
      expect(result.current?.windSpeedKmh).toBe(5.5);
      expect(result.forecastTime).toBe('2026-12-30T00:15');
    });

    it('handles HTTP error, timeout, and malformed JSON', async () => {
      const provider = new OpenMeteoWeatherProvider();
      const query = {
        orchardId: null,
        blockId: null,
        locationName: 'Test',
        locationSource: 'manual' as const,
        latitude: -7.86,
        longitude: 112.52,
        adm4Code: null,
      };

      global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 503 }) as unknown as typeof fetch;
      await expect(provider.fetchForecast(query)).rejects.toThrow(/HTTP 503/);

      global.fetch = jest.fn().mockRejectedValue(new DOMException('Timeout', 'TimeoutError')) as unknown as typeof fetch;
      await expect(provider.fetchForecast(query)).rejects.toThrow(/Timeout/);

      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({}),
      }) as unknown as typeof fetch;
      await expect(provider.fetchForecast(query)).rejects.toThrow(/tidak memuat data cuaca/);
    });
  });

  describe('B. BmkgWeatherProvider', () => {
    it('parses BMKG JSON accurately without fabricating missing tp as 0', async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        text: async () => JSON.stringify(makeBmkgJson({ includeTp: false })),
      }) as unknown as typeof fetch;

      const provider = new BmkgWeatherProvider();
      const result = await provider.fetchForecast({
        orchardId: ORCHARD_ID,
        blockId: BLOCK_ID,
        locationName: 'Kebun Demo',
        locationSource: 'orchard_block',
        latitude: null,
        longitude: null,
        adm4Code: '31.71.01.1001',
      });

      expect(result.provider).toBe('BMKG');
      expect(result.source).toBe('bmkg');
      expect(result.adm4Code).toBe('31.71.01.1001');
      expect(result.current?.temperatureC).toBe(26);
      expect(result.current?.relativeHumidityPct).toBe(92);
      expect(result.current?.conditionLabel).toBe('Berawan');
      expect(result.current?.windSpeedKmh).toBe(7.2);
      // Nilai tp absen -> WAJIB null, bukan 0!
      expect(result.current?.precipitationMm).toBeNull();
      expect(result.analysisDate).toBe('2026-12-29T12:00:00');
      expect(result.dataQuality).toBe('PARTIAL');
      expect(result.limitations.some((l) => l.includes('null'))).toBe(true);
    });

    it('preserves real numeric tp including 0', async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        text: async () => JSON.stringify(makeBmkgJson({ includeTp: true, tp: 0 })),
      }) as unknown as typeof fetch;

      const provider = new BmkgWeatherProvider();
      const result = await provider.fetchForecast({
        orchardId: null,
        blockId: null,
        locationName: null,
        locationSource: 'manual',
        latitude: null,
        longitude: null,
        adm4Code: '31.71.01.1001',
      });

      expect(result.current?.precipitationMm).toBe(0);
      expect(result.dataQuality).toBe('AVAILABLE');
    });

    it('reports missing ADM4 in canHandle without guessing from coordinates', () => {
      const provider = new BmkgWeatherProvider();
      const check = provider.canHandle({
        orchardId: ORCHARD_ID,
        blockId: BLOCK_ID,
        locationName: 'Kebun Tanpa ADM4',
        locationSource: 'orchard_block',
        latitude: -7.86,
        longitude: 112.52,
        adm4Code: null,
      });
      expect(check.ok).toBe(false);
      expect(check.missingConfig).toContain('adm4Code');
    });

    it('handles HTTP 404, timeout, empty body, and invalid JSON', async () => {
      const provider = new BmkgWeatherProvider();
      const query = {
        orchardId: null,
        blockId: null,
        locationName: null,
        locationSource: 'manual' as const,
        latitude: null,
        longitude: null,
        adm4Code: '31.71.01.1001',
      };

      global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 404 }) as unknown as typeof fetch;
      await expect(provider.fetchForecast(query)).rejects.toThrow(/tidak ditemukan/);

      global.fetch = jest.fn().mockRejectedValue(new DOMException('Timeout', 'TimeoutError')) as unknown as typeof fetch;
      await expect(provider.fetchForecast(query)).rejects.toThrow(/Timeout/);

      global.fetch = jest.fn().mockResolvedValue({ ok: true, text: async () => '   ' }) as unknown as typeof fetch;
      await expect(provider.fetchForecast(query)).rejects.toThrow(/kosong/);

      global.fetch = jest.fn().mockResolvedValue({ ok: true, text: async () => '{bad json' }) as unknown as typeof fetch;
      await expect(provider.fetchForecast(query)).rejects.toThrow(/tidak valid/);

      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        text: async () => JSON.stringify({ data: [] }),
      }) as unknown as typeof fetch;
      await expect(provider.fetchForecast(query)).rejects.toThrow(/tidak tersedia atau kosong/);
    });
  });

  describe('C. WeatherService Multi-Provider & Fallback', () => {
    it('selects BMKG explicitly and preserves BMKG metadata', async () => {
      const fetchMock = jest.fn().mockResolvedValue({
        ok: true,
        text: async () => JSON.stringify(makeBmkgJson({ includeTp: true, tp: 1.5 })),
      });
      global.fetch = fetchMock as unknown as typeof fetch;

      const service = new WeatherService(makeMockFarm());
      const res = await service.getForecastForOwner(OWNER_ID, {
        blockId: BLOCK_ID,
        provider: 'bmkg',
      });

      expect(res.available).toBe(true);
      expect(res.provider).toBe('BMKG');
      expect(res.source).toBe('bmkg');
      expect(res.requestedProvider).toBe('bmkg');
      expect(res.fallbackUsed).toBe(false);
      expect(res.providerAttempts).toHaveLength(1);
      expect(res.providerAttempts[0]).toMatchObject({ provider: 'bmkg', status: 'SUCCESS' });
      expect(new URL(String(fetchMock.mock.calls[0][0])).searchParams.get('adm4')).toBe(
        '31.71.01.1001',
      );
    });

    it('resolves the selected block ADM4 even when the request also contains GPS coordinates', async () => {
      const farm = makeMockFarm({ latitude: -6.1764, longitude: 106.8267 });
      const fetchMock = jest.fn().mockResolvedValue({
        ok: true,
        text: async () => JSON.stringify(makeBmkgJson({ includeTp: true, tp: 0.4 })),
      });
      global.fetch = fetchMock as unknown as typeof fetch;

      const service = new WeatherService(farm);
      const result = await service.getForecastForOwner(OWNER_ID, {
        orchardId: ORCHARD_ID,
        blockId: BLOCK_ID,
        latitude: -7.91,
        longitude: 112.57,
        adm4Code: '31.71.01.1001',
        provider: 'bmkg',
        fallback: true,
      });

      expect(farm.requireBlockWithOrchard).toHaveBeenCalledWith(
        OWNER_ID,
        BLOCK_ID,
        expect.any(Object),
      );
      expect(result.source).toBe('bmkg');
      expect(result.orchardId).toBe(ORCHARD_ID);
      expect(result.blockId).toBe(BLOCK_ID);
      expect(new URL(String(fetchMock.mock.calls[0][0])).searchParams.get('adm4')).toBe(
        '31.71.01.1001',
      );
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('resolves the selected orchard ADM4 when GPS coordinates are also present', async () => {
      const farm = makeMockFarm({ latitude: -6.1764, longitude: 106.8267 });
      const fetchMock = jest.fn().mockResolvedValue({
        ok: true,
        text: async () => JSON.stringify(makeBmkgJson({ includeTp: true, tp: 0.4 })),
      });
      global.fetch = fetchMock as unknown as typeof fetch;

      const service = new WeatherService(farm);
      const result = await service.getForecastForOwner(OWNER_ID, {
        orchardId: ORCHARD_ID,
        latitude: -7.91,
        longitude: 112.57,
        provider: 'bmkg',
      });

      expect(farm.getOrchard).toHaveBeenCalledWith(OWNER_ID, ORCHARD_ID);
      expect(result.source).toBe('bmkg');
      expect(result.orchardId).toBe(ORCHARD_ID);
      expect(new URL(String(fetchMock.mock.calls[0][0])).searchParams.get('adm4')).toBe(
        '31.71.01.1001',
      );
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('does not call Open-Meteo when BMKG is skipped for a farm without ADM4', async () => {
      const fetchMock = jest.fn();
      global.fetch = fetchMock as unknown as typeof fetch;

      const service = new WeatherService(makeMockFarm({ adm4Code: null }));
      const result = await service.getForecastForOwner(OWNER_ID, {
        blockId: BLOCK_ID,
        latitude: -7.91,
        longitude: 112.57,
        provider: 'bmkg',
        fallback: true,
      });

      expect(result.available).toBe(false);
      expect(result.needsLocation).toBe(true);
      expect(result.dataQuality).toBe('MISSING_ADM4');
      expect(result.fallbackUsed).toBe(false);
      expect(result.message).toMatch(/BMKG dilewati.*ADM4/i);
      expect(result.providerAttempts).toEqual([
        expect.objectContaining({ provider: 'bmkg', status: 'SKIPPED' }),
      ]);
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('falls back from BMKG to Open-Meteo when BMKG fails', async () => {
      const fetchMock = jest.fn().mockImplementation(async (url: string) => {
        if (String(url).includes('bmkg.go.id')) {
          return { ok: false, status: 502 };
        }
        return { ok: true, json: async () => makeOpenMeteoJson() };
      });
      global.fetch = fetchMock as unknown as typeof fetch;

      const service = new WeatherService(makeMockFarm());
      const res = await service.getForecastForOwner(OWNER_ID, {
        blockId: BLOCK_ID,
        provider: 'bmkg',
        fallback: true,
      });

      expect(res.available).toBe(true);
      expect(res.provider).toBe('OPEN_METEO');
      expect(res.source).toBe('open-meteo');
      expect(res.requestedProvider).toBe('bmkg');
      expect(res.fallbackUsed).toBe(true);
      expect(res.providerAttempts.map((a) => [a.provider, a.status])).toEqual([
        ['bmkg', 'FAILED'],
        ['open-meteo', 'SUCCESS'],
      ]);
      expect(res.providerAttempts[0].httpStatus).toBe(502);
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('does not call BMKG when Open-Meteo is selected directly', async () => {
      const fetchMock = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => makeOpenMeteoJson(),
      });
      global.fetch = fetchMock as unknown as typeof fetch;

      const service = new WeatherService(makeMockFarm());
      const result = await service.getForecastForOwner(OWNER_ID, {
        blockId: BLOCK_ID,
        provider: 'open-meteo',
        fallback: true,
      });

      expect(result.source).toBe('open-meteo');
      expect(result.fallbackUsed).toBe(false);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(String(fetchMock.mock.calls[0][0])).toContain('api.open-meteo.com');
    });

    it('falls back from Open-Meteo to BMKG when Open-Meteo fails and ADM4 exists', async () => {
      const fetchMock = jest.fn().mockImplementation(async (url: string) => {
        if (String(url).includes('open-meteo.com')) {
          return { ok: false, status: 503 };
        }
        return { ok: true, text: async () => JSON.stringify(makeBmkgJson({ includeTp: true, tp: 0.8 })) };
      });
      global.fetch = fetchMock as unknown as typeof fetch;

      const service = new WeatherService(makeMockFarm());
      const res = await service.getForecastForOwner(OWNER_ID, {
        blockId: BLOCK_ID,
        provider: 'open-meteo',
        fallback: true,
      });

      expect(res.available).toBe(true);
      expect(res.provider).toBe('BMKG');
      expect(res.source).toBe('bmkg');
      expect(res.fallbackUsed).toBe(true);
      expect(res.providerAttempts.map((a) => [a.provider, a.status])).toEqual([
        ['open-meteo', 'FAILED'],
        ['bmkg', 'SUCCESS'],
      ]);
    });

    it('uses AUTO mode: prefers BMKG when ADM4 exists, Open-Meteo when only coordinates exist', async () => {
      global.fetch = jest.fn().mockImplementation(async (url: string) => {
        if (String(url).includes('bmkg.go.id')) {
          return { ok: true, text: async () => JSON.stringify(makeBmkgJson({ includeTp: true, tp: 0.3 })) };
        }
        return { ok: true, json: async () => makeOpenMeteoJson() };
      }) as unknown as typeof fetch;

      const withAdm4 = new WeatherService(makeMockFarm({ adm4Code: '31.71.01.1001' }));
      const resAdm4 = await withAdm4.getForecastForOwner(OWNER_ID, {
        blockId: BLOCK_ID,
        provider: 'auto',
      });
      expect(resAdm4.provider).toBe('BMKG');

      const withoutAdm4 = new WeatherService(makeMockFarm({ adm4Code: null }));
      const resCoords = await withoutAdm4.getForecastForOwner(OWNER_ID, {
        blockId: BLOCK_ID,
        provider: 'auto',
      });
      expect(resCoords.provider).toBe('OPEN_METEO');
    });

    it('returns MISSING_ADM4 when BMKG is requested without ADM4 and fallback is disabled', async () => {
      const service = new WeatherService(makeMockFarm({ adm4Code: null }));
      const res = await service.getForecastForOwner(OWNER_ID, {
        blockId: BLOCK_ID,
        provider: 'bmkg',
        fallback: false,
      });

      expect(res.available).toBe(false);
      expect(res.needsLocation).toBe(true);
      expect(res.dataQuality).toBe('MISSING_ADM4');
      expect(res.provider).toBeNull();
      expect(res.source).toBe('none');
      expect(res.missingConfig).toContain('adm4Code');
    });

    it('rejects invalid ADM4 query parameter with BadRequestException', async () => {
      const service = new WeatherService(makeMockFarm());
      await expect(
        service.getForecastForOwner(OWNER_ID, { adm4Code: 'INVALID-CODE', provider: 'bmkg' }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('throws ServiceUnavailableException when ALL attempted providers fail', async () => {
      global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 500 }) as unknown as typeof fetch;

      const service = new WeatherService(makeMockFarm());
      await expect(
        service.getForecastForOwner(OWNER_ID, {
          blockId: BLOCK_ID,
          provider: 'bmkg',
          fallback: true,
        }),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
    });

    it('returns separated comparison results without merging provider numbers', async () => {
      global.fetch = jest.fn().mockImplementation(async (url: string) => {
        if (String(url).includes('bmkg.go.id')) {
          return { ok: true, text: async () => JSON.stringify(makeBmkgJson({ includeTp: false, temp: 28 })) };
        }
        return { ok: true, json: async () => makeOpenMeteoJson({ temp: 23, precip: 2.1 }) };
      }) as unknown as typeof fetch;

      const service = new WeatherService(makeMockFarm());
      const res = await service.getForecastForOwner(OWNER_ID, {
        blockId: BLOCK_ID,
        provider: 'bmkg',
        compareProviders: true,
      });

      expect(res.comparison).toHaveLength(2);
      const bmkg = res.comparison?.find((c) => c.source === 'bmkg');
      const openMeteo = res.comparison?.find((c) => c.source === 'open-meteo');
      expect(bmkg?.current?.temperatureC).toBe(28);
      expect(bmkg?.current?.precipitationMm).toBeNull();
      expect(openMeteo?.current?.temperatureC).toBe(23);
      expect(openMeteo?.current?.precipitationMm).toBe(2.1);
    });

    it('reads saved adm4Code from user profile preferences without silently using orchard coords', async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        text: async () => JSON.stringify(makeBmkgJson({ includeTp: true, tp: 0.1 })),
      }) as unknown as typeof fetch;

      const farm = makeMockFarm();
      const users = {
        getProfile: jest.fn().mockResolvedValue({
          id: OWNER_ID,
          preferences: {
            weatherLocation: { adm4Code: '31.71.01.1001', label: 'Gambir' },
          },
        }),
      } as unknown as UsersRepository;

      const service = new WeatherService(farm, users);
      const res = await service.getForecastForOwner(OWNER_ID, { provider: 'bmkg' });
      expect(res.available).toBe(true);
      expect(res.provider).toBe('BMKG');
      expect(res.locationSource).toBe('profile_location');
      expect(farm.listOrchards).not.toHaveBeenCalled();
    });
  });

  describe('D. Integrasi ToolRegistryService & Evidence Sanitizer', () => {
    it('validates provider/adm4Code/compareProviders and forwards to backend weather port', async () => {
      const getWeatherData = jest.fn().mockResolvedValue({
        available: true,
        needsLocation: false,
        provider: 'BMKG',
        source: 'bmkg',
        fallbackUsed: false,
        locationName: 'Gambir, Jakarta Pusat',
        timezone: 'Asia/Jakarta',
        forecastTime: '2026-12-30 00:00:00',
        analysisDate: '2026-12-29T12:00:00',
        fetchedAt: '2026-12-29T17:00:00.000Z',
        current: {
          time: '2026-12-30 00:00:00',
          temperatureC: 26,
          relativeHumidityPct: 92,
          conditionLabel: 'Berawan',
          precipitationMm: null,
          rainMm: null,
          windSpeedKmh: 7.2,
        },
        comparison: [
          { source: 'bmkg', provider: 'BMKG' },
          { source: 'open-meteo', provider: 'OPEN_METEO' },
        ],
      });

      const registry = new ToolRegistryService(
        {} as FunctionCallingService,
        { getWeatherData },
      );

      // Validasi menolak provider atau adm4Code tidak valid
      const badProvider = await registry.executeTool(OWNER_ID, 'get_weather_data', {
        provider: 'invalid-provider',
      });
      expect(badProvider.ok).toBe(false);

      const badAdm4 = await registry.executeTool(OWNER_ID, 'get_weather_data', {
        adm4Code: '123',
      });
      expect(badAdm4.ok).toBe(false);

      // Validasi & eksekusi sukses meneruskan argumen BMKG ke port
      const ok = await registry.executeTool(OWNER_ID, 'get_weather_data', {
        provider: 'bmkg',
        adm4Code: '3171011001',
        compareProviders: true,
      });
      expect(ok.ok).toBe(true);
      expect(getWeatherData).toHaveBeenCalledWith(
        expect.objectContaining({
          ownerId: OWNER_ID,
          provider: 'bmkg',
          adm4Code: '31.71.01.1001',
          compareProviders: true,
        }),
      );

      const summary = buildToolResultSummary(ok);
      expect(summary).toContain('bmkg');
      expect(summary).toContain('perbandingan: bmkg vs open-meteo');
      expect(summary).toContain('rilis 2026-12-29 12:00:00');
      expect(summary).not.toContain('hujan 0 mm');
    });

    it('summarizes MISSING_ADM4 and fallback metadata honestly', () => {
      const missingSummary = buildToolResultSummary({
        toolName: 'get_weather_data',
        args: {},
        ok: true,
        status: 'SUCCESS',
        ownerModule: 'YOSEF',
        integrationStatus: 'INTEGRATED',
        sourceLabel: 'Data Cuaca Terkini',
        durationMs: 10,
        data: {
          available: false,
          needsLocation: true,
          dataQuality: 'MISSING_ADM4',
        },
      });
      expect(missingSummary).toContain('ADM4');

      const fallbackSummary = buildToolResultSummary({
        toolName: 'get_weather_data',
        args: {},
        ok: true,
        status: 'SUCCESS',
        ownerModule: 'YOSEF',
        integrationStatus: 'INTEGRATED',
        sourceLabel: 'Data Cuaca Terkini',
        durationMs: 10,
        data: {
          available: true,
          source: 'open-meteo',
          fallbackUsed: true,
          locationName: 'Batu',
          current: { conditionLabel: 'Hujan ringan', temperatureC: 21, precipitationMm: 0.5 },
        },
      });
      expect(fallbackSummary).toContain('open-meteo [fallback]');
    });

    it('passes resolved BMKG provider data through the AI weather tool', async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        text: async () => JSON.stringify(makeBmkgJson({ includeTp: true, tp: 0.6 })),
      }) as unknown as typeof fetch;
      const service = new WeatherService(makeMockFarm());
      const getWeatherData = jest.fn((input: GetWeatherDataInput) =>
        service.getForecastForOwner(OWNER_ID, {
          orchardId: input.orchardId,
          blockId: input.blockId,
          latitude: input.latitude,
          longitude: input.longitude,
          adm4Code: input.adm4Code,
          provider: input.provider,
          compareProviders: input.compareProviders,
        }),
      );
      const registry = new ToolRegistryService(
        {} as FunctionCallingService,
        { getWeatherData },
      );

      const result = await registry.executeTool(OWNER_ID, 'get_weather_data', {
        blockId: BLOCK_ID,
        provider: 'bmkg',
      });

      expect(result.ok).toBe(true);
      expect(getWeatherData).toHaveBeenCalledWith(
        expect.objectContaining({ ownerId: OWNER_ID, blockId: BLOCK_ID, provider: 'bmkg' }),
      );
      const summary = buildToolResultSummary(result);
      expect(summary).toContain('Cuaca bmkg');
      expect(summary).toContain('26 °C');
      expect(summary).toContain('kelembapan 92%');
    });
  });
});

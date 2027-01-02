import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AiChatProvider } from '../../contexts/AiChatContext';
import { AuthContext } from '../../contexts/auth-context';
import { apiClient } from '../../services/api';
import {
  parseJsonSafely,
  toFriendlyNetworkError,
} from '../../services/apiBase';
import {
  buildWeatherCacheKey,
  checkGeolocationAvailability,
  readCachedWeather,
  writeCachedWeather,
} from '../../services/locationCache';
import { WeatherCard } from './WeatherCard';

vi.mock('../../services/api', () => ({
  apiClient: {
    getAiConversations: vi.fn(),
    getWorkSchedules: vi.fn(),
    getBlocks: vi.fn(),
    getOrchards: vi.fn(),
    getWeatherForecast: vi.fn(),
    reverseGeocode: vi.fn(),
  },
}));

const mockAuth = {
  user: { id: 'user-gps-1', email: 'gps@tanipilot.test', fullName: 'Pengelola Uji' },
  session: null,
  accessToken: 'token-gps',
  loading: false,
  supabaseConfigured: true,
  signIn: vi.fn(),
  signUp: vi.fn(),
  signOut: vi.fn(),
  resetPassword: vi.fn(),
};

describe('API Error Handling & Automatic GPS Weather Fallback', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.sessionStorage.clear();
    vi.mocked(apiClient.getAiConversations).mockResolvedValue([]);
    vi.mocked(apiClient.getWorkSchedules).mockResolvedValue([]);
    vi.mocked(apiClient.getBlocks).mockResolvedValue([]);
    vi.mocked(apiClient.getOrchards).mockResolvedValue([]);
  });

  afterEach(() => {
    cleanup();
  });

  it('converts raw Failed to fetch and AbortError into friendly Indonesian messages', () => {
    const netErr = toFriendlyNetworkError(new TypeError('Failed to fetch'));
    expect(netErr.message.toLowerCase()).not.toContain('failed to fetch');
    expect(netErr.message).toContain('Tidak dapat terhubung ke server kebun');

    const abortErr = new Error('The operation was aborted.');
    abortErr.name = 'AbortError';
    expect(toFriendlyNetworkError(abortErr).message).toContain('batas waktu');
  });

  it('rejects non-JSON HTML responses gracefully in parseJsonSafely', async () => {
    const htmlRes = new Response('<!doctype html><html></html>', {
      status: 200,
      headers: { 'Content-Type': 'text/html' },
    });
    await expect(parseJsonSafely(htmlRes)).rejects.toThrow(/format data yang valid/i);
  });

  it('renders WeatherCard empty state without manual Aktifkan GPS prompt or button', () => {
    render(
      <WeatherCard
        accessToken="token-gps"
        initialWeather={{
          available: false,
          needsLocation: true,
          source: 'none',
          locationName: null,
          orchardId: null,
          blockId: null,
          coordinates: null,
          timezone: null,
          fetchedAt: new Date().toISOString(),
          current: null,
          daily: [],
          hourlyPreview: [],
        }}
        locationStatus="denied"
      />,
    );

    const text = document.body.textContent ?? '';
    expect(text).not.toContain('Aktifkan Lokasi untuk Cuaca Akurat');
    expect(text).not.toContain('Aktifkan GPS');
    expect(screen.getByText('Data cuaca belum tersedia')).toBeTruthy();
  });

  it('requests geolocation automatically once per session and falls back to saved orchard when denied', async () => {
    const getCurrentPosition = vi.fn((_ok: PositionCallback, err: PositionErrorCallback) => {
      err({
        code: 1,
        message: 'User denied Geolocation',
        PERMISSION_DENIED: 1,
        POSITION_UNAVAILABLE: 2,
        TIMEOUT: 3,
      } as GeolocationPositionError);
    });
    Object.defineProperty(navigator, 'geolocation', {
      value: { getCurrentPosition },
      configurable: true,
    });

    vi.mocked(apiClient.getOrchards).mockResolvedValue([
      {
        id: 'orchard-1',
        ownerId: 'user-gps-1',
        name: 'Kebun Jeruk Dau',
        location: 'Malang',
        latitude: -7.91,
        longitude: 112.57,
        totalAreaHa: 2,
        primaryCrop: 'CITRUS',
        conditionNotes: null,
        isSimulation: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ]);

    vi.mocked(apiClient.getWeatherForecast).mockImplementation(async (_token, params) => {
      if (params?.orchardId === 'orchard-1') {
        return {
          available: true,
          needsLocation: false,
          provider: 'OPEN_METEO',
          source: 'open-meteo',
          locationName: 'Kebun Jeruk Dau — Malang',
          locationSource: 'orchard_block',
          orchardId: 'orchard-1',
          blockId: null,
          coordinates: { latitude: -7.91, longitude: 112.57 },
          timezone: 'Asia/Jakarta',
          fetchedAt: new Date().toISOString(),
          current: {
            time: new Date().toISOString(),
            temperatureC: 24,
            relativeHumidityPct: 80,
            precipitationMm: 0,
            rainMm: 0,
            windSpeedKmh: 7,
            conditionLabel: 'Berawan',
          },
          daily: [],
          hourlyPreview: [],
        };
      }
      return {
        available: false,
        needsLocation: true,
        source: 'none',
        locationName: null,
        orchardId: null,
        blockId: null,
        coordinates: null,
        timezone: null,
        fetchedAt: new Date().toISOString(),
        current: null,
        daily: [],
        hourlyPreview: [],
      };
    });

    render(
      <AuthContext.Provider value={mockAuth}>
        <AiChatProvider>
          <div>dashboard</div>
        </AiChatProvider>
      </AuthContext.Provider>,
    );

    await waitFor(() => {
      expect(getCurrentPosition).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => {
      expect(apiClient.getWeatherForecast).toHaveBeenCalledWith('token-gps', {
        orchardId: 'orchard-1',
      });
    });
  });

  it('auto-fetches reverse geocoded location and weather when GPS permission is granted', async () => {
    window.localStorage.clear();
    Object.defineProperty(window, 'isSecureContext', {
      value: true,
      configurable: true,
    });
    const getCurrentPosition = vi.fn((ok: PositionCallback) => {
      ok({
        coords: {
          latitude: -6.8898,
          longitude: 109.6753,
          accuracy: 15,
          altitude: null,
          altitudeAccuracy: null,
          heading: null,
          speed: null,
          toJSON: () => ({}),
        },
        timestamp: Date.now(),
        toJSON: () => ({}),
      } as GeolocationPosition);
    });
    Object.defineProperty(navigator, 'geolocation', {
      value: { getCurrentPosition },
      configurable: true,
    });

    vi.mocked(apiClient.reverseGeocode).mockResolvedValue({
      resolved: true,
      latitude: -6.8898,
      longitude: 109.6753,
      label: 'Pekalongan, Jawa Tengah',
      village: 'Sapuro',
      district: 'Pekalongan Barat',
      city: 'Kota Pekalongan',
      province: 'Jawa Tengah',
      country: 'Indonesia',
      adm4Code: null,
      source: 'nominatim',
      cached: false,
    });

    vi.mocked(apiClient.getWeatherForecast).mockResolvedValue({
      available: true,
      needsLocation: false,
      provider: 'OPEN_METEO',
      source: 'open-meteo',
      locationName: 'Pekalongan, Jawa Tengah',
      locationSource: 'device_gps',
      orchardId: null,
      blockId: null,
      coordinates: { latitude: -6.8898, longitude: 109.6753 },
      timezone: 'Asia/Jakarta',
      forecastTime: '2027-01-01T19:00',
      fetchedAt: new Date().toISOString(),
      current: {
        time: '2027-01-01T19:00',
        temperatureC: 27,
        relativeHumidityPct: 80,
        precipitationMm: null,
        rainMm: null,
        windSpeedKmh: 10,
        conditionLabel: 'Berawan',
      },
      daily: [
        {
          date: '2027-01-02',
          conditionLabel: 'Hujan ringan',
          tempMinC: 23,
          tempMaxC: 30,
          precipitationSumMm: 3,
          precipitationProbabilityMaxPct: 60,
          windSpeedMaxKmh: 12,
        },
      ],
      hourlyPreview: [],
    });

    render(
      <AuthContext.Provider value={mockAuth}>
        <AiChatProvider>
          <div>dashboard</div>
        </AiChatProvider>
      </AuthContext.Provider>,
    );

    await waitFor(() => {
      expect(apiClient.reverseGeocode).toHaveBeenCalledWith('token-gps', -6.8898, 109.6753);
    });
    await waitFor(() => {
      expect(apiClient.getWeatherForecast).toHaveBeenCalledWith(
        'token-gps',
        expect.objectContaining({
          latitude: -6.8898,
          longitude: 109.6753,
          locationLabel: 'Pekalongan, Jawa Tengah',
          locationSource: 'device_gps',
        }),
      );
    });
  });

  it('reports unavailable cleanly on insecure HTTP context and when geolocation is missing', () => {
    const prevSecure = window.isSecureContext;
    const prevGeo = navigator.geolocation;

    Object.defineProperty(window, 'isSecureContext', { value: false, configurable: true });
    const insecureResult = checkGeolocationAvailability();
    expect(insecureResult.available).toBe(false);
    expect(insecureResult.secureContext).toBe(false);
    expect(insecureResult.reason).toContain('HTTPS');

    Object.defineProperty(window, 'isSecureContext', { value: true, configurable: true });
    Object.defineProperty(navigator, 'geolocation', { value: undefined, configurable: true });
    const missingGeo = checkGeolocationAvailability();
    expect(missingGeo.available).toBe(false);
    expect(missingGeo.reason).toContain('tidak mendukung');

    Object.defineProperty(window, 'isSecureContext', { value: prevSecure, configurable: true });
    Object.defineProperty(navigator, 'geolocation', { value: prevGeo, configurable: true });
  });

  it('displays locationError, fallback notice, null rainfall honestly as dash, and uses weather cache', async () => {
    window.localStorage.clear();

    const { rerender } = render(
      <WeatherCard
        accessToken="token-gps"
        initialWeather={{
          available: false,
          needsLocation: true,
          source: 'none',
          locationName: null,
          orchardId: null,
          blockId: null,
          coordinates: null,
          timezone: null,
          fetchedAt: new Date().toISOString(),
          current: null,
          daily: [],
          hourlyPreview: [],
        }}
        locationStatus="unavailable"
        locationError="Akses lokasi otomatis (GPS) memerlukan koneksi HTTPS."
      />,
    );
    expect(screen.getByText(/memerlukan koneksi HTTPS/i)).toBeTruthy();

    // Cached weather reuse when switching provider to Open-Meteo
    const cachedForecast = {
      available: true,
      needsLocation: false,
      provider: 'OPEN_METEO' as const,
      source: 'open-meteo' as const,
      fallbackUsed: true,
      locationName: 'Kota Uji, Jawa Tengah',
      locationSource: 'device_gps' as const,
      orchardId: null,
      blockId: null,
      coordinates: { latitude: -6.89, longitude: 109.68 },
      timezone: 'Asia/Jakarta',
      forecastTime: '2027-01-01T19:00',
      fetchedAt: new Date().toISOString(),
      current: {
        time: '2027-01-01T19:00',
        temperatureC: 28,
        relativeHumidityPct: 78,
        precipitationMm: null,
        rainMm: null,
        windSpeedKmh: 9,
        conditionLabel: 'Berawan',
      },
      daily: [],
      hourlyPreview: [],
    };
    const cacheKey = buildWeatherCacheKey('user-gps-1', {
      provider: 'open-meteo',
      latitude: -6.89,
      longitude: 109.68,
    });
    writeCachedWeather(cacheKey, cachedForecast);
    expect(readCachedWeather(cacheKey)?.locationName).toBe('Kota Uji, Jawa Tengah');

    rerender(
      <AuthContext.Provider value={mockAuth}>
        <WeatherCard
          accessToken="token-gps"
          initialWeather={cachedForecast}
          userLocation={{
            latitude: -6.89,
            longitude: 109.68,
            label: 'Kota Uji, Jawa Tengah',
            source: 'device_gps',
          }}
          locationStatus="granted"
        />
      </AuthContext.Provider>,
    );

    expect(screen.getByText(/Menggunakan provider fallback otomatis \(Open-Meteo\)/i)).toBeTruthy();
    expect(screen.getByText('–')).toBeTruthy();
    expect(screen.queryByText('0 mm')).toBeNull();

    // Switching to Open-Meteo should reuse cache and avoid extra network request
    fireEvent.click(screen.getByRole('button', { name: 'Open-Meteo' }));
    await waitFor(() => {
      expect(apiClient.getWeatherForecast).not.toHaveBeenCalled();
    });
  });
});

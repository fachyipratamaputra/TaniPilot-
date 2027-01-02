import React, { useCallback, useEffect, useState } from 'react';
import { AppIcon } from './AppIcon';
import { IonSpinner } from '@ionic/react';

import { useAuth } from '../../hooks/useAuth';
import { apiClient } from '../../services/api';
import {
  buildWeatherCacheKey,
  readCachedWeather,
  writeCachedWeather,
} from '../../services/locationCache';
import type {
  UserLocationContext,
  WeatherForecast,
  WeatherProviderMode,
} from '../../types';

interface WeatherCardProps {
  accessToken: string | null;
  initialWeather?: WeatherForecast | null;
  userLocation?: UserLocationContext | null;
  locationStatus?: 'idle' | 'requesting' | 'granted' | 'denied' | 'unavailable';
  locationError?: string | null;
  onRequestLocation?: (options?: { force?: boolean }) => Promise<UserLocationContext | null>;
  compact?: boolean;
}

const PROVIDER_OPTIONS: Array<{ id: WeatherProviderMode; label: string }> = [
  { id: 'auto', label: 'AUTO' },
  { id: 'bmkg', label: 'BMKG' },
  { id: 'open-meteo', label: 'Open-Meteo' },
];

function formatShortDay(dateStr: string): string {
  const parsed = new Date(`${dateStr.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) {
    return dateStr.slice(5, 10);
  }
  return parsed.toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric' });
}

function getProviderStatusMessage(weather: WeatherForecast | null): string | null {
  if (!weather) return null;

  const bmkgAttempt = weather.providerAttempts?.find((attempt) => attempt.provider === 'bmkg');
  if (weather.source === 'bmkg') {
    return 'BMKG berhasil digunakan.';
  }
  if (bmkgAttempt?.status === 'FAILED' && weather.fallbackUsed) {
    const detail = bmkgAttempt.httpStatus
      ? ` (HTTP ${bmkgAttempt.httpStatus})`
      : /timeout|abort/i.test(bmkgAttempt.reason ?? '')
        ? ' (waktu tunggu habis)'
        : '';
    return `BMKG gagal mengambil data${detail}; Open-Meteo digunakan sebagai fallback.`;
  }
  if (bmkgAttempt?.status === 'SKIPPED') {
    return 'BMKG dilewati karena ADM4 belum tersedia; data Open-Meteo ditampilkan sebagai alternatif.';
  }
  if (
    weather.requestedProvider === 'open-meteo' &&
    weather.source === 'open-meteo' &&
    !weather.fallbackUsed
  ) {
    return 'Open-Meteo dipilih langsung oleh pengguna.';
  }
  return null;
}

export const WeatherCard: React.FC<WeatherCardProps> = ({
  accessToken,
  initialWeather = null,
  userLocation = null,
  locationStatus = 'idle',
  locationError = null,
  onRequestLocation,
  compact = false,
}) => {
  const auth = useAuthSafe();
  const userId = auth?.user?.id ?? 'anonymous';

  const [provider, setProvider] = useState<WeatherProviderMode>('auto');
  const [compare, setCompare] = useState(false);
  const [weather, setWeather] = useState<WeatherForecast | null>(initialWeather);
  const [loading, setLoading] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);

  useEffect(() => {
    if (provider === 'auto' && !compare) {
      setWeather(initialWeather);
    }
  }, [initialWeather, provider, compare]);

  const loadWeather = useCallback(
    async (
      nextProvider: WeatherProviderMode,
      nextCompare: boolean,
      options?: { loc?: UserLocationContext | null; force?: boolean },
    ) => {
      if (!accessToken) return;
      const activeLoc = options?.loc !== undefined ? options.loc : userLocation;
      const hasSelectedFarm = Boolean(weather?.blockId || weather?.orchardId);
      const profileAdm4Code =
        !hasSelectedFarm &&
        activeLoc?.source === 'profile_location' &&
        weather?.locationSource === 'profile_location'
          ? weather.adm4Code ?? undefined
          : undefined;

      const locationQuery: NonNullable<Parameters<typeof apiClient.getWeatherForecast>[1]> =
        hasSelectedFarm
          ? {
              ...(weather?.orchardId ? { orchardId: weather.orchardId } : {}),
              ...(weather?.blockId ? { blockId: weather.blockId } : {}),
              ...(weather?.adm4Code ? { adm4Code: weather.adm4Code } : {}),
            }
          : activeLoc
            ? {
                latitude: activeLoc.latitude,
                longitude: activeLoc.longitude,
                locationLabel: activeLoc.label,
                locationSource: activeLoc.source,
                ...(profileAdm4Code ? { adm4Code: profileAdm4Code } : {}),
              }
            : weather?.coordinates
              ? {
                  latitude: weather.coordinates.latitude,
                  longitude: weather.coordinates.longitude,
                  ...(weather.locationName ? { locationLabel: weather.locationName } : {}),
                  ...(weather.locationSource &&
                  weather.locationSource !== 'none' &&
                  weather.locationSource !== 'orchard_block'
                    ? { locationSource: weather.locationSource }
                    : {}),
                  ...(weather.adm4Code ? { adm4Code: weather.adm4Code } : {}),
                }
              : weather?.adm4Code
                ? { adm4Code: weather.adm4Code }
                : {};

      const cacheKey = !nextCompare
        ? buildWeatherCacheKey(userId, {
            provider: nextProvider,
            latitude: locationQuery.latitude ?? null,
            longitude: locationQuery.longitude ?? null,
            orchardId: locationQuery.orchardId ?? null,
            blockId: locationQuery.blockId ?? null,
            adm4Code: locationQuery.adm4Code ?? null,
          })
        : null;

      if (!options?.force && cacheKey) {
        const cached = readCachedWeather(cacheKey);
        if (cached) {
          setFetchError(null);
          setWeather(
            activeLoc?.label && cached.locationName !== activeLoc.label
              ? { ...cached, locationName: activeLoc.label }
              : cached,
          );
          return;
        }
      }

      setLoading(true);
      setFetchError(null);
      try {
        const data = await apiClient.getWeatherForecast(accessToken, {
          provider: nextProvider,
          fallback: true,
          compare: nextCompare,
          ...locationQuery,
        });
        if (cacheKey && data.available) {
          writeCachedWeather(cacheKey, data);
        }
        setWeather(data);
      } catch {
        setFetchError('Data cuaca belum dapat diperbarui saat ini.');
      } finally {
        setLoading(false);
      }
    },
    [
      accessToken,
      userId,
      userLocation,
      weather?.adm4Code,
      weather?.blockId,
      weather?.coordinates,
      weather?.locationName,
      weather?.locationSource,
      weather?.orchardId,
    ],
  );

  const handleProviderChange = (next: WeatherProviderMode) => {
    setProvider(next);
    void loadWeather(next, compare);
  };

  const handleToggleCompare = () => {
    const next = !compare;
    setCompare(next);
    void loadWeather(provider, next, { force: true });
  };

  const handleRefreshLocation = async () => {
    if (!onRequestLocation) return;
    const loc = await onRequestLocation({ force: true });
    if (loc) {
      await loadWeather(provider, compare, { loc, force: true });
    }
  };

  const providerBadgeLabel =
    weather?.source === 'bmkg'
      ? 'BMKG'
      : weather?.source === 'open-meteo'
        ? 'Open-Meteo'
        : weather?.provider === 'BMKG'
          ? 'BMKG'
          : weather?.provider === 'OPEN_METEO'
            ? 'Open-Meteo'
            : 'Cuaca';

  const sourceLocationLabel =
    userLocation?.source === 'device_gps' || weather?.locationSource === 'device_gps'
      ? 'GPS'
      : weather?.locationSource === 'profile_location'
        ? 'Profil'
        : weather?.locationSource === 'orchard_block'
          ? 'Kebun'
          : weather?.locationSource === 'manual'
            ? 'Manual'
            : null;

  const dailyPreview = weather?.daily?.slice(0, 3) ?? [];
  const providerStatusMessage = getProviderStatusMessage(weather);

  return (
    <section
      aria-label="Informasi Cuaca Terkini"
      className={`min-w-0 overflow-hidden rounded-[22px] border border-[#E5EBE2] bg-white shadow-[0_6px_22px_rgba(21,61,41,0.06)] ${
        compact ? 'p-4' : 'p-5'
      }`}
    >
      {/* Header & Provider Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EAF4E4] text-[#245B35]">
            <AppIcon name="cloud-outline" className="text-lg" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-[#1F2D24]">Cuaca Perkebunan</h2>
            <p className="truncate text-[11px] text-[#7C887D]">
              {weather?.locationName || userLocation?.label || 'Lokasi belum ditentukan'}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1 rounded-xl bg-[#F6F8F3] p-1">
          {PROVIDER_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => handleProviderChange(opt.id)}
              className={`cursor-pointer rounded-lg border-0 px-2.5 py-1 text-[10px] font-bold transition ${
                provider === opt.id
                  ? 'bg-[#245B35] text-white shadow-xs'
                  : 'bg-transparent text-[#7C887D] hover:text-[#1F2D24]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Body */}
      <div className="mt-4">
        {providerStatusMessage && (
          <p
            role="status"
            className={`mb-3 rounded-xl border px-3 py-2 text-[11px] font-medium ${
              weather?.fallbackUsed
                ? 'border-amber-200 bg-amber-50 text-amber-900'
                : 'border-[#CFE2C5] bg-[#F6F8F3] text-[#245B35]'
            }`}
          >
            {providerStatusMessage}
          </p>
        )}
        {loading || (locationStatus === 'requesting' && !weather?.current) ? (
          <div className="flex items-center justify-center gap-2 py-6 text-xs text-[#7C887D]">
            <IonSpinner name="crescent" color="primary" className="h-5 w-5" />
            <span>Memuat prakiraan cuaca aktual...</span>
          </div>
        ) : !weather && fetchError ? (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-center text-xs text-amber-900">
            <p>{fetchError}</p>
            <button
              type="button"
              onClick={() => void loadWeather(provider, compare, { force: true })}
              className="mt-2 inline-flex cursor-pointer items-center gap-1 rounded-lg border border-amber-400 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900"
            >
              <AppIcon name="refresh-outline" />
              Coba Lagi
            </button>
          </div>
        ) : !weather || weather.needsLocation ? (
          <div className="rounded-2xl border border-dashed border-[#D3DFCE] bg-[#F6F8F3] p-4 text-center">
            <AppIcon name="cloud-outline" className="mx-auto text-2xl text-[#7C887D]" />
            <p className="mt-1.5 text-sm font-semibold text-[#1F2D24]">
              Data cuaca belum tersedia
            </p>
            <p className="mt-1 text-xs leading-relaxed text-[#7C887D]">
              {locationError
                ? locationError
                : weather?.message
                  ? weather.message
                  : 'Tambahkan koordinat kebun pada menu Kebun & Blok atau Profil untuk menampilkan prakiraan cuaca sesuai lokasi lahan.'}
            </p>
            {onRequestLocation && locationStatus !== 'requesting' && (
              <button
                type="button"
                onClick={() => void handleRefreshLocation()}
                className="mt-3 inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-xl border border-[#245B35]/30 bg-white px-3 py-1.5 text-[11px] font-semibold text-[#245B35] transition hover:bg-[#EAF4E4]"
              >
                <AppIcon name="location-outline" className="text-xs" />
                <span>Perbarui Lokasi</span>
              </button>
            )}
          </div>
        ) : weather.current ? (
          <div className="space-y-3">
            {fetchError && (
              <p className="rounded-xl bg-amber-50 px-3 py-2 text-[11px] text-amber-800">
                {fetchError}
              </p>
            )}

            {/* Main Temperature Strip */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-gradient-to-br from-[#153D29] via-[#245B35] to-[#2F7044] p-4 text-white">
              <div className="min-w-0 flex-1">
                <div className="flex items-end gap-1.5">
                  <span className="text-4xl leading-none font-extrabold tracking-tight">
                    {weather.current.temperatureC !== null &&
                    weather.current.temperatureC !== undefined
                      ? `${Math.round(weather.current.temperatureC)}°`
                      : '–'}
                  </span>
                  <span className="mb-1 text-xs font-medium text-[#EAF4E4]">C</span>
                </div>
                <p className="mt-1.5 text-sm font-semibold text-white">
                  {weather.current.conditionLabel || 'Kondisi cuaca terkini'}
                </p>
                <p className="mt-0.5 truncate text-[11px] text-[#DCEAD5]">
                  {weather.locationName || userLocation?.label || 'Lokasi terdeteksi'}
                </p>
              </div>

              <div className="flex shrink-0 flex-col items-end gap-1.5">
                <div className="flex flex-wrap justify-end gap-1.5">
                  <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] font-bold text-white backdrop-blur-xs">
                    Sumber: {providerBadgeLabel}
                  </span>
                  {sourceLocationLabel && (
                    <span className="rounded-full bg-[#8BCB65]/25 px-2.5 py-0.5 text-[10px] font-bold text-[#EAF4E4]">
                      {sourceLocationLabel}
                    </span>
                  )}
                </div>
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/15 text-[#EAF4E4]">
                  <AppIcon
                    name={
                      (weather.current.precipitationMm ?? 0) > 0
                        ? 'rainy-outline'
                        : 'cloud-outline'
                    }
                    className="text-2xl"
                  />
                </div>
              </div>
            </div>

            {/* Metrics Row */}
            <div className="grid grid-cols-3 gap-2">
              <div className="min-w-0 rounded-2xl border border-[#E5EBE2] bg-[#F6F8F3] px-2 py-2.5 text-center">
                <AppIcon name="water-outline" className="text-base text-[#245B35]" />
                <p className="mt-0.5 text-xs font-bold text-[#1F2D24]">
                  {weather.current.relativeHumidityPct !== null &&
                  weather.current.relativeHumidityPct !== undefined
                    ? `${weather.current.relativeHumidityPct}%`
                    : '–'}
                </p>
                <p className="truncate text-[10px] text-[#7C887D]">Kelembapan</p>
              </div>
              <div className="min-w-0 rounded-2xl border border-[#E5EBE2] bg-[#F6F8F3] px-2 py-2.5 text-center">
                <AppIcon name="rainy-outline" className="text-base text-[#245B35]" />
                <p className="mt-0.5 text-xs font-bold text-[#1F2D24]">
                  {weather.current.precipitationMm !== null &&
                  weather.current.precipitationMm !== undefined
                    ? `${weather.current.precipitationMm} mm`
                    : '–'}
                </p>
                <p className="truncate text-[10px] text-[#7C887D]">Curah hujan</p>
              </div>
              <div className="min-w-0 rounded-2xl border border-[#E5EBE2] bg-[#F6F8F3] px-2 py-2.5 text-center">
                <AppIcon name="speedometer-outline" className="text-base text-[#245B35]" />
                <p className="mt-0.5 text-xs font-bold text-[#1F2D24]">
                  {weather.current.windSpeedKmh !== null &&
                  weather.current.windSpeedKmh !== undefined
                    ? `${weather.current.windSpeedKmh} km/jam`
                    : '–'}
                </p>
                <p className="truncate text-[10px] text-[#7C887D]">Angin</p>
              </div>
            </div>

            {/* Compact Daily Forecast Preview */}
            {dailyPreview.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-[11px] font-bold text-[#1F2D24]">Prakiraan Singkat</p>
                <div className="grid grid-cols-3 gap-1.5">
                  {dailyPreview.map((day) => (
                    <div
                      key={day.date}
                      className="min-w-0 rounded-xl border border-[#E5EBE2] bg-[#F6F8F3]/70 px-2 py-2 text-center"
                    >
                      <p className="truncate text-[10px] font-semibold text-[#7C887D]">
                        {formatShortDay(day.date)}
                      </p>
                      <p className="mt-0.5 truncate text-[10px] text-[#1F2D24]">
                        {day.conditionLabel || '–'}
                      </p>
                      <p className="mt-0.5 text-[11px] font-bold text-[#245B35]">
                        {day.tempMinC !== null ? `${Math.round(day.tempMinC)}°` : '–'} /{' '}
                        {day.tempMaxC !== null ? `${Math.round(day.tempMaxC)}°` : '–'}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Footer Metadata + Location, Compare & Refresh */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-[11px] text-[#7C887D]">
              <div className="min-w-0 space-y-0.5">
                <p className="truncate">
                  Sumber: <strong className="text-[#1F2D24]">{providerBadgeLabel}</strong>
                </p>
                <p className="truncate">
                  Diperbarui:{' '}
                  {(weather.forecastTime || weather.current.time).replace('T', ' ').slice(0, 16)}
                  {weather.timezone ? ` (${weather.timezone})` : ''}
                </p>
                {weather.analysisDate && (
                  <p className="truncate text-[10px]">
                    Rilis {providerBadgeLabel}: {weather.analysisDate.replace('T', ' ').slice(0, 16)}
                  </p>
                )}
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                {onRequestLocation && (
                  <button
                    type="button"
                    onClick={() => void handleRefreshLocation()}
                    disabled={loading || locationStatus === 'requesting'}
                    aria-label="Perbarui lokasi perangkat"
                    title="Perbarui lokasi perangkat"
                    className="inline-flex min-h-[34px] cursor-pointer items-center gap-1 rounded-xl border border-[#E5EBE2] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#7C887D] transition hover:text-[#245B35] disabled:opacity-50"
                  >
                    <AppIcon name="location-outline" className="text-xs" />
                    <span className="hidden sm:inline">Lokasi</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleToggleCompare}
                  className={`inline-flex min-h-[34px] cursor-pointer items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold transition ${
                    compare
                      ? 'border-[#245B35] bg-[#EAF4E4] text-[#245B35]'
                      : 'border-[#E5EBE2] bg-white text-[#7C887D] hover:text-[#1F2D24]'
                  }`}
                >
                  <AppIcon name="git-compare-outline" className="text-xs" />
                  <span>Bandingkan</span>
                </button>
                <button
                  type="button"
                  onClick={() => void loadWeather(provider, compare, { force: true })}
                  disabled={loading || locationStatus === 'requesting'}
                  aria-label="Perbarui cuaca"
                  className="inline-flex min-h-[34px] cursor-pointer items-center gap-1 rounded-xl border border-[#E5EBE2] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#245B35] transition hover:bg-[#EAF4E4] disabled:opacity-50"
                >
                  <AppIcon name="refresh-outline" className="text-xs" />
                  <span>Segarkan</span>
                </button>
              </div>
            </div>

            {/* Compare Providers Table */}
            {compare && weather.comparison && weather.comparison.length > 0 && (
              <div className="space-y-2 rounded-2xl border border-[#E5EBE2] bg-[#F6F8F3] p-3">
                <p className="text-[11px] font-bold text-[#1F2D24]">
                  Perbandingan Provider Cuaca
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {weather.comparison.map((item) => (
                    <div
                      key={item.source}
                      className="rounded-xl border border-[#E5EBE2] bg-white p-2.5 text-[11px]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-[#1F2D24]">
                          {item.source === 'bmkg' ? 'BMKG' : 'Open-Meteo'}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[9px] font-bold ${
                            item.available
                              ? 'bg-[#EAF4E4] text-[#245B35]'
                              : 'bg-amber-50 text-amber-800'
                          }`}
                        >
                          {item.available ? 'Tersedia' : 'Tidak tersedia'}
                        </span>
                      </div>
                      {item.available && item.current ? (
                        <div className="mt-1.5 grid grid-cols-2 gap-1 text-[#7C887D]">
                          <span>
                            Suhu:{' '}
                            <strong className="text-[#1F2D24]">
                              {item.current.temperatureC ?? '–'}°C
                            </strong>
                          </span>
                          <span>
                            RH:{' '}
                            <strong className="text-[#1F2D24]">
                              {item.current.relativeHumidityPct ?? '–'}%
                            </strong>
                          </span>
                          <span>
                            Hujan:{' '}
                            <strong className="text-[#1F2D24]">
                              {item.current.precipitationMm ?? '–'} mm
                            </strong>
                          </span>
                          <span>
                            Angin:{' '}
                            <strong className="text-[#1F2D24]">
                              {item.current.windSpeedKmh ?? '–'} km/jam
                            </strong>
                          </span>
                        </div>
                      ) : (
                        <p className="mt-1 text-[10px] text-[#7C887D]">
                          {item.limitations?.[0] || 'Data tidak tersedia untuk lokasi ini.'}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="rounded-2xl border border-[#E5EBE2] bg-[#F6F8F3] p-4 text-center text-xs text-[#7C887D]">
            <p>{weather.message || 'Data cuaca belum tersedia untuk lokasi ini.'}</p>
            <button
              type="button"
              onClick={() => void loadWeather(provider, compare, { force: true })}
              className="mt-2 inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#245B35]/30 bg-white px-3 py-1.5 text-xs font-semibold text-[#245B35]"
            >
              <AppIcon name="refresh-outline" />
              Coba Lagi
            </button>
          </div>
        )}
      </div>
    </section>
  );
};

/**
 * Helper agar WeatherCard tetap dapat dirender langsung pada unit test terisolasi
 * tanpa wajib membungkus AuthProvider.
 */
function useAuthSafe() {
  try {
    return useAuth();
  } catch {
    return null;
  }
}

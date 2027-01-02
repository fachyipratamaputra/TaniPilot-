import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { FarmRepository } from '../database/repositories/farm.repository';
import { UsersRepository } from '../database/repositories/users.repository';
import { BmkgWeatherProvider } from './providers/bmkg.provider';
import { OpenMeteoWeatherProvider } from './providers/open-meteo.provider';
import {
  isValidLatLon,
  normalizeAdm4Code,
  parseWeatherProviderMode,
  WEATHER_PROVIDERS,
  type WeatherForecastResult,
  type WeatherLocationQuery,
  type WeatherLocationSource,
  type WeatherProvider,
  type WeatherProviderAttempt,
  type WeatherProviderId,
  type WeatherProviderMode,
  type WeatherProviderOutput,
} from './weather.types';

export type {
  WeatherCanonicalProvider,
  WeatherCurrentObservation,
  WeatherDailyForecast,
  WeatherDataQuality,
  WeatherForecastResult,
  WeatherHourlyForecast,
  WeatherLocationMetadata,
  WeatherLocationQuery,
  WeatherLocationSource,
  WeatherProvider,
  WeatherProviderAttempt,
  WeatherProviderId,
  WeatherProviderMode,
  WeatherProviderOutput,
} from './weather.types';

export interface WeatherForecastParams {
  orchardId?: string;
  blockId?: string;
  latitude?: number;
  longitude?: number;
  adm4Code?: string;
  locationLabel?: string;
  locationSource?: Exclude<WeatherLocationSource, 'none' | 'orchard_block'>;
  provider?: WeatherProviderMode;
  fallback?: boolean;
  compareProviders?: boolean;
}

@Injectable()
export class WeatherService {
  private readonly logger = new Logger(WeatherService.name);
  private readonly providers: WeatherProvider[];
  private readonly providerMap: Map<WeatherProviderId, WeatherProvider>;

  constructor(
    private readonly farm: FarmRepository,
    @Optional() private readonly users?: UsersRepository,
    @Optional() @Inject(WEATHER_PROVIDERS) injectedProviders?: WeatherProvider[],
  ) {
    this.providers =
      injectedProviders && injectedProviders.length > 0
        ? injectedProviders
        : [new OpenMeteoWeatherProvider(), new BmkgWeatherProvider()];
    this.providerMap = new Map(this.providers.map((provider) => [provider.id, provider]));
  }

  getDefaultProviderMode(): WeatherProviderMode {
    return parseWeatherProviderMode(process.env.WEATHER_PROVIDER) ?? 'open-meteo';
  }

  isFallbackEnabled(): boolean {
    const raw = process.env.WEATHER_FALLBACK_ENABLED?.trim().toLowerCase();
    if (raw === 'false' || raw === '0' || raw === 'no') return false;
    return true;
  }

  private getTimeoutMs(): number {
    const raw = Number(process.env.WEATHER_TIMEOUT_MS ?? '10000');
    if (Number.isFinite(raw) && raw >= 2000 && raw <= 30000) {
      return Math.floor(raw);
    }
    return 10000;
  }

  getProviderCatalog() {
    return {
      defaultMode: this.getDefaultProviderMode(),
      fallbackEnabled: this.isFallbackEnabled(),
      availableProviders: this.providers.map((provider) => ({
        id: provider.id,
        canonicalName: provider.canonicalName,
        displayName: provider.displayName,
        requiresAdm4: provider.id === 'bmkg',
        requiresCoordinates: provider.id === 'open-meteo',
      })),
    };
  }

  private buildExecutionOrder(
    requestedMode: WeatherProviderMode,
    query: WeatherLocationQuery,
    fallbackEnabled: boolean,
  ): WeatherProviderId[] {
    const availableIds = this.providers.map((provider) => provider.id);
    if (requestedMode === 'bmkg') {
      const rest = fallbackEnabled ? availableIds.filter((id) => id !== 'bmkg') : [];
      return this.providerMap.has('bmkg') ? ['bmkg', ...rest] : rest;
    }
    if (requestedMode === 'open-meteo') {
      const rest = fallbackEnabled ? availableIds.filter((id) => id !== 'open-meteo') : [];
      return this.providerMap.has('open-meteo') ? ['open-meteo', ...rest] : rest;
    }
    // Mode AUTO: utamakan BMKG apabila kode wilayah ADM4 resmi tersedia, selain itu Open-Meteo.
    const hasAdm4 = Boolean(normalizeAdm4Code(query.adm4Code));
    const preferredOrder: WeatherProviderId[] = hasAdm4
      ? ['bmkg', 'open-meteo']
      : ['open-meteo', 'bmkg'];
    const filtered = preferredOrder.filter((id) => this.providerMap.has(id));
    const extras = availableIds.filter((id) => !filtered.includes(id));
    const ordered = [...filtered, ...extras];
    return fallbackEnabled ? ordered : ordered.slice(0, 1);
  }

  private async resolveLocationQuery(
    ownerId: string,
    params: WeatherForecastParams,
  ): Promise<WeatherLocationQuery> {
    let latitude: number | null = null;
    let longitude: number | null = null;
    let adm4Code: string | null = null;
    let locationName: string | null = null;
    let resolvedOrchardId: string | null = null;
    let resolvedBlockId: string | null = null;
    let locationSource: WeatherLocationSource = 'none';

    let explicitAdm4Code: string | null = null;
    if (params.adm4Code !== undefined && params.adm4Code !== null && params.adm4Code.trim() !== '') {
      explicitAdm4Code = normalizeAdm4Code(params.adm4Code);
      if (!explicitAdm4Code) {
        throw new BadRequestException(
          'Kode wilayah ADM4 tidak valid. Gunakan format Kemendagri XX.XX.XX.XXXX (contoh: 31.71.01.1001) atau 10 digit angka.',
        );
      }
    }

    const explicitLatitude = params.latitude;
    const explicitLongitude = params.longitude;
    const hasExplicitLat = explicitLatitude !== undefined && explicitLatitude !== null;
    const hasExplicitLon = explicitLongitude !== undefined && explicitLongitude !== null;
    let explicitCoordinates: { latitude: number; longitude: number } | null = null;
    if (hasExplicitLat || hasExplicitLon) {
      if (
        typeof explicitLatitude !== 'number' ||
        typeof explicitLongitude !== 'number' ||
        !isValidLatLon(explicitLatitude, explicitLongitude)
      ) {
        throw new BadRequestException(
          'Koordinat lokasi tidak valid. Latitude harus antara -90 dan 90, serta longitude antara -180 dan 180.',
        );
      }
      explicitCoordinates = { latitude: explicitLatitude, longitude: explicitLongitude };
    }

    const hasFarmReference = Boolean(params.blockId || params.orchardId);
    if (params.blockId) {
      const block = await this.farm.requireBlockWithOrchard(ownerId, params.blockId, {
        notFound: 'Blok kebun tidak ditemukan.',
        forbidden: 'Anda tidak memiliki akses ke blok kebun ini.',
      });
      if (params.orchardId && params.orchardId !== block.orchardId) {
        throw new BadRequestException('Blok yang dipilih tidak termasuk dalam kebun yang dikirim.');
      }
      resolvedBlockId = block.id;
      resolvedOrchardId = block.orchardId;
      locationName = `${block.orchard.name} (${block.name}) — ${block.orchard.location}`;
      latitude = block.latitude ?? block.orchard.latitude ?? null;
      longitude = block.longitude ?? block.orchard.longitude ?? null;
      adm4Code =
        normalizeAdm4Code(block.adm4Code) ?? normalizeAdm4Code(block.orchard.adm4Code);
      locationSource = 'orchard_block';
    } else if (params.orchardId) {
      const orchard = await this.farm.getOrchard(ownerId, params.orchardId);
      resolvedOrchardId = orchard.id;
      locationName = `${orchard.name} — ${orchard.location}`;
      latitude = orchard.latitude ?? null;
      longitude = orchard.longitude ?? null;
      adm4Code = normalizeAdm4Code(orchard.adm4Code);
      locationSource = 'orchard_block';
    }

    if (hasFarmReference) {
      if (explicitAdm4Code && adm4Code && explicitAdm4Code !== adm4Code) {
        throw new BadRequestException(
          'Kode ADM4 yang dikirim tidak cocok dengan kode pada kebun atau blok terpilih.',
        );
      }
    } else if (explicitCoordinates) {
      latitude = explicitCoordinates.latitude;
      longitude = explicitCoordinates.longitude;
      locationSource = params.locationSource ?? 'device_gps';
      locationName =
        params.locationLabel?.trim() || `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`;
      adm4Code = explicitAdm4Code;
    } else if (explicitAdm4Code) {
      adm4Code = explicitAdm4Code;
      locationSource = params.locationSource ?? 'manual';
      locationName = params.locationLabel?.trim() || `ADM4 ${adm4Code}`;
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
      const savedAdm4 = normalizeAdm4Code(savedLoc?.adm4Code);
      if (savedLat !== null && savedLon !== null && isValidLatLon(savedLat, savedLon)) {
        latitude = savedLat;
        longitude = savedLon;
        locationSource = 'profile_location';
      }
      if (savedAdm4) {
        adm4Code = savedAdm4;
        locationSource = 'profile_location';
      }
      if (locationSource === 'profile_location') {
        locationName =
          typeof savedLoc?.label === 'string' && savedLoc.label.trim()
            ? savedLoc.label.trim()
            : savedLat !== null && savedLon !== null
              ? `${savedLat.toFixed(4)}, ${savedLon.toFixed(4)}`
              : `ADM4 ${savedAdm4}`;
      }
    }

    return {
      orchardId: resolvedOrchardId,
      blockId: resolvedBlockId,
      locationName,
      locationSource,
      latitude,
      longitude,
      adm4Code,
    };
  }

  private async runProvider(
    provider: WeatherProvider,
    query: WeatherLocationQuery,
    timeoutMs: number,
  ): Promise<{ output?: WeatherProviderOutput; attempt: WeatherProviderAttempt }> {
    const capability = provider.canHandle(query);
    if (!capability.ok) {
      this.logger.warn(
        `Provider cuaca "${provider.id}" dilewati (${capability.missingConfig?.join(', ') ?? 'lokasi tidak didukung'}).`,
      );
      return {
        attempt: {
          provider: provider.id,
          status: 'SKIPPED',
          reason: capability.reason,
        },
      };
    }

    const started = Date.now();
    try {
      const output = await provider.fetchForecast(query, { timeoutMs });
      return {
        output,
        attempt: {
          provider: provider.id,
          status: 'SUCCESS',
          durationMs: Date.now() - started,
        },
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const httpStatus =
        error && typeof error === 'object' && 'httpStatus' in error
          ? Number((error as { httpStatus?: unknown }).httpStatus)
          : undefined;
      this.logger.warn(
        `Provider cuaca "${provider.id}" gagal (${Date.now() - started}ms): ${message}`,
      );
      return {
        attempt: {
          provider: provider.id,
          status: 'FAILED',
          reason: message,
          durationMs: Date.now() - started,
          ...(httpStatus && Number.isFinite(httpStatus) ? { httpStatus } : {}),
        },
      };
    }
  }

  private buildMissingResult(
    requestedMode: WeatherProviderMode,
    query: WeatherLocationQuery,
    attempts: WeatherProviderAttempt[],
    missingConfig: string[],
  ): WeatherForecastResult {
    const isBmkgMissingAdm4 =
      requestedMode === 'bmkg' &&
      missingConfig.includes('adm4Code') &&
      !query.adm4Code &&
      attempts.some((attempt) => attempt.provider === 'bmkg' && attempt.status === 'SKIPPED');

    const message = isBmkgMissingAdm4
      ? 'BMKG dilewati karena kode wilayah desa/kelurahan (ADM4) belum tersedia pada kebun, blok, atau profil yang dipilih. Lengkapi ADM4 resmi; sistem tidak menebaknya dari GPS.'
      : 'Lokasi Anda belum tersedia. Aktifkan izin lokasi perangkat (GPS), simpan lokasi/ADM4 pada profil, atau lengkapi koordinat/ADM4 kebun agar cuaca dapat diambil secara akurat.';

    return {
      available: false,
      needsLocation: true,
      message,
      provider: null,
      source: 'none',
      requestedProvider: requestedMode,
      fallbackUsed: false,
      dataQuality: isBmkgMissingAdm4 ? 'MISSING_ADM4' : 'MISSING_LOCATION',
      locationSource: 'none',
      locationName: query.locationName,
      orchardId: query.orchardId,
      blockId: query.blockId,
      adm4Code: query.adm4Code,
      coordinates:
        query.latitude !== null && query.longitude !== null
          ? { latitude: query.latitude, longitude: query.longitude }
          : null,
      location: {
        orchardId: query.orchardId,
        blockId: query.blockId,
        name: query.locationName,
        adm4Code: query.adm4Code,
        coordinates:
          query.latitude !== null && query.longitude !== null
            ? { latitude: query.latitude, longitude: query.longitude }
            : null,
      },
      timezone: null,
      forecastTime: null,
      analysisDate: null,
      fetchedAt: new Date().toISOString(),
      current: null,
      daily: [],
      hourlyPreview: [],
      providerAttempts: attempts,
      missingConfig: Array.from(new Set(missingConfig)),
    };
  }

  private toForecastResult(
    primary: WeatherProviderOutput,
    requestedMode: WeatherProviderMode,
    query: WeatherLocationQuery,
    attempts: WeatherProviderAttempt[],
    fallbackUsed: boolean,
    missingConfig: string[],
    comparison?: WeatherProviderOutput[],
  ): WeatherForecastResult {
    const resolvedLocationName = primary.locationName ?? query.locationName;
    const resolvedAdm4 = primary.adm4Code ?? query.adm4Code;
    const resolvedCoords =
      primary.coordinates ??
      (query.latitude !== null && query.longitude !== null
        ? { latitude: query.latitude, longitude: query.longitude }
        : null);

    const limitations = [...primary.limitations];
    if (fallbackUsed) {
      const failedPrimary = attempts[0];
      limitations.unshift(
        `Provider utama (${failedPrimary?.provider ?? requestedMode}) tidak digunakan (${failedPrimary?.reason ?? 'gagal'}); data diambil dari provider alternatif ${primary.provider}.`,
      );
    }

    return {
      available: primary.available,
      needsLocation: false,
      provider: primary.provider,
      source: primary.source,
      requestedProvider: requestedMode,
      fallbackUsed,
      dataQuality: primary.dataQuality,
      locationSource: query.locationSource,
      locationName: resolvedLocationName,
      orchardId: query.orchardId,
      blockId: query.blockId,
      adm4Code: resolvedAdm4,
      coordinates: resolvedCoords,
      location: {
        orchardId: query.orchardId,
        blockId: query.blockId,
        name: resolvedLocationName,
        adm4Code: resolvedAdm4,
        coordinates: resolvedCoords,
      },
      timezone: primary.timezone,
      forecastTime: primary.forecastTime,
      analysisDate: primary.analysisDate,
      fetchedAt: primary.fetchedAt,
      current: primary.current,
      daily: primary.daily,
      hourlyPreview: primary.hourlyPreview,
      providerAttempts: attempts,
      ...(missingConfig.length > 0 ? { missingConfig: Array.from(new Set(missingConfig)) } : {}),
      limitations,
      ...(comparison && comparison.length > 0 ? { comparison } : {}),
    };
  }

  async getForecastForOwner(
    ownerId: string,
    params: WeatherForecastParams,
  ): Promise<WeatherForecastResult> {
    const requestedMode = params.provider ?? this.getDefaultProviderMode();
    const fallbackEnabled = params.fallback ?? this.isFallbackEnabled();
    const timeoutMs = this.getTimeoutMs();
    const query = await this.resolveLocationQuery(ownerId, params);

    if (params.compareProviders) {
      const orderedIds = this.buildExecutionOrder(requestedMode, query, true);
      const executions = await Promise.all(
        orderedIds.map((id) => {
          const provider = this.providerMap.get(id)!;
          return this.runProvider(provider, query, timeoutMs);
        }),
      );
      const attempts = executions.map((item) => item.attempt);
      const outputs = executions
        .map((item) => item.output)
        .filter((item): item is WeatherProviderOutput => Boolean(item));
      const missingConfig = orderedIds.flatMap(
        (id) => this.providerMap.get(id)?.canHandle(query).missingConfig ?? [],
      );

      if (outputs.length === 0) {
        const anyFailed = attempts.some((a) => a.status === 'FAILED');
        if (anyFailed) {
          throw new ServiceUnavailableException(
            `Seluruh provider cuaca gagal dihubungi: ${attempts
              .map((a) => `${a.provider} (${a.status}: ${a.reason ?? 'tidak diketahui'})`)
              .join('; ')}.`,
          );
        }
        return this.buildMissingResult(requestedMode, query, attempts, missingConfig);
      }

      const primary = outputs[0];
      const fallbackUsed = orderedIds[0] !== primary.source;
      return this.toForecastResult(
        primary,
        requestedMode,
        query,
        attempts,
        fallbackUsed,
        missingConfig,
        outputs,
      );
    }

    const executionOrder = this.buildExecutionOrder(requestedMode, query, fallbackEnabled);
    const attempts: WeatherProviderAttempt[] = [];
    const missingConfig: string[] = [];

    for (let i = 0; i < executionOrder.length; i++) {
      const providerId = executionOrder[i];
      const provider = this.providerMap.get(providerId);
      if (!provider) continue;

      const capability = provider.canHandle(query);
      if (!capability.ok && capability.missingConfig) {
        missingConfig.push(...capability.missingConfig);
      }

      const { output, attempt } = await this.runProvider(provider, query, timeoutMs);
      attempts.push(attempt);

      if (output) {
        const fallbackUsed = i > 0;
        return this.toForecastResult(
          output,
          requestedMode,
          query,
          attempts,
          fallbackUsed,
          missingConfig,
        );
      }
      if (requestedMode === 'bmkg' && providerId === 'bmkg' && attempt.status === 'SKIPPED') {
        break;
      }
    }

    const failedAttempts = attempts.filter((a) => a.status === 'FAILED');
    if (failedAttempts.length > 0) {
      throw new ServiceUnavailableException(
        `Layanan cuaca sedang tidak dapat dihubungi (${attempts
          .map((a) => `${a.provider}: ${a.reason ?? a.status}`)
          .join('; ')}).`,
      );
    }

    return this.buildMissingResult(requestedMode, query, attempts, missingConfig);
  }
}

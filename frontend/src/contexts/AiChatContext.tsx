import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AI_PROCESSING_PHASES, toFriendlyAiError } from '../components/ai/aiUiHelpers';
import { useAuth } from '../hooks/useAuth';
import { apiClient } from '../services/api';
import {
  buildWeatherCacheKey,
  checkGeolocationAvailability,
  clearUserLocationAndWeatherCache,
  isSignificantLocationMove,
  readCachedLocation,
  readCachedWeather,
  writeCachedLocation,
  writeCachedWeather,
} from '../services/locationCache';
import type {
  AiChatContextRef,
  AiConversationContext,
  AiConversationSummary,
  AiMessage,
  Block,
  UserLocationContext,
  WeatherForecast,
  WorkSchedule,
} from '../types';
import {
  AiChatContext,
  type SendAiMessageOptions,
  type UserLocationStatus,
} from './ai-chat-context';

/**
 * Provider percakapan AI bersama (single source of truth).
 * Dipakai oleh halaman Agrowana AI maupun Floating AI Assistant agar keduanya
 * terhubung ke AgentOrchestratorService / backend AI Agent yang sama dan
 * berbagi riwayat percakapan secara sinkron.
 */
export const AiChatProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { accessToken, user } = useAuth();
  const initializedForUserRef = useRef<string | null>(null);
  const gpsAutoAttemptedForUserRef = useRef<string | null>(null);
  const weatherRequestSeqRef = useRef(0);
  const hasGpsWeatherRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const [conversations, setConversations] = useState<AiConversationSummary[]>([]);
  const [draftSchedules, setDraftSchedules] = useState<WorkSchedule[]>([]);
  const [draftLoadError, setDraftLoadError] = useState<string | null>(null);
  const [blocks, setBlocks] = useState<Block[]>([]);
  const [weather, setWeather] = useState<WeatherForecast | null>(null);
  const [userLocation, setUserLocation] = useState<UserLocationContext | null>(null);
  const [locationStatus, setLocationStatus] = useState<UserLocationStatus>('idle');
  const [locationError, setLocationError] = useState<string | null>(null);

  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [activeContext, setActiveContext] = useState<AiConversationContext | null>(null);
  const [pendingContextRef, setPendingContextRef] = useState<AiChatContextRef | null>(null);
  const [messages, setMessages] = useState<AiMessage[]>([]);

  const [loadingWorkspace, setLoadingWorkspace] = useState(false);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sending, setSending] = useState(false);
  const [phaseIndex, setPhaseIndex] = useState(0);
  const [inlineError, setInlineError] = useState<string | null>(null);
  const [lastFailedRequest, setLastFailedRequest] = useState<{
    text: string;
    options?: SendAiMessageOptions;
  } | null>(null);
  const [lastCreatedDraftCount, setLastCreatedDraftCount] = useState(0);

  // Reset saat pengguna logout atau berganti akun
  useEffect(() => {
    if (!accessToken || !user?.id) {
      if (initializedForUserRef.current) {
        const prevUserId = initializedForUserRef.current;
        clearUserLocationAndWeatherCache(prevUserId);
        try {
          if (typeof window !== 'undefined') {
            window.sessionStorage.removeItem(`tanipilot_gps_auto_v1:${prevUserId}`);
          }
        } catch {
          // Abaikan jika sessionStorage dibatasi
        }
      }
      initializedForUserRef.current = null;
      gpsAutoAttemptedForUserRef.current = null;
      weatherRequestSeqRef.current = 0;
      hasGpsWeatherRef.current = false;
      setConversations([]);
      setDraftSchedules([]);
      setDraftLoadError(null);
      setBlocks([]);
      setWeather(null);
      setUserLocation(null);
      setLocationStatus('idle');
      setLocationError(null);
      setActiveConversationId(null);
      setActiveContext(null);
      setPendingContextRef(null);
      setMessages([]);
      setInlineError(null);
      setLastFailedRequest(null);
      setLastCreatedDraftCount(0);
    }
  }, [accessToken, user?.id]);

  // Siklus indikator proses ramah pengguna saat AI sedang berpikir
  useEffect(() => {
    if (!sending) {
      setPhaseIndex(0);
      return;
    }
    const timer = window.setInterval(() => {
      setPhaseIndex((prev) => (prev + 1) % AI_PROCESSING_PHASES.length);
    }, 2400);
    return () => window.clearInterval(timer);
  }, [sending]);

  const loadFallbackWeatherFromSavedLocation = useCallback(
    async (
      seq: number,
      existingBlocks?: Block[],
    ): Promise<WeatherForecast | null> => {
      if (!accessToken) return null;

      // 1) Fallback utama: koordinat/ADM4 kebun aktif atau blok tersimpan
      if (typeof apiClient.getOrchards === 'function') {
        const orchards = await apiClient.getOrchards(accessToken).catch(() => []);
        const orchardWithLocation = orchards.find(
          (o) =>
            (typeof o.latitude === 'number' && typeof o.longitude === 'number') ||
            Boolean(o.adm4Code),
        );
        if (orchardWithLocation) {
          const cacheKey = user?.id
            ? buildWeatherCacheKey(user.id, {
                orchardId: orchardWithLocation.id,
                latitude: orchardWithLocation.latitude,
                longitude: orchardWithLocation.longitude,
                adm4Code: orchardWithLocation.adm4Code,
              })
            : null;
          const cached = cacheKey ? readCachedWeather(cacheKey) : null;
          if (cached) {
            return cached;
          }
          const orchardForecast = await apiClient.getWeatherForecast(accessToken, {
            orchardId: orchardWithLocation.id,
          });
          if (seq !== weatherRequestSeqRef.current || !mountedRef.current) {
            return null;
          }
          if (orchardForecast && !orchardForecast.needsLocation) {
            if (cacheKey) writeCachedWeather(cacheKey, orchardForecast);
            return orchardForecast;
          }
        }
      }

      const blockList =
        existingBlocks && existingBlocks.length > 0
          ? existingBlocks
          : typeof apiClient.getBlocks === 'function'
            ? await apiClient.getBlocks(accessToken).catch(() => [] as Block[])
            : ([] as Block[]);

      const blockWithLocation = blockList.find(
        (b) =>
          (typeof b.latitude === 'number' && typeof b.longitude === 'number') ||
          Boolean(b.adm4Code),
      );
      if (blockWithLocation) {
        const cacheKey = user?.id
          ? buildWeatherCacheKey(user.id, {
              orchardId: blockWithLocation.orchardId,
              blockId: blockWithLocation.id,
              latitude: blockWithLocation.latitude,
              longitude: blockWithLocation.longitude,
              adm4Code: blockWithLocation.adm4Code,
            })
          : null;
        const cached = cacheKey ? readCachedWeather(cacheKey) : null;
        if (cached) {
          return cached;
        }
        const blockForecast = await apiClient.getWeatherForecast(accessToken, {
          blockId: blockWithLocation.id,
        });
        if (seq !== weatherRequestSeqRef.current || !mountedRef.current) {
          return null;
        }
        if (blockForecast && !blockForecast.needsLocation) {
          if (cacheKey) writeCachedWeather(cacheKey, blockForecast);
          return blockForecast;
        }
      }

      // 2) Fallback kedua: lokasi yang tersimpan pada profil pengguna
      const profileCacheKey = user?.id ? buildWeatherCacheKey(user.id, {}) : null;
      const cachedProfile = profileCacheKey ? readCachedWeather(profileCacheKey) : null;
      if (cachedProfile) {
        return cachedProfile;
      }
      const profileForecast = await apiClient.getWeatherForecast(accessToken);
      if (seq !== weatherRequestSeqRef.current || !mountedRef.current) {
        return null;
      }
      if (profileForecast && profileForecast.available && profileCacheKey) {
        writeCachedWeather(profileCacheKey, profileForecast);
      }
      return profileForecast;
    },
    [accessToken, user?.id],
  );

  const fetchWeatherForLocation = useCallback(
    async (loc?: UserLocationContext | null, options?: { force?: boolean }) => {
      if (!accessToken) return;
      const seq = ++weatherRequestSeqRef.current;
      try {
        if (loc) {
          const cacheKey = user?.id
            ? buildWeatherCacheKey(user.id, {
                latitude: loc.latitude,
                longitude: loc.longitude,
              })
            : null;
          if (!options?.force && cacheKey) {
            const cached = readCachedWeather(cacheKey);
            if (cached) {
              if (seq === weatherRequestSeqRef.current && mountedRef.current) {
                if (loc.source === 'device_gps' && cached.available) {
                  hasGpsWeatherRef.current = true;
                }
                setWeather(
                  loc.label && cached.locationName !== loc.label
                    ? { ...cached, locationName: loc.label }
                    : cached,
                );
              }
              return;
            }
          }

          const forecast = await apiClient.getWeatherForecast(accessToken, {
            latitude: loc.latitude,
            longitude: loc.longitude,
            locationLabel: loc.label,
            locationSource: loc.source,
          });
          if (seq === weatherRequestSeqRef.current && mountedRef.current) {
            if (cacheKey && forecast.available) {
              writeCachedWeather(cacheKey, forecast);
            }
            if (loc.source === 'device_gps' && forecast.available) {
              hasGpsWeatherRef.current = true;
            }
            setWeather(forecast);
          }
          return;
        }

        const fallbackForecast = await loadFallbackWeatherFromSavedLocation(seq, blocks);
        if (seq === weatherRequestSeqRef.current && mountedRef.current) {
          setWeather(fallbackForecast);
        }
      } catch {
        if (seq === weatherRequestSeqRef.current && mountedRef.current) {
          setWeather(null);
        }
      }
    },
    [accessToken, blocks, loadFallbackWeatherFromSavedLocation, user?.id],
  );

  const requestUserLocation = useCallback(
    async (options?: { force?: boolean }): Promise<UserLocationContext | null> => {
      const availability = checkGeolocationAvailability();
      if (!availability.available) {
        setLocationStatus('unavailable');
        setLocationError(
          availability.reason ??
            'Perangkat atau browser ini tidak mendukung akses lokasi (GPS).',
        );
        await fetchWeatherForLocation(null);
        return null;
      }

      // Gunakan cache lokasi bila masih berlaku dan tidak dipaksa refresh
      if (!options?.force && user?.id) {
        const cachedLoc = readCachedLocation(user.id);
        if (cachedLoc) {
          if (mountedRef.current) {
            setUserLocation(cachedLoc);
            setLocationStatus('granted');
            setLocationError(null);
          }
          await fetchWeatherForLocation(cachedLoc);
          return cachedLoc;
        }
      }

      setLocationStatus('requesting');
      setLocationError(null);

      return new Promise((resolve) => {
        navigator.geolocation.getCurrentPosition(
          async (pos) => {
            const coords = {
              latitude: pos.coords.latitude,
              longitude: pos.coords.longitude,
            };
            const previousLoc = user?.id ? readCachedLocation(user.id) : null;
            const movedSignificantly = isSignificantLocationMove(previousLoc, coords);

            let resolvedLabel =
              !movedSignificantly && previousLoc?.label ? previousLoc.label : undefined;
            let village = !movedSignificantly ? (previousLoc?.village ?? null) : null;
            let district = !movedSignificantly ? (previousLoc?.district ?? null) : null;
            let city = !movedSignificantly ? (previousLoc?.city ?? null) : null;
            let province = !movedSignificantly ? (previousLoc?.province ?? null) : null;

            if (
              accessToken &&
              typeof apiClient.reverseGeocode === 'function' &&
              (options?.force ||
                movedSignificantly ||
                !resolvedLabel ||
                resolvedLabel === 'Lokasi perangkat Anda')
            ) {
              try {
                const geo = await apiClient.reverseGeocode(
                  accessToken,
                  coords.latitude,
                  coords.longitude,
                );
                if (geo.resolved && geo.label) {
                  resolvedLabel = geo.label;
                  village = geo.village;
                  district = geo.district;
                  city = geo.city;
                  province = geo.province;
                }
              } catch {
                // Reverse geocoding gagal — jangan mengarang nama wilayah/ADM4
              }
            }

            const loc: UserLocationContext = {
              latitude: coords.latitude,
              longitude: coords.longitude,
              accuracyM: Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : undefined,
              label: resolvedLabel ?? 'Lokasi perangkat Anda',
              village,
              district,
              city,
              province,
              source: 'device_gps',
              capturedAt: new Date().toISOString(),
            };

            if (user?.id) {
              writeCachedLocation(user.id, loc);
            }
            if (mountedRef.current) {
              setUserLocation(loc);
              setLocationStatus('granted');
              setLocationError(null);
            }
            void fetchWeatherForLocation(loc, { force: options?.force || movedSignificantly });
            resolve(loc);
          },
          (err) => {
            if (mountedRef.current) {
              if (err.code === err.PERMISSION_DENIED) {
                setLocationStatus('denied');
                setLocationError(
                  'Izin lokasi ditolak. Menggunakan lokasi kebun aktif atau profil bila tersedia.',
                );
              } else if (err.code === err.TIMEOUT) {
                setLocationStatus('unavailable');
                setLocationError(
                  'Waktu pencarian GPS habis. Menggunakan lokasi kebun aktif atau profil bila tersedia.',
                );
              } else {
                setLocationStatus('unavailable');
                setLocationError(
                  'Lokasi perangkat belum dapat diperoleh. Menggunakan lokasi kebun aktif atau profil bila tersedia.',
                );
              }
            }
            void fetchWeatherForLocation(null);
            resolve(null);
          },
          {
            enableHighAccuracy: true,
            timeout: 10000,
            maximumAge: 180000,
          },
        );
      });
    },
    [accessToken, fetchWeatherForLocation, user?.id],
  );

  const refreshWorkspace = useCallback(async () => {
    if (!accessToken) return;
    setLoadingWorkspace(true);
    setInlineError(null);
    setDraftLoadError(null);
    const weatherSeq = hasGpsWeatherRef.current ? -1 : ++weatherRequestSeqRef.current;
    try {
      const [convResult, draftResult, blockResult, weatherResult] = await Promise.allSettled([
        apiClient.getAiConversations(accessToken),
        apiClient.getWorkSchedules(accessToken, { status: 'DRAFT' }),
        apiClient.getBlocks(accessToken),
        weatherSeq === -1
          ? Promise.resolve(null)
          : userLocation
            ? apiClient.getWeatherForecast(accessToken, {
                latitude: userLocation.latitude,
                longitude: userLocation.longitude,
                locationLabel: userLocation.label,
                locationSource: userLocation.source,
              })
            : loadFallbackWeatherFromSavedLocation(weatherSeq),
      ]);

      if (!mountedRef.current) return;

      if (convResult.status === 'fulfilled') {
        setConversations(convResult.value);
      } else {
        setInlineError(
          toFriendlyAiError(convResult.reason, 'Riwayat percakapan belum dapat dimuat saat ini.'),
        );
      }

      if (draftResult.status === 'fulfilled') {
        setDraftSchedules(draftResult.value);
      } else {
        setDraftSchedules([]);
        setDraftLoadError('Daftar draft rencana kerja belum dapat dimuat saat ini.');
      }

      if (blockResult.status === 'fulfilled') {
        setBlocks(blockResult.value);
      } else {
        setBlocks([]);
      }

      if (
        weatherSeq !== -1 &&
        weatherSeq === weatherRequestSeqRef.current &&
        !hasGpsWeatherRef.current
      ) {
        if (weatherResult.status === 'fulfilled' && weatherResult.value) {
          setWeather(weatherResult.value);
          // Sinkronkan lokasi profil ke state jika tidak ada GPS aktif
          if (
            !userLocation &&
            weatherResult.value.available &&
            weatherResult.value.coordinates &&
            weatherResult.value.locationSource === 'profile_location'
          ) {
            setUserLocation({
              latitude: weatherResult.value.coordinates.latitude,
              longitude: weatherResult.value.coordinates.longitude,
              label: weatherResult.value.locationName ?? undefined,
              source: 'profile_location',
              capturedAt: weatherResult.value.fetchedAt,
            });
          }
        } else if (weatherResult.status === 'rejected') {
          setWeather(null);
        }
      }
    } finally {
      if (mountedRef.current) {
        setLoadingWorkspace(false);
      }
    }
  }, [accessToken, loadFallbackWeatherFromSavedLocation, userLocation]);

  // Muat awal sekali per sesi pengguna saat sudah login
  useEffect(() => {
    if (accessToken && user?.id && initializedForUserRef.current !== user.id) {
      initializedForUserRef.current = user.id;
      void refreshWorkspace();
    }
  }, [accessToken, user?.id, refreshWorkspace]);

  // Minta lokasi perangkat secara otomatis SEKALI per sesi login (tanpa permission loop)
  useEffect(() => {
    if (!accessToken || !user?.id) return;
    if (gpsAutoAttemptedForUserRef.current === user.id) return;

    const sessionKey = `tanipilot_gps_auto_v1:${user.id}`;
    let alreadyAttempted = false;
    try {
      if (typeof window !== 'undefined' && window.sessionStorage.getItem(sessionKey) === '1') {
        alreadyAttempted = true;
      }
    } catch {
      // Abaikan jika sessionStorage dibatasi
    }

    gpsAutoAttemptedForUserRef.current = user.id;

    if (alreadyAttempted) {
      // Gunakan cache lokasi yang masih berlaku bila ada agar Dashboard tidak menunggu lama.
      const cachedLoc = readCachedLocation(user.id);
      if (cachedLoc) {
        if (mountedRef.current) {
          setUserLocation(cachedLoc);
          setLocationStatus('granted');
          setLocationError(null);
        }
        void fetchWeatherForLocation(cachedLoc);
      }

      // Jika izin sudah pernah diberikan, ambil ulang secara diam-diam tanpa memunculkan prompt.
      if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
        void navigator.permissions
          .query({ name: 'geolocation' as PermissionName })
          .then((status) => {
            if (!mountedRef.current) return;
            if (status.state === 'granted' && !cachedLoc) {
              void requestUserLocation();
            } else if (status.state === 'denied') {
              setLocationStatus('denied');
              setLocationError(
                'Izin lokasi ditolak. Menggunakan lokasi kebun aktif atau profil bila tersedia.',
              );
              if (!cachedLoc) {
                void fetchWeatherForLocation(null);
              }
            }
          })
          .catch(() => undefined);
      }
      return;
    }

    try {
      if (typeof window !== 'undefined') {
        window.sessionStorage.setItem(sessionKey, '1');
      }
    } catch {
      // Abaikan jika sessionStorage dibatasi
    }

    void requestUserLocation();
  }, [accessToken, user?.id, requestUserLocation, fetchWeatherForLocation]);

  const openConversation = useCallback(
    async (id: string) => {
      if (!accessToken) return;
      setActiveConversationId(id);
      setInlineError(null);
      setLastFailedRequest(null);
      setLoadingMessages(true);
      try {
        const detail = await apiClient.getAiConversation(accessToken, id);
        setMessages(detail.messages);
        setActiveContext(detail.context ?? null);
      } catch (err) {
        setInlineError(
          toFriendlyAiError(err, 'Riwayat pesan pada percakapan ini belum dapat dimuat.'),
        );
      } finally {
        setLoadingMessages(false);
      }
    },
    [accessToken],
  );

  const startNewConversation = useCallback(() => {
    setActiveConversationId(null);
    setMessages([]);
    setActiveContext(null);
    setPendingContextRef(null);
    setInlineError(null);
    setLastFailedRequest(null);
    setLastCreatedDraftCount(0);
  }, []);

  const deleteConversation = useCallback(
    async (id: string): Promise<{ ok: boolean; error?: string }> => {
      if (!accessToken) return { ok: false, error: 'Sesi Anda belum aktif.' };
      try {
        await apiClient.deleteAiConversation(accessToken, id);
        setConversations((prev) => prev.filter((c) => c.id !== id));
        if (activeConversationId === id) {
          startNewConversation();
        }
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error: toFriendlyAiError(err, 'Percakapan belum dapat dihapus saat ini.'),
        };
      }
    },
    [accessToken, activeConversationId, startNewConversation],
  );

  const sendMessage = useCallback(
    async (
      rawText: string,
      options?: SendAiMessageOptions,
    ): Promise<{ ok: boolean; createdDrafts: number }> => {
      if (!accessToken) {
        setInlineError('Silakan masuk terlebih dahulu untuk menggunakan Agrowana AI.');
        return { ok: false, createdDrafts: 0 };
      }

      const trimmed = (options?.overrideText ?? rawText).trim();
      if (!trimmed) {
        return { ok: false, createdDrafts: 0 };
      }

      setSending(true);
      setInlineError(null);
      const sanitizedUserLocation: UserLocationContext | undefined = userLocation
        ? {
            latitude: userLocation.latitude,
            longitude: userLocation.longitude,
            ...(userLocation.accuracyM !== undefined ? { accuracyM: userLocation.accuracyM } : {}),
            ...(userLocation.label ? { label: userLocation.label } : {}),
            ...(userLocation.village !== undefined ? { village: userLocation.village } : {}),
            ...(userLocation.district !== undefined ? { district: userLocation.district } : {}),
            ...(userLocation.city !== undefined ? { city: userLocation.city } : {}),
            ...(userLocation.province !== undefined ? { province: userLocation.province } : {}),
            source: userLocation.source,
            ...(userLocation.capturedAt ? { capturedAt: userLocation.capturedAt } : {}),
          }
        : undefined;
      const baseContext = options?.contextRef ?? pendingContextRef ?? undefined;
      const contextToAttach: AiChatContextRef | undefined =
        baseContext || sanitizedUserLocation
          ? {
              ...(baseContext ?? {}),
              ...(sanitizedUserLocation && !baseContext?.userLocation
                ? { userLocation: sanitizedUserLocation }
                : {}),
            }
          : undefined;
      const retryOptions: SendAiMessageOptions | undefined =
        contextToAttach || options?.correction || options?.overrideText
          ? {
              ...(options?.overrideText ? { overrideText: options.overrideText } : {}),
              ...(contextToAttach ? { contextRef: contextToAttach } : {}),
              ...(options?.correction ? { correction: options.correction } : {}),
            }
          : undefined;

      try {
        const response = await apiClient.sendAiChatMessage(accessToken, {
          conversationId: activeConversationId ?? undefined,
          message: trimmed,
          contextRef: contextToAttach,
          correction: options?.correction,
          confirmPendingAction: options?.confirmPendingAction,
          cancelPendingAction: options?.cancelPendingAction,
        });

        setLastFailedRequest(null);
        setActiveConversationId(response.conversationId);
        setActiveContext(response.context ?? null);
        setPendingContextRef(null);
        setLastCreatedDraftCount(response.createdDrafts.length);

        try {
          const detail = await apiClient.getAiConversation(accessToken, response.conversationId);
          if (mountedRef.current) {
            setMessages(detail.messages);
            setActiveContext(detail.context ?? response.context ?? null);
          }
        } catch {
          if (mountedRef.current) {
            setMessages((prev) => [...prev, response.userMessage, response.assistantMessage]);
          }
        }

        const [convResult, draftResult] = await Promise.allSettled([
          apiClient.getAiConversations(accessToken),
          apiClient.getWorkSchedules(accessToken, { status: 'DRAFT' }),
        ]);
        if (convResult.status === 'fulfilled') {
          setConversations(convResult.value);
        }
        if (draftResult.status === 'fulfilled') {
          setDraftSchedules(draftResult.value);
          setDraftLoadError(null);
        } else {
          setDraftLoadError('Daftar draft rencana kerja belum dapat diperbarui saat ini.');
        }

        return { ok: true, createdDrafts: response.createdDrafts.length };
      } catch (err) {
        setLastFailedRequest({ text: trimmed, options: retryOptions });
        setInlineError(
          toFriendlyAiError(
            err,
            'Maaf, pesan Anda belum dapat dijawab saat ini. Silakan coba kembali.',
          ),
        );
        return { ok: false, createdDrafts: 0 };
      } finally {
        setSending(false);
      }
    },
    [accessToken, activeConversationId, pendingContextRef, userLocation],
  );

  const retryLastMessage = useCallback(async () => {
    if (sending || !lastFailedRequest) {
      return { ok: false, createdDrafts: 0 };
    }
    return sendMessage(lastFailedRequest.text, lastFailedRequest.options);
  }, [lastFailedRequest, sendMessage, sending]);

  const visibleMessages = useMemo(
    () => messages.filter((m) => m.role === 'USER' || m.role === 'ASSISTANT'),
    [messages],
  );

  const value = useMemo(
    () => ({
      conversations,
      draftSchedules,
      draftLoadError,
      blocks,
      weather,
      userLocation,
      locationStatus,
      locationError,
      activeConversationId,
      activeContext,
      pendingContextRef,
      messages,
      visibleMessages,
      loadingWorkspace,
      loadingMessages,
      sending,
      phaseIndex,
      inlineError,
      canRetryLastMessage: Boolean(lastFailedRequest),
      lastCreatedDraftCount,
      setPendingContextRef,
      clearInlineError: () => {
        setInlineError(null);
        setLastFailedRequest(null);
      },
      clearDraftCountNotice: () => setLastCreatedDraftCount(0),
      refreshWorkspace,
      requestUserLocation,
      openConversation,
      startNewConversation,
      deleteConversation,
      sendMessage,
      retryLastMessage,
    }),
    [
      conversations,
      draftSchedules,
      draftLoadError,
      blocks,
      weather,
      userLocation,
      locationStatus,
      locationError,
      activeConversationId,
      activeContext,
      pendingContextRef,
      messages,
      visibleMessages,
      loadingWorkspace,
      loadingMessages,
      sending,
      phaseIndex,
      inlineError,
      lastFailedRequest,
      lastCreatedDraftCount,
      refreshWorkspace,
      requestUserLocation,
      openConversation,
      startNewConversation,
      deleteConversation,
      sendMessage,
      retryLastMessage,
    ],
  );

  return <AiChatContext.Provider value={value}>{children}</AiChatContext.Provider>;
};

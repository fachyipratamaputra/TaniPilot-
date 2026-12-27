import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AI_PROCESSING_PHASES, toFriendlyAiError } from '../components/ai/aiUiHelpers';
import { useAuth } from '../hooks/useAuth';
import { apiClient } from '../services/api';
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
 * Dipakai oleh halaman TaniPilot AI maupun Floating AI Assistant agar keduanya
 * terhubung ke AgentOrchestratorService / backend AI Agent yang sama dan
 * berbagi riwayat percakapan secara sinkron.
 */
export const AiChatProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { accessToken, user } = useAuth();
  const initializedForUserRef = useRef<string | null>(null);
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
      initializedForUserRef.current = null;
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

  const fetchWeatherForLocation = useCallback(
    async (loc?: UserLocationContext | null) => {
      if (!accessToken) return;
      try {
        const forecast = await apiClient.getWeatherForecast(
          accessToken,
          loc
            ? {
                latitude: loc.latitude,
                longitude: loc.longitude,
                locationLabel: loc.label,
                locationSource: loc.source,
              }
            : undefined,
        );
        if (mountedRef.current) {
          setWeather(forecast);
        }
      } catch {
        if (mountedRef.current) {
          setWeather(null);
        }
      }
    },
    [accessToken],
  );

  const requestUserLocation = useCallback(async (): Promise<UserLocationContext | null> => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setLocationStatus('unavailable');
      setLocationError('Perangkat atau browser ini tidak mendukung akses lokasi (GPS).');
      await fetchWeatherForLocation(null);
      return null;
    }

    setLocationStatus('requesting');
    setLocationError(null);

    return new Promise((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const loc: UserLocationContext = {
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            accuracyM: Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : undefined,
            label: 'Lokasi Anda saat ini',
            source: 'device_gps',
            capturedAt: new Date().toISOString(),
          };
          if (mountedRef.current) {
            setUserLocation(loc);
            setLocationStatus('granted');
            setLocationError(null);
          }
          void fetchWeatherForLocation(loc);
          resolve(loc);
        },
        (err) => {
          if (mountedRef.current) {
            if (err.code === err.PERMISSION_DENIED) {
              setLocationStatus('denied');
              setLocationError(
                'Izin lokasi ditolak. Anda tetap dapat menyimpan lokasi di halaman Profil agar cuaca tetap akurat.',
              );
            } else {
              setLocationStatus('unavailable');
              setLocationError(
                'Lokasi perangkat belum dapat diperoleh saat ini. Silakan coba lagi atau atur lokasi di Profil.',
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
  }, [fetchWeatherForLocation]);

  const refreshWorkspace = useCallback(async () => {
    if (!accessToken) return;
    setLoadingWorkspace(true);
    setInlineError(null);
    setDraftLoadError(null);
    try {
      const [convResult, draftResult, blockResult, weatherResult] = await Promise.allSettled([
        apiClient.getAiConversations(accessToken),
        apiClient.getWorkSchedules(accessToken, { status: 'DRAFT' }),
        apiClient.getBlocks(accessToken),
        apiClient.getWeatherForecast(
          accessToken,
          userLocation
            ? {
                latitude: userLocation.latitude,
                longitude: userLocation.longitude,
                locationLabel: userLocation.label,
                locationSource: userLocation.source,
              }
            : undefined,
        ),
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

      if (weatherResult.status === 'fulfilled') {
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
      } else {
        setWeather(null);
      }
    } finally {
      if (mountedRef.current) {
        setLoadingWorkspace(false);
      }
    }
  }, [accessToken, userLocation]);

  // Muat awal sekali per sesi pengguna saat sudah login
  useEffect(() => {
    if (accessToken && user?.id && initializedForUserRef.current !== user.id) {
      initializedForUserRef.current = user.id;
      void refreshWorkspace();
    }
  }, [accessToken, user?.id, refreshWorkspace]);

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
        setInlineError('Silakan masuk terlebih dahulu untuk menggunakan TaniPilot AI.');
        return { ok: false, createdDrafts: 0 };
      }

      const trimmed = (options?.overrideText ?? rawText).trim();
      if (!trimmed) {
        return { ok: false, createdDrafts: 0 };
      }

      setSending(true);
      setInlineError(null);
      const baseContext = options?.contextRef ?? pendingContextRef ?? undefined;
      const contextToAttach: AiChatContextRef | undefined =
        baseContext || userLocation
          ? {
              ...(baseContext ?? {}),
              ...(userLocation && !baseContext?.userLocation ? { userLocation } : {}),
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

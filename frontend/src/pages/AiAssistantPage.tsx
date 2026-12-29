import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  IonAlert,
  IonBadge,
  IonButton,
  IonCard,
  IonCardContent,
  IonCardHeader,
  IonCardTitle,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonModal,
  IonSelect,
  IonSelectOption,
  IonSpinner,
  IonTextarea,
  IonTitle,
  IonToast,
  IonToolbar,
} from '@ionic/react';
import {
  addOutline,
  alertCircleOutline,
  calendarOutline,
  cameraOutline,
  chatbubblesOutline,
  checkmarkCircleOutline,
  closeOutline,
  cloudOutline,
  cloudUploadOutline,
  createOutline,
  imageOutline,
  informationCircleOutline,
  leafOutline,
  sendOutline,
  sparklesOutline,
  trashOutline,
} from 'ionicons/icons';
import { useLocation, useNavigate } from 'react-router-dom';
import robotMascot from '../assets/tanipilot-robot.jpg';
import { AgentActivityPanel } from '../components/ai/AgentActivityPanel';
import {
  AI_PROCESSING_PHASES,
  AI_STARTER_PROMPTS,
  formatRelativeTime,
  getFriendlyDraftStatusLabel,
  toFriendlyAiError,
  validatePlantImageFile,
} from '../components/ai/aiUiHelpers';
import { FormattedAiMessage } from '../components/ai/FormattedAiMessage';
import { PlantDetectionPanel } from '../components/ai/PlantDetectionPanel';
import { ReferenceImageGallery } from '../components/ai/ReferenceImageGallery';
import { useAiChat } from '../hooks/useAiChat';
import { useAuth } from '../hooks/useAuth';
import { MainLayout } from '../layouts/MainLayout';
import { apiClient } from '../services/api';
import type { AiChatContextRef } from '../types';
import { CROP_LABELS, WORK_TYPE_LABELS } from '../utils/labels';

type AiTab = 'chat' | 'detect';

export const AiAssistantPage: React.FC = () => {
  const { accessToken } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const {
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
    visibleMessages,
    loadingWorkspace,
    loadingMessages,
    sending,
    phaseIndex,
    inlineError,
    canRetryLastMessage,
    lastCreatedDraftCount,
    setPendingContextRef,
    clearInlineError,
    clearDraftCountNotice,
    refreshWorkspace,
    requestUserLocation,
    openConversation,
    startNewConversation,
    deleteConversation,
    sendMessage,
    retryLastMessage,
  } = useAiChat();

  const initialTab: AiTab = useMemo(() => {
    const params = new URLSearchParams(location.search);
    return params.get('tab') === 'detect' ? 'detect' : 'chat';
  }, [location.search]);

  const [activeTab, setActiveTab] = useState<AiTab>(initialTab);
  const [inputMessage, setInputMessage] = useState('');

  // Mobile history drawer
  const [historyModalOpen, setHistoryModalOpen] = useState(false);

  // Delete confirmation
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);

  // Inline correction form
  const [correctionTarget, setCorrectionTarget] = useState<{
    messageId: string;
    label: string;
  } | null>(null);
  const [correctionNote, setCorrectionNote] = useState('');

  // Photo attach modal inside Chat AI tab
  const [photoModalOpen, setPhotoModalOpen] = useState(false);
  const [photoBlockId, setPhotoBlockId] = useState('');
  const [photoNotes, setPhotoNotes] = useState('');
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [analyzingPhoto, setAnalyzingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);

  const [toast, setToast] = useState<{ open: boolean; message: string; color: string }>({
    open: false,
    message: '',
    color: 'success',
  });

  const showToast = (message: string, color = 'success') => {
    setToast({ open: true, message, color });
  };

  // Sinkronkan tab saat query URL berubah (misal klik dari Dashboard atau redirect /detections)
  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  // Keep optional block selection clean (blank allowed for general photo analysis)
  useEffect(() => {
    setPhotoBlockId((prev) => (prev && blocks.some((b) => b.id === prev) ? prev : ''));
  }, [blocks]);

  // Muat ulang data ruang kerja saat halaman dibuka bila belum ada data
  useEffect(() => {
    if (accessToken && conversations.length === 0 && !loadingWorkspace) {
      void refreshWorkspace();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accessToken]);

  // Toast otomatis saat AI berhasil membuat draft rencana kerja
  useEffect(() => {
    if (lastCreatedDraftCount > 0) {
      showToast(
        `${lastCreatedDraftCount} draft rencana kerja berhasil disimpan untuk Anda tinjau.`,
      );
      clearDraftCountNotice();
    }
  }, [lastCreatedDraftCount, clearDraftCountNotice]);

  // Auto-scroll ke pesan terbaru
  useEffect(() => {
    if (
      activeTab === 'chat' &&
      (visibleMessages.length > 0 || sending) &&
      typeof chatEndRef.current?.scrollIntoView === 'function'
    ) {
      chatEndRef.current.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [activeTab, visibleMessages.length, sending]);

  const handleSelectTab = (tab: AiTab) => {
    setActiveTab(tab);
    navigate(tab === 'detect' ? '/ai-assistant?tab=detect' : '/ai-assistant', { replace: true });
  };

  const handleOpenConversation = async (id: string) => {
    setHistoryModalOpen(false);
    await openConversation(id);
  };

  const handleStartNew = () => {
    startNewConversation();
    setCorrectionTarget(null);
    setCorrectionNote('');
    setHistoryModalOpen(false);
  };

  const handleConfirmDeleteConversation = async () => {
    if (!deleteTargetId) return;
    const id = deleteTargetId;
    setDeleteTargetId(null);
    const result = await deleteConversation(id);
    if (result.ok) {
      showToast('Percakapan berhasil dihapus.');
    } else if (result.error) {
      showToast(result.error, 'danger');
    }
  };

  const handleSend = async (options?: {
    overrideText?: string;
    contextRef?: AiChatContextRef;
    correction?: { targetLabel?: string; note: string };
  }) => {
    const trimmed = (options?.overrideText ?? inputMessage).trim();
    if (!trimmed) return;

    const result = await sendMessage(trimmed, options);
    if (result.ok) {
      if (!options?.overrideText) {
        setInputMessage('');
      }
      setCorrectionTarget(null);
      setCorrectionNote('');
    }
  };

  const handleSubmitCorrection = async () => {
    if (!correctionTarget) return;
    const note = correctionNote.trim();
    if (note.length < 2) {
      showToast('Tuliskan koreksi atau kendala yang Anda temui terlebih dahulu.', 'warning');
      return;
    }
    await handleSend({
      overrideText: `Saya ingin mengoreksi saran sebelumnya: ${note}. Tolong sesuaikan rekomendasi berdasarkan kondisi ini.`,
      correction: {
        targetLabel: correctionTarget.label,
        note,
      },
    });
  };

  const handlePhotoFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const check = validatePlantImageFile(file);
    if (!check.ok) {
      setPhotoError(check.error ?? 'File gambar tidak valid.');
      event.target.value = '';
      return;
    }
    setPhotoError(null);
    setPhotoFile(file);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPhotoPreviewUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleAnalyzePhotoAndAttach = async () => {
    if (!accessToken) return;
    if (!photoFile) {
      setPhotoError('Pilih foto daun atau buah terlebih dahulu.');
      return;
    }
    const check = validatePlantImageFile(photoFile);
    if (!check.ok) {
      setPhotoError(check.error ?? 'File gambar tidak valid.');
      return;
    }

    setAnalyzingPhoto(true);
    setPhotoError(null);
    try {
      const selectedBlock = photoBlockId ? blocks.find((b) => b.id === photoBlockId) : undefined;
      const result = await apiClient.detectPlantImage(accessToken, {
        blockId: selectedBlock?.id,
        image: photoFile,
        fileName: photoFile.name,
        notes: photoNotes.trim() || undefined,
      });

      const contextRef: AiChatContextRef = {
        ...(selectedBlock?.orchard?.id ? { orchardId: selectedBlock.orchard.id } : {}),
        ...(selectedBlock?.orchard?.name ? { orchardName: selectedBlock.orchard.name } : {}),
        ...(selectedBlock?.id ? { blockId: selectedBlock.id } : {}),
        ...(selectedBlock?.name ? { blockName: selectedBlock.name } : {}),
        detectionId: result.detection.id,
        storagePath: result.detection.storagePath,
        photoNotes: photoNotes.trim() || undefined,
        analysisSummary: {
          suspectedIssue: result.detection.suspectedIssue || 'Indikasi visual awal',
          visualSymptoms: result.detection.visualSymptoms,
          possibleCauses: result.possibleCauses,
          followUpAdvice: result.detection.followUpAdvice ?? undefined,
          limitations: result.limitations,
        },
      };

      setPendingContextRef(contextRef);
      setPhotoModalOpen(false);
      setPhotoFile(null);
      setPhotoPreviewUrl(null);
      setPhotoNotes('');

      const locationText = selectedBlock?.name ? ` dari ${selectedBlock.name}` : '';
      const autoQuestion = photoNotes.trim()
        ? `Saya baru mengunggah foto tanaman${locationText}. Catatan: "${photoNotes.trim()}". Apakah tanaman ini terlihat sehat, dan bagaimana penjelasannya beserta keterbatasannya?`
        : `Saya baru mengunggah foto tanaman${locationText}. Apakah tanaman ini terlihat sehat, dan bagaimana penjelasannya beserta keterbatasannya?`;

      await handleSend({
        overrideText: autoQuestion,
        contextRef,
      });
    } catch (err) {
      setPhotoError(
        toFriendlyAiError(
          err,
          'Foto belum dapat dianalisis saat ini. Anda tetap dapat berkonsultasi melalui pesan teks.',
        ),
      );
    } finally {
      setAnalyzingPhoto(false);
    }
  };

  const handleAskDetectionInChat = async (contextRef: AiChatContextRef, prompt: string) => {
    setPendingContextRef(contextRef);
    handleSelectTab('chat');
    await handleSend({ overrideText: prompt, contextRef });
  };

  const renderConversationList = () => (
    <div className="space-y-1.5">
      <IonButton
        expand="block"
        color="primary"
        size="small"
        onClick={handleStartNew}
        className="mb-2"
      >
        <IonIcon slot="start" icon={addOutline} />
        Percakapan Baru
      </IonButton>

      {loadingWorkspace ? (
        <div className="flex justify-center py-6">
          <IonSpinner name="crescent" />
        </div>
      ) : conversations.length === 0 ? (
        <p className="rounded-xl bg-slate-50 px-3 py-4 text-center text-xs text-slate-500">
          Belum ada riwayat percakapan. Mulai pertanyaan pertama Anda.
        </p>
      ) : (
        <div className="space-y-1">
          {conversations.map((conv) => {
            const active = activeConversationId === conv.id;
            return (
              <div
                key={conv.id}
                className={`group flex items-center justify-between gap-2 rounded-xl border px-3 py-2 transition ${
                  active
                    ? 'border-[#1b6b3a]/40 bg-emerald-50/70'
                    : 'border-transparent hover:border-slate-200 hover:bg-slate-50'
                }`}
              >
                <button
                  type="button"
                  onClick={() => void handleOpenConversation(conv.id)}
                  className="min-w-0 flex-1 cursor-pointer border-0 bg-transparent p-0 text-left"
                >
                  <p
                    className={`truncate text-sm ${
                      active ? 'font-bold text-[#1b6b3a]' : 'font-medium text-slate-800'
                    }`}
                  >
                    {conv.title}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {conv.messageCount} pesan • {formatRelativeTime(conv.updatedAt)}
                  </p>
                </button>
                <button
                  type="button"
                  aria-label="Hapus percakapan"
                  onClick={(e) => {
                    e.stopPropagation();
                    setDeleteTargetId(conv.id);
                  }}
                  className="cursor-pointer rounded-lg border-0 bg-transparent p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                >
                  <IonIcon icon={trashOutline} className="text-sm" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  const activeContextLabel = useMemo(() => {
    const parts: string[] = [];
    if (pendingContextRef?.blockName) {
      parts.push(`Foto terlampir: ${pendingContextRef.blockName}`);
    } else if (activeContext?.lastPhotoReference?.blockName) {
      parts.push(`Foto aktif: ${activeContext.lastPhotoReference.blockName}`);
    } else if (activeContext?.activeBlockName) {
      parts.push(`Blok: ${activeContext.activeBlockName}`);
    } else if (activeContext?.activeOrchardName) {
      parts.push(`Kebun: ${activeContext.activeOrchardName}`);
    }
    if (activeContext?.lastAnalysisResult?.suspectedIssue) {
      parts.push(`Indikasi awal: ${activeContext.lastAnalysisResult.suspectedIssue}`);
    }
    return parts;
  }, [activeContext, pendingContextRef]);

  return (
    <MainLayout title="TaniPilot AI">
      <div className="mx-auto max-w-7xl space-y-4 pb-10 lg:pb-12">
        {/* Header Terpadu TaniPilot AI */}
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3">
            <div className="h-12 w-12 shrink-0 overflow-hidden rounded-2xl border border-emerald-200 bg-white shadow-xs">
              <img
                src={robotMascot}
                alt="TaniPilot AI"
                className="h-full w-full object-cover"
              />
            </div>
            <div>
              <h1 className="text-xl font-bold text-[#102116]">TaniPilot AI</h1>
              <p className="text-sm text-slate-600">
                Asisten percakapan kebun dan deteksi foto tanaman dalam satu ruang kerja.
              </p>
            </div>
          </div>

          {activeTab === 'chat' && (
            <div className="flex items-center gap-2">
              <IonButton
                fill="outline"
                size="small"
                className="lg:hidden"
                onClick={() => setHistoryModalOpen(true)}
              >
                <IonIcon slot="start" icon={chatbubblesOutline} />
                Riwayat ({conversations.length})
              </IonButton>
              <IonButton size="small" fill="outline" onClick={handleStartNew}>
                <IonIcon slot="start" icon={addOutline} />
                Percakapan Baru
              </IonButton>
            </div>
          )}
        </div>

        {/* Navigasi Tab Internal: Chat AI | Deteksi Tanaman */}
        <div
          role="tablist"
          aria-label="Fitur TaniPilot AI"
          className="inline-flex w-full rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xs sm:w-auto"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'chat'}
            onClick={() => handleSelectTab('chat')}
            className={`flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl border-0 px-5 py-2.5 text-sm font-semibold transition sm:flex-none ${
              activeTab === 'chat'
                ? 'bg-[#1b6b3a] text-white shadow-xs'
                : 'bg-transparent text-slate-600 hover:bg-slate-50 hover:text-[#102116]'
            }`}
          >
            <IonIcon icon={sparklesOutline} className="text-base" />
            <span>Chat AI</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'detect'}
            onClick={() => handleSelectTab('detect')}
            className={`flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl border-0 px-5 py-2.5 text-sm font-semibold transition sm:flex-none ${
              activeTab === 'detect'
                ? 'bg-[#1b6b3a] text-white shadow-xs'
                : 'bg-transparent text-slate-600 hover:bg-slate-50 hover:text-[#102116]'
            }`}
          >
            <IonIcon icon={cameraOutline} className="text-base" />
            <span>Deteksi Tanaman</span>
          </button>
        </div>

        {/* Tab 1: Chat AI */}
        {activeTab === 'chat' ? (
          <>
            {inlineError && (
              <div className="flex items-start justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-sm text-amber-900">
                <div className="flex flex-1 flex-col gap-2">
                  <div className="flex items-start gap-2.5">
                    <IonIcon icon={alertCircleOutline} className="mt-0.5 shrink-0 text-lg" />
                    <p>{inlineError}</p>
                  </div>
                  {canRetryLastMessage && (
                    <div className="pl-7">
                      <button
                        type="button"
                        disabled={sending}
                        onClick={async () => {
                          const res = await retryLastMessage();
                          if (res.ok) {
                            setInputMessage('');
                          }
                        }}
                        className="cursor-pointer rounded-lg border border-amber-400 bg-white px-3 py-1 text-xs font-semibold text-amber-900 transition hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        Coba Lagi
                      </button>
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  aria-label="Tutup pemberitahuan"
                  onClick={clearInlineError}
                  className="cursor-pointer border-0 bg-transparent p-0 text-amber-800"
                >
                  <IonIcon icon={closeOutline} className="text-lg" />
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              {/* Sidebar Desktop */}
              <aside className="hidden space-y-4 lg:col-span-4 lg:block xl:col-span-3">
                <IonCard className="m-0">
                  <IonCardHeader className="pb-2">
                    <div className="flex items-center gap-2">
                      <IonIcon icon={chatbubblesOutline} className="text-lg text-[#1b6b3a]" />
                      <IonCardTitle className="text-sm font-bold text-[#102116]">
                        Riwayat Percakapan
                      </IonCardTitle>
                    </div>
                  </IonCardHeader>
                  <IonCardContent className="pt-1">{renderConversationList()}</IonCardContent>
                </IonCard>

                <IonCard className="m-0">
                  <IonCardHeader className="pb-2">
                    <div className="flex items-center gap-2">
                      <IonIcon icon={cloudOutline} className="text-lg text-[#1b6b3a]" />
                      <IonCardTitle className="text-sm font-bold text-[#102116]">
                        Cuaca Lokasi Anda
                      </IonCardTitle>
                    </div>
                  </IonCardHeader>
                  <IonCardContent className="space-y-2.5 pt-0 text-xs text-slate-700">
                    {!weather || weather.needsLocation ? (
                      <div className="space-y-2">
                        <p className="text-slate-600">
                          Aktifkan lokasi perangkat Anda untuk menampilkan kondisi cuaca terkini
                          di sekitar Anda.
                        </p>
                        {locationError && (
                          <p className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800">
                            {locationError}
                          </p>
                        )}
                        <IonButton
                          size="small"
                          expand="block"
                          fill="outline"
                          disabled={locationStatus === 'requesting'}
                          onClick={() => void requestUserLocation()}
                        >
                          {locationStatus === 'requesting'
                            ? 'Mengambil Lokasi...'
                            : 'Aktifkan Lokasi Saat Ini'}
                        </IonButton>
                      </div>
                    ) : weather.current ? (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <p className="truncate font-semibold text-[#102116]">
                            {weather.locationName || 'Lokasi Anda saat ini'}
                          </p>
                          <div className="flex shrink-0 items-center gap-1">
                            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-700">
                              {weather.source === 'bmkg'
                                ? 'BMKG'
                                : weather.source === 'open-meteo'
                                  ? 'Open-Meteo'
                                  : weather.provider || 'Cuaca'}
                            </span>
                            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-[#1b6b3a]">
                              {userLocation?.source === 'device_gps' ||
                              weather.locationSource === 'device_gps'
                                ? 'GPS'
                                : weather.locationSource === 'profile_location'
                                  ? 'Profil'
                                  : weather.locationSource === 'orchard_block'
                                    ? 'Kebun'
                                    : 'Manual'}
                            </span>
                          </div>
                        </div>
                        {weather.fallbackUsed && (
                          <p className="rounded-lg bg-amber-50 px-2 py-1 text-[10px] text-amber-800">
                            Menggunakan provider alternatif ({weather.source === 'bmkg' ? 'BMKG' : 'Open-Meteo'}).
                          </p>
                        )}
                        {weather.current.conditionLabel && (
                          <p className="text-xs font-medium text-[#1b6b3a]">
                            {weather.current.conditionLabel}
                          </p>
                        )}
                        <div className="grid grid-cols-2 gap-2 rounded-lg bg-slate-50 p-2">
                          <div>
                            <p className="text-[10px] text-slate-500">Suhu</p>
                            <p className="text-sm font-bold text-[#102116]">
                              {weather.current.temperatureC ?? '-'} °C
                            </p>
                          </div>
                          <div>
                            <p className="text-[10px] text-slate-500">Kelembapan</p>
                            <p className="text-sm font-bold text-[#102116]">
                              {weather.current.relativeHumidityPct ?? '-'}%
                            </p>
                          </div>
                          <div>
                            <p className="text-[10px] text-slate-500">Curah Hujan</p>
                            <p className="text-sm font-bold text-[#102116]">
                              {weather.current.precipitationMm !== null &&
                              weather.current.precipitationMm !== undefined
                                ? `${weather.current.precipitationMm} mm`
                                : 'T/A'}
                            </p>
                          </div>
                          <div>
                            <p className="text-[10px] text-slate-500">Angin</p>
                            <p className="text-sm font-bold text-[#102116]">
                              {weather.current.windSpeedKmh ?? '-'} km/jam
                            </p>
                          </div>
                        </div>
                        <p className="text-[10px] text-slate-500">
                          Prakiraan: {(weather.forecastTime || weather.current.time).replace('T', ' ')}
                          {weather.timezone ? ` (${weather.timezone})` : ''}
                        </p>
                        {weather.analysisDate && (
                          <p className="text-[10px] text-slate-400">
                            Pembaruan BMKG: {weather.analysisDate.replace('T', ' ')}
                          </p>
                        )}
                        <IonButton
                          size="small"
                          fill="clear"
                          expand="block"
                          disabled={locationStatus === 'requesting'}
                          onClick={() => void requestUserLocation()}
                        >
                          Perbarui Lokasi GPS
                        </IonButton>
                      </div>
                    ) : (
                      <p className="text-slate-500">Informasi cuaca belum tersedia saat ini.</p>
                    )}
                  </IonCardContent>
                </IonCard>
              </aside>

              {/* Area Percakapan Utama */}
              <main className="space-y-4 lg:col-span-8 xl:col-span-9">
                <IonCard className="m-0 overflow-hidden">
                  {activeContextLabel.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 border-b border-emerald-100 bg-emerald-50/70 px-4 py-2 text-xs text-[#1b6b3a]">
                      <IonIcon icon={leafOutline} className="shrink-0 text-sm" />
                      <span className="font-semibold">Konteks aktif:</span>
                      {activeContextLabel.map((item, idx) => (
                        <span
                          key={idx}
                          className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#1b6b3a] shadow-xs"
                        >
                          {item}
                        </span>
                      ))}
                    </div>
                  )}

                  <IonCardContent className="space-y-4 p-4">
                    <div className="max-h-[520px] min-h-[340px] space-y-4 overflow-y-auto pr-1">
                      {loadingMessages ? (
                        <div className="flex flex-col items-center justify-center gap-2 py-16 text-xs text-slate-500">
                          <IonSpinner name="crescent" />
                          <p>Memuat percakapan...</p>
                        </div>
                      ) : visibleMessages.length === 0 ? (
                        <div className="flex flex-col items-center justify-center space-y-4 py-8 text-center">
                          <div className="h-20 w-20 overflow-hidden rounded-full border-2 border-emerald-200 bg-white shadow-sm">
                            <img
                              src={robotMascot}
                              alt="Robot TaniPilot AI"
                              className="h-full w-full object-cover"
                            />
                          </div>
                          <div className="max-w-md space-y-1.5">
                            <h2 className="text-base font-bold text-[#102116]">
                              Ada yang bisa dibantu untuk kebun Anda hari ini?
                            </h2>
                            <p className="text-xs leading-relaxed text-slate-600">
                              Tanyakan kondisi tanaman, cuaca, stok bahan, jadwal kerja, atau susun
                              draft rencana perawatan untuk Anda tinjau.
                            </p>
                          </div>
                          <div className="grid w-full max-w-xl grid-cols-1 gap-2 sm:grid-cols-2">
                            {AI_STARTER_PROMPTS.map((item) => (
                              <button
                                key={item.label}
                                type="button"
                                onClick={() => void handleSend({ overrideText: item.prompt })}
                                disabled={sending}
                                className="cursor-pointer rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-left transition hover:border-[#1b6b3a]/50 hover:bg-emerald-50/40"
                              >
                                <p className="text-xs font-bold text-[#1b6b3a]">{item.label}</p>
                                <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-600">
                                  {item.prompt}
                                </p>
                              </button>
                            ))}
                          </div>
                        </div>
                      ) : (
                        visibleMessages.map((msg) => {
                          const isUser = msg.role === 'USER';
                          const meta = msg.metadata;

                          if (isUser) {
                            return (
                              <div key={msg.id} className="flex justify-end">
                                <div className="max-w-[85%] rounded-2xl rounded-br-md bg-[#1b6b3a] px-4 py-2.5 text-sm text-white shadow-xs">
                                  {meta?.contextRef?.detectionId && (
                                    <div className="mb-1.5 inline-flex items-center gap-1 rounded-full bg-white/15 px-2 py-0.5 text-[11px]">
                                      <IonIcon icon={imageOutline} className="text-xs" />
                                      <span>
                                        Foto {meta.contextRef.blockName ?? 'tanaman'} terlampir
                                      </span>
                                    </div>
                                  )}
                                  {meta?.correction && (
                                    <div className="mb-1.5 inline-flex items-center gap-1 rounded-full bg-amber-300/25 px-2 py-0.5 text-[11px]">
                                      <IonIcon icon={createOutline} className="text-xs" />
                                      <span>Koreksi pengelola</span>
                                    </div>
                                  )}
                                  <p className="whitespace-pre-wrap leading-relaxed">
                                    {msg.content}
                                  </p>
                                </div>
                              </div>
                            );
                          }

                          const sources = meta?.sourcesUsed ?? [];
                          const drafts = meta?.createdDrafts ?? [];
                          const updatedDrafts = meta?.updatedDrafts ?? [];
                          const submittedDrafts = meta?.submittedDrafts ?? [];
                          const mutated = meta?.mutatedRecords ?? [];
                          const refImages = meta?.referenceImages ?? [];
                          const pendingConfirm = meta?.pendingConfirmation ?? null;
                          const steps = meta?.progressSteps ?? [];
                          const toolExecs = meta?.toolExecutions ?? [];
                          const gaps = meta?.dataGaps ?? [];
                          const analysis = meta?.activeAnalysis;
                          const clarifications = meta?.clarificationQuestions ?? [];
                          const entityLabels: Record<string, string> = {
                            Orchard: 'Kebun',
                            Block: 'Blok',
                            InventoryItem: 'Inventaris',
                            DoseRule: 'Aturan Dosis',
                            StockMovement: 'Mutasi Stok',
                          };
                          const actionLabels: Record<string, string> = {
                            CREATED: 'Tersimpan',
                            UPDATED: 'Diperbarui',
                            STOCK_ADJUSTED: 'Stok Diperbarui',
                          };

                          return (
                            <div key={msg.id} className="flex items-start gap-2.5">
                              <div className="mt-0.5 h-8 w-8 shrink-0 overflow-hidden rounded-full border border-emerald-200 bg-white">
                                <img
                                  src={robotMascot}
                                  alt="AI"
                                  className="h-full w-full object-cover"
                                />
                              </div>
                              <div className="w-full max-w-[90%] space-y-2.5 rounded-2xl rounded-bl-md border border-slate-200 bg-white px-4 py-3 shadow-xs">
                                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#1b6b3a]">
                                  <span>TaniPilot AI</span>
                                </div>

                                {analysis && (
                                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 text-xs text-slate-700">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <p className="font-bold text-[#102116]">
                                        Hasil Analisis Awal: {analysis.suspectedIssue}
                                      </p>
                                      <IonBadge color="warning" className="text-[10px]">
                                        Indikasi Awal
                                      </IonBadge>
                                    </div>
                                    {analysis.visualSymptoms.length > 0 && (
                                      <p className="mt-1">
                                        <span className="font-semibold">Gejala teramati:</span>{' '}
                                        {analysis.visualSymptoms.join(', ')}
                                      </p>
                                    )}
                                    <p className="mt-1 text-[11px] text-slate-600">
                                      Keterbatasan: {analysis.limitations}
                                    </p>
                                  </div>
                                )}

                                <FormattedAiMessage text={msg.content} />

                                {refImages.length > 0 && (
                                  <ReferenceImageGallery images={refImages} />
                                )}

                                {steps.length > 0 && (mutated.length > 0 || Boolean(pendingConfirm)) && (
                                  <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
                                    <p className="font-semibold text-slate-700">Tahapan:</p>
                                    <ol className="mt-1 list-decimal space-y-0.5 pl-4">
                                      {steps.map((step, idx) => (
                                        <li key={`${step}-${idx}`}>{step}</li>
                                      ))}
                                    </ol>
                                  </div>
                                )}

                                <AgentActivityPanel toolExecutions={toolExecs} />

                                {mutated.length > 0 && (
                                  <div className="space-y-1.5 pt-1">
                                    {mutated.map((rec) => (
                                      <div
                                        key={`${rec.entityType}-${rec.id}`}
                                        className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 text-xs text-slate-800"
                                      >
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                          <p className="font-bold text-[#102116]">
                                            {entityLabels[rec.entityType] ?? rec.entityType}: {rec.label}
                                          </p>
                                          <IonBadge color="success" className="text-[10px]">
                                            {actionLabels[rec.action] ?? rec.action}
                                          </IonBadge>
                                        </div>
                                        {rec.details && (
                                          <p className="mt-0.5 text-[11px] text-slate-600">
                                            {rec.details}
                                          </p>
                                        )}
                                        <p className="mt-1 font-mono text-[10px] text-emerald-900">
                                          ID: {rec.id}
                                        </p>
                                      </div>
                                    ))}
                                  </div>
                                )}

                                {pendingConfirm &&
                                  activeContext?.pendingConfirmation?.id === pendingConfirm.id && (
                                    <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
                                      <div className="flex flex-wrap items-center justify-between gap-2">
                                        <p className="font-bold">
                                          Konfirmasi Diperlukan: {pendingConfirm.label}
                                        </p>
                                        <IonBadge color="warning" className="text-[10px]">
                                          Menunggu Konfirmasi
                                        </IonBadge>
                                      </div>
                                      <p className="mt-1 text-[11px] leading-relaxed">
                                        {pendingConfirm.summary}
                                      </p>
                                      <div className="mt-2.5 flex flex-wrap gap-2">
                                        <button
                                          type="button"
                                          disabled={sending}
                                          onClick={() =>
                                            void sendMessage('Ya, konfirmasi dan jalankan perubahan stok ini.', {
                                              confirmPendingAction: true,
                                            })
                                          }
                                          className="rounded-lg bg-[#1b6b3a] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#15572f] disabled:opacity-50"
                                        >
                                          Konfirmasi &amp; Jalankan
                                        </button>
                                        <button
                                          type="button"
                                          disabled={sending}
                                          onClick={() =>
                                            void sendMessage('Batalkan perubahan stok ini.', {
                                              cancelPendingAction: true,
                                            })
                                          }
                                          className="rounded-lg border border-amber-400 bg-white px-3 py-1.5 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
                                        >
                                          Batalkan
                                        </button>
                                      </div>
                                    </div>
                                  )}

                                {drafts.length > 0 && (
                                  <div className="space-y-2 pt-1">
                                    {drafts.map((draft) => (
                                      <div
                                        key={draft.id}
                                        className="rounded-xl border border-amber-200 bg-amber-50/60 p-3 text-xs text-slate-800"
                                      >
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                          <p className="font-bold text-[#102116]">{draft.title}</p>
                                          <IonBadge color="warning" className="text-[10px]">
                                            {getFriendlyDraftStatusLabel(draft.status)}
                                          </IonBadge>
                                        </div>
                                        <p className="mt-1 text-slate-600">
                                          {WORK_TYPE_LABELS[draft.workType]}
                                          {draft.block?.name ? ` • ${draft.block.name}` : ''} •{' '}
                                          {new Date(draft.scheduledAt).toLocaleString('id-ID')}
                                        </p>
                                        {draft.recommendationReason && (
                                          <p className="mt-1">{draft.recommendationReason}</p>
                                        )}
                                        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                                          <span className="font-mono text-[10px] text-amber-900">
                                            ID: {draft.id}
                                          </span>
                                          <button
                                            type="button"
                                            onClick={() => navigate('/approvals')}
                                            className="cursor-pointer rounded-lg border border-amber-400 bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100"
                                          >
                                            Tinjau di Persetujuan
                                          </button>
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                )}

                                {updatedDrafts.length > 0 && (
                                  <div className="space-y-2 pt-1">
                                    {updatedDrafts.map((draft) => (
                                      <div
                                        key={`upd-${draft.id}`}
                                        className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 text-xs text-slate-800"
                                      >
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                          <p className="font-bold text-[#102116]">
                                            Revisi Draft: {draft.title}
                                          </p>
                                          <IonBadge color="warning" className="text-[10px]">
                                            {getFriendlyDraftStatusLabel(draft.status)}
                                          </IonBadge>
                                        </div>
                                        <p className="mt-1 font-mono text-[10px] text-emerald-900">
                                          ID: {draft.id}
                                        </p>
                                        <button
                                          type="button"
                                          onClick={() => navigate('/approvals')}
                                          className="mt-2 cursor-pointer rounded-lg border border-emerald-400 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#1b6b3a] hover:bg-emerald-50"
                                        >
                                          Tinjau di Persetujuan
                                        </button>
                                      </div>
                                    ))}
                                  </div>
                                )}

                                {submittedDrafts.length > 0 && (
                                  <div className="space-y-1.5 pt-1">
                                    {submittedDrafts.map((item) => (
                                      <div
                                        key={`sub-${item.scheduleId}`}
                                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/60 px-3 py-2 text-xs text-amber-950"
                                      >
                                        <div>
                                          <p className="font-semibold">
                                            Diajukan untuk Persetujuan: {item.title || item.scheduleId}
                                          </p>
                                          <p className="font-mono text-[10px]">
                                            ID: {item.scheduleId} • Status: {item.status}
                                          </p>
                                        </div>
                                        <button
                                          type="button"
                                          onClick={() => navigate('/approvals')}
                                          className="cursor-pointer rounded-lg border border-amber-400 bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100"
                                        >
                                          Buka Persetujuan
                                        </button>
                                      </div>
                                    ))}
                                  </div>
                                )}

                                {sources.length > 0 && (
                                  <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2">
                                    <span className="text-[11px] font-semibold text-slate-500">
                                      Sumber:
                                    </span>
                                    {sources.map((src, idx) => (
                                      <span
                                        key={`${src.label}-${idx}`}
                                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] ${
                                          src.status === 'USED'
                                            ? 'bg-emerald-50 text-[#1b6b3a]'
                                            : 'bg-slate-100 text-slate-500'
                                        }`}
                                      >
                                        <IonIcon
                                          icon={
                                            src.status === 'USED'
                                              ? checkmarkCircleOutline
                                              : informationCircleOutline
                                          }
                                          className="text-xs"
                                        />
                                        <span>
                                          {src.label}
                                          {src.status === 'WAITING_INTEGRATION'
                                            ? ' (belum tersedia)'
                                            : ''}
                                        </span>
                                      </span>
                                    ))}
                                  </div>
                                )}

                                {gaps.length > 0 && (
                                  <div className="rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
                                    <p className="font-semibold text-slate-700">
                                      Catatan keterbatasan:
                                    </p>
                                    <ul className="mt-0.5 ml-4 list-disc space-y-0.5">
                                      {gaps.map((gap, idx) => (
                                        <li key={idx}>{gap}</li>
                                      ))}
                                    </ul>
                                  </div>
                                )}

                                {clarifications.length > 0 && (
                                  <div className="flex flex-wrap gap-1.5 pt-1">
                                    {clarifications.map((q, idx) => (
                                      <button
                                        key={idx}
                                        type="button"
                                        onClick={() => setInputMessage(q)}
                                        className="cursor-pointer rounded-full border border-[#1b6b3a]/30 bg-white px-2.5 py-1 text-[11px] text-[#1b6b3a] hover:bg-emerald-50"
                                      >
                                        {q}
                                      </button>
                                    ))}
                                  </div>
                                )}

                                <div className="flex items-center justify-between gap-2 pt-1">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setCorrectionTarget({
                                        messageId: msg.id,
                                        label: drafts[0]?.title || 'Rekomendasi Sebelumnya',
                                      });
                                      setCorrectionNote('');
                                    }}
                                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border-0 bg-transparent px-1.5 py-1 text-[11px] font-medium text-slate-500 hover:bg-slate-100 hover:text-[#1b6b3a]"
                                  >
                                    <IonIcon icon={createOutline} className="text-xs" />
                                    <span>Koreksi / Beri masukan</span>
                                  </button>
                                  <span className="text-[10px] text-slate-400">
                                    {new Date(msg.createdAt).toLocaleTimeString('id-ID', {
                                      hour: '2-digit',
                                      minute: '2-digit',
                                    })}
                                  </span>
                                </div>

                                {correctionTarget?.messageId === msg.id && (
                                  <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/40 p-3">
                                    <p className="text-xs font-semibold text-[#102116]">
                                      Sampaikan koreksi atau kendala di lapangan
                                    </p>
                                    <IonTextarea
                                      rows={2}
                                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs"
                                      placeholder="Contoh: Bahan ini sulit ditemukan di daerah kami, atau cuaca sedang sering hujan..."
                                      value={correctionNote}
                                      onIonInput={(e) =>
                                        setCorrectionNote(String(e.detail.value ?? ''))
                                      }
                                    />
                                    <div className="flex justify-end gap-2">
                                      <IonButton
                                        size="small"
                                        fill="clear"
                                        color="medium"
                                        onClick={() => setCorrectionTarget(null)}
                                      >
                                        Batal
                                      </IonButton>
                                      <IonButton
                                        size="small"
                                        color="primary"
                                        disabled={sending || correctionNote.trim().length < 2}
                                        onClick={() => void handleSubmitCorrection()}
                                      >
                                        Kirim Koreksi
                                      </IonButton>
                                    </div>
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })
                      )}

                      {sending && (
                        <AgentActivityPanel
                          isProcessing
                          processingLabel={AI_PROCESSING_PHASES[phaseIndex]}
                        />
                      )}

                      <div ref={chatEndRef} />
                    </div>

                    {/* Input Pesan */}
                    <div className="space-y-2 border-t border-slate-200 pt-3">
                      <IonTextarea
                        className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm"
                        rows={2}
                        autoGrow
                        placeholder="Tulis pertanyaan atau kondisi kebun yang ingin dibahas..."
                        value={inputMessage}
                        onIonInput={(e) => setInputMessage(String(e.detail.value ?? ''))}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault();
                            if (!sending && inputMessage.trim()) {
                              void handleSend();
                            }
                          }
                        }}
                      />
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <IonButton
                            size="small"
                            fill="outline"
                            onClick={() => {
                              setPhotoError(null);
                              setPhotoModalOpen(true);
                            }}
                          >
                            <IonIcon slot="start" icon={cameraOutline} />
                            Lampirkan Foto
                          </IonButton>
                          <p className="hidden text-[11px] text-slate-500 sm:block">
                            Saran bersifat pendampingan. Keputusan akhir tetap berada pada Anda.
                          </p>
                        </div>
                        <IonButton
                          color="primary"
                          size="small"
                          disabled={sending || !inputMessage.trim()}
                          onClick={() => void handleSend()}
                        >
                          {sending ? (
                            <>
                              <IonSpinner name="crescent" className="mr-1.5" />
                              Memproses...
                            </>
                          ) : (
                            <>
                              <IonIcon slot="start" icon={sendOutline} />
                              Kirim
                            </>
                          )}
                        </IonButton>
                      </div>
                      <p className="text-[11px] text-slate-500 sm:hidden">
                        Saran bersifat pendampingan. Keputusan akhir tetap berada pada Anda.
                      </p>
                    </div>
                  </IonCardContent>
                </IonCard>

                {/* Draft Rencana Kerja */}
                <IonCard className="m-0">
                  <IonCardHeader className="pb-2">
                    <div className="flex items-center gap-2">
                      <IonIcon icon={calendarOutline} className="text-lg text-[#1b6b3a]" />
                      <IonCardTitle className="text-sm font-bold text-[#102116]">
                        Draft Rencana Kerja Anda ({draftSchedules.length})
                      </IonCardTitle>
                    </div>
                  </IonCardHeader>
                  <IonCardContent className="space-y-2.5 pt-0">
                    {draftLoadError && (
                      <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                        {draftLoadError}
                      </p>
                    )}
                    {draftSchedules.length === 0 ? (
                      !draftLoadError && (
                        <p className="text-xs text-slate-500">
                          Belum ada draft rencana kerja. Anda dapat meminta asisten menyusun draft
                          saat dibutuhkan, lalu meninjau sebelum menyetujuinya.
                        </p>
                      )
                    ) : (
                      draftSchedules.map((draft) => (
                        <div
                          key={draft.id}
                          className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="font-bold text-[#102116]">{draft.title}</p>
                            <IonBadge color="warning">
                              {getFriendlyDraftStatusLabel(draft.status)}
                            </IonBadge>
                          </div>
                          <p className="mt-1">
                            {WORK_TYPE_LABELS[draft.workType]}
                            {draft.block?.name ? ` • ${draft.block.name}` : ''} •{' '}
                            {new Date(draft.scheduledAt).toLocaleString('id-ID')}
                          </p>
                          {draft.recommendationReason && (
                            <p className="mt-1 text-slate-600">{draft.recommendationReason}</p>
                          )}
                          {draft.limitations && (
                            <p className="mt-1 text-[11px] text-amber-800">
                              Keterbatasan: {draft.limitations}
                            </p>
                          )}
                          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                            <span className="font-mono text-[10px] text-slate-500">
                              ID: {draft.id}
                            </span>
                            <button
                              type="button"
                              onClick={() => navigate('/approvals')}
                              className="cursor-pointer rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#1b6b3a] hover:bg-emerald-50"
                            >
                              Tinjau di Persetujuan
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </IonCardContent>
                </IonCard>
              </main>
            </div>
          </>
        ) : (
          /* Tab 2: Deteksi Tanaman (Terpadu) */
          <PlantDetectionPanel
            onAskInChat={(contextRef, prompt) => void handleAskDetectionInChat(contextRef, prompt)}
          />
        )}

        {/* Modal Riwayat Percakapan untuk Mobile */}
        <IonModal isOpen={historyModalOpen} onDidDismiss={() => setHistoryModalOpen(false)}>
          <IonHeader>
            <IonToolbar>
              <IonTitle className="text-base font-bold">Riwayat Percakapan</IonTitle>
              <IonButton slot="end" fill="clear" onClick={() => setHistoryModalOpen(false)}>
                <IonIcon icon={closeOutline} />
              </IonButton>
            </IonToolbar>
          </IonHeader>
          <div className="overflow-y-auto p-4">{renderConversationList()}</div>
        </IonModal>

        {/* Modal Lampirkan Foto Tanaman di Tab Chat AI */}
        <IonModal isOpen={photoModalOpen} onDidDismiss={() => setPhotoModalOpen(false)}>
          <IonHeader>
            <IonToolbar>
              <IonTitle className="text-base font-bold">Analisis Foto Tanaman</IonTitle>
              <IonButton slot="end" fill="clear" onClick={() => setPhotoModalOpen(false)}>
                <IonIcon icon={closeOutline} />
              </IonButton>
            </IonToolbar>
          </IonHeader>
          <div className="space-y-4 overflow-y-auto p-4">
            <p className="text-xs text-slate-600">
              Unggah foto daun atau buah agar asisten dapat memberikan indikasi visual awal beserta
              keterbatasannya.
            </p>

            {photoError && (
              <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
                {photoError}
              </div>
            )}

            <IonItem className="rounded-xl border border-slate-200">
              <IonLabel position="stacked">Pilih Blok Kebun (Opsional)</IonLabel>
              <IonSelect
                value={photoBlockId}
                placeholder="Tanpa blok (umum)"
                onIonChange={(e) => setPhotoBlockId(String(e.detail.value ?? ''))}
              >
                <IonSelectOption value="">Tanpa blok (umum)</IonSelectOption>
                {blocks.map((block) => (
                  <IonSelectOption key={block.id} value={block.id}>
                    {block.orchard?.name ? `${block.orchard.name} — ` : ''}
                    {block.name} ({CROP_LABELS[block.cropType]})
                  </IonSelectOption>
                ))}
              </IonSelect>
            </IonItem>

            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4">
              {photoPreviewUrl ? (
                <img
                  src={photoPreviewUrl}
                  alt="Pratinjau foto tanaman"
                  className="max-h-52 w-full rounded-lg object-contain"
                />
              ) : (
                <div className="space-y-2 py-6 text-center text-xs text-slate-500">
                  <IonIcon icon={leafOutline} className="text-3xl text-slate-400" />
                  <p>Format JPEG, PNG, atau WEBP (maks. 4 MB)</p>
                </div>
              )}
              <IonButton
                size="small"
                fill="outline"
                className="mt-3"
                onClick={() => fileInputRef.current?.click()}
              >
                <IonIcon slot="start" icon={cloudUploadOutline} />
                {photoFile ? 'Ganti Foto' : 'Pilih Foto'}
              </IonButton>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={handlePhotoFileChange}
              />
            </div>

            <IonItem className="rounded-xl border border-slate-200">
              <IonTextarea
                label="Catatan Pengamatan (Opsional)"
                labelPlacement="stacked"
                rows={2}
                placeholder="Contoh: Daun bagian atas mulai menguning sejak beberapa hari lalu"
                value={photoNotes}
                onIonInput={(e) => setPhotoNotes(String(e.detail.value ?? ''))}
              />
            </IonItem>

            <IonButton
              expand="block"
              color="primary"
              disabled={analyzingPhoto || !photoFile}
              onClick={() => void handleAnalyzePhotoAndAttach()}
            >
              {analyzingPhoto ? (
                <>
                  <IonSpinner name="crescent" className="mr-2" />
                  Memeriksa Foto...
                </>
              ) : (
                <>
                  <IonIcon slot="start" icon={sparklesOutline} />
                  Kirim &amp; Analisis Foto
                </>
              )}
            </IonButton>
          </div>
        </IonModal>

        {/* Konfirmasi Hapus Percakapan */}
        <IonAlert
          isOpen={Boolean(deleteTargetId)}
          header="Hapus Percakapan?"
          message="Riwayat pesan pada percakapan ini akan dihapus."
          buttons={[
            { text: 'Batal', role: 'cancel', handler: () => setDeleteTargetId(null) },
            {
              text: 'Hapus',
              role: 'destructive',
              handler: () => void handleConfirmDeleteConversation(),
            },
          ]}
          onDidDismiss={() => setDeleteTargetId(null)}
        />

        <IonToast
          isOpen={toast.open}
          message={toast.message}
          color={toast.color}
          duration={4000}
          onDidDismiss={() => setToast((prev) => ({ ...prev, open: false }))}
        />
      </div>
    </MainLayout>
  );
};

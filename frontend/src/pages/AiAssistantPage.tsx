import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AppIcon } from '../components/common/AppIcon';
import { IonAlert, IonBadge, IonButton, IonCard, IonCardContent, IonCardHeader, IonCardTitle, IonHeader, IonModal, IonSpinner, IonTextarea, IonTitle, IonToast, IonToolbar } from '@ionic/react';

import { useNavigate } from 'react-router-dom';
import robotMascot from '../assets/agrowana-mascot.webp';
import { AgentActivityPanel } from '../components/ai/AgentActivityPanel';
import {
  AI_PROCESSING_PHASES,
  AI_STARTER_PROMPTS,
  dataUrlToBlob,
  formatRelativeTime,
  getFriendlyDraftStatusLabel,
  toFriendlyAiError,
  validatePlantImageFile,
} from '../components/ai/aiUiHelpers';
import { FormattedAiMessage } from '../components/ai/FormattedAiMessage';
import { ReferenceImageGallery } from '../components/ai/ReferenceImageGallery';
import { WeatherCard } from '../components/common/WeatherCard';
import { useAiChat } from '../hooks/useAiChat';
import { useAuth } from '../hooks/useAuth';
import { MainLayout } from '../layouts/MainLayout';
import { apiClient } from '../services/api';
import type {
  AiChatContextRef,
  PlantDetectionAnalysis,
  PlantDetectionRagMeta,
  PlantDetectionRecommendedAction,
  PlantDetectionReference,
} from '../types';
import { capturePlantPhoto, getPlatformInfo } from '../utils/capacitor';
import { CROP_LABELS, WORK_TYPE_LABELS } from '../utils/labels';

interface AttachedDetectionVisual {
  detectionId: string;
  previewUrl: string | null;
  signedImageUrl: string | null;
  analysis?: PlantDetectionAnalysis;
  references: PlantDetectionReference[];
  recommendedActions: PlantDetectionRecommendedAction[];
  ragMeta?: PlantDetectionRagMeta;
}

export const AiAssistantPage: React.FC = () => {
  const { accessToken } = useAuth();
  const navigate = useNavigate();
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);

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

  // Inline photo attachment (Gemini Vision terintegrasi langsung ke Chat AI)
  const [selectedImage, setSelectedImage] = useState<{
    blob: Blob;
    fileName: string;
    previewUrl: string;
  } | null>(null);
  const [photoBlockId, setPhotoBlockId] = useState('');
  const [analyzingPhoto, setAnalyzingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [detectionVisuals, setDetectionVisuals] = useState<
    Record<string, AttachedDetectionVisual>
  >({});

  const [toast, setToast] = useState<{ open: boolean; message: string; color: string }>({
    open: false,
    message: '',
    color: 'success',
  });

  const isBusy = sending || analyzingPhoto;

  const showToast = (message: string, color = 'success') => {
    setToast({ open: true, message, color });
  };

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

  // Muat signed URL & metadata RAG untuk detectionId yang muncul pada riwayat percakapan saat dibuka kembali
  useEffect(() => {
    if (!accessToken) return;
    const neededIds = visibleMessages
      .map((m) => m.metadata?.contextRef?.detectionId ?? m.metadata?.activeAnalysis?.detectionId)
      .filter((id): id is string => Boolean(id) && !detectionVisuals[id as string]);

    if (neededIds.length === 0) return;

    let active = true;
    apiClient
      .getDetections(accessToken)
      .then((list) => {
        if (!active || !Array.isArray(list)) return;
        setDetectionVisuals((prev) => {
          const next = { ...prev };
          let changed = false;
          for (const det of list) {
            if (!neededIds.includes(det.id) || next[det.id]) continue;
            next[det.id] = {
              detectionId: det.id,
              previewUrl: null,
              signedImageUrl: det.signedImageUrl ?? null,
              references: det.references ?? [],
              recommendedActions: det.recommendedActions ?? [],
              ragMeta: det.ragMeta ?? undefined,
            };
            changed = true;
          }
          return changed ? next : prev;
        });
      })
      .catch(() => undefined);

    return () => {
      active = false;
    };
  }, [accessToken, visibleMessages, detectionVisuals]);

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
      (visibleMessages.length > 0 || sending || analyzingPhoto) &&
      typeof chatEndRef.current?.scrollIntoView === 'function'
    ) {
      chatEndRef.current.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [visibleMessages.length, sending, analyzingPhoto]);

  const handleOpenConversation = async (id: string) => {
    setHistoryModalOpen(false);
    await openConversation(id);
  };

  const handleStartNew = () => {
    startNewConversation();
    setCorrectionTarget(null);
    setCorrectionNote('');
    clearSelectedImage();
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

  const clearSelectedImage = () => {
    setSelectedImage(null);
    setPhotoError(null);
    if (cameraInputRef.current) cameraInputRef.current.value = '';
    if (galleryInputRef.current) galleryInputRef.current.value = '';
  };

  const attachFile = (file: File) => {
    setPhotoError(null);
    const check = validatePlantImageFile(file);
    if (!check.ok) {
      setPhotoError(check.error ?? 'File gambar tidak valid.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setSelectedImage({
          blob: file,
          fileName: file.name || 'plant-photo.jpg',
          previewUrl: reader.result,
        });
      }
    };
    reader.onerror = () => {
      setPhotoError('Gambar tidak dapat dibaca. Silakan pilih file lain.');
    };
    reader.readAsDataURL(file);
  };

  const handleFileInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    attachFile(file);
    event.target.value = '';
  };

  const handleCameraClick = async () => {
    setPhotoError(null);
    if (getPlatformInfo().isNative) {
      try {
        const captured = await capturePlantPhoto('camera');
        const blob = dataUrlToBlob(captured.dataUrl);
        const fileName = `plant-camera.${captured.format || 'jpg'}`;
        const check = validatePlantImageFile({
          type: blob.type,
          size: blob.size,
          name: fileName,
        });
        if (!check.ok) {
          setPhotoError(check.error ?? 'Foto kamera tidak dapat digunakan.');
          return;
        }
        setSelectedImage({
          blob,
          fileName,
          previewUrl: captured.dataUrl,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message.toLowerCase() : '';
        if (msg.includes('cancel')) return;
        setPhotoError(
          toFriendlyAiError(
            err,
            'Kamera belum dapat diakses. Anda dapat memilih foto dari galeri perangkat.',
          ),
        );
        galleryInputRef.current?.click();
      }
      return;
    }
    cameraInputRef.current?.click();
  };

  const handleGalleryClick = async () => {
    setPhotoError(null);
    if (getPlatformInfo().isNative) {
      try {
        const captured = await capturePlantPhoto('gallery');
        const blob = dataUrlToBlob(captured.dataUrl);
        const fileName = `plant-gallery.${captured.format || 'jpg'}`;
        const check = validatePlantImageFile({
          type: blob.type,
          size: blob.size,
          name: fileName,
        });
        if (!check.ok) {
          setPhotoError(check.error ?? 'Gambar dari galeri tidak dapat digunakan.');
          return;
        }
        setSelectedImage({
          blob,
          fileName,
          previewUrl: captured.dataUrl,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message.toLowerCase() : '';
        if (msg.includes('cancel')) return;
        setPhotoError(
          toFriendlyAiError(err, 'Galeri perangkat belum dapat diakses saat ini.'),
        );
      }
      return;
    }
    galleryInputRef.current?.click();
  };

  const handleSend = async (options?: {
    overrideText?: string;
    contextRef?: AiChatContextRef;
    correction?: { targetLabel?: string; note: string };
  }) => {
    if (isBusy) return;

    // Jika ada foto terlampir (dan bukan override dari tombol starter/koreksi),
    // jalankan analisis Gemini Vision + RAG terlebih dahulu lalu teruskan ke Chat AI.
    if (selectedImage && !options?.overrideText) {
      if (!accessToken) {
        setPhotoError('Silakan masuk terlebih dahulu untuk menganalisis foto tanaman.');
        return;
      }

      const check = validatePlantImageFile({
        type: selectedImage.blob.type,
        size: selectedImage.blob.size,
        name: selectedImage.fileName,
      });
      if (!check.ok) {
        setPhotoError(check.error ?? 'File gambar tidak valid.');
        return;
      }

      const userQuestion = inputMessage.trim();
      const attachedPreview = selectedImage.previewUrl;
      const attachedBlob = selectedImage.blob;
      const attachedName = selectedImage.fileName;
      const selectedBlock = photoBlockId
        ? blocks.find((b) => b.id === photoBlockId)
        : undefined;

      setAnalyzingPhoto(true);
      setPhotoError(null);
      try {
        const result = await apiClient.detectPlantImage(accessToken, {
          blockId: selectedBlock?.id,
          image: attachedBlob,
          fileName: attachedName,
          notes: userQuestion || undefined,
        });

        const detectionId = result.detection.id;
        setDetectionVisuals((prev) => ({
          ...prev,
          [detectionId]: {
            detectionId,
            previewUrl: attachedPreview,
            signedImageUrl: result.signedImageUrl ?? result.detection.signedImageUrl ?? null,
            analysis: result.analysis,
            references: result.references ?? [],
            recommendedActions: result.recommendedActions ?? [],
            ragMeta: result.ragMeta,
          },
        }));

        const contextRef: AiChatContextRef = {
          ...(selectedBlock?.orchard?.id || selectedBlock?.orchardId
            ? { orchardId: selectedBlock?.orchard?.id ?? selectedBlock?.orchardId }
            : {}),
          ...(selectedBlock?.orchard?.name ? { orchardName: selectedBlock.orchard.name } : {}),
          ...(selectedBlock?.id ? { blockId: selectedBlock.id } : {}),
          ...(selectedBlock?.name ? { blockName: selectedBlock.name } : {}),
          detectionId,
          storagePath: result.detection.storagePath,
          photoNotes: userQuestion || undefined,
          analysisSummary: {
            suspectedIssue: result.detection.suspectedIssue || 'Indikasi visual awal',
            visualSymptoms: result.detection.visualSymptoms,
            possibleCauses: result.possibleCauses,
            followUpAdvice: result.detection.followUpAdvice ?? undefined,
            limitations: result.limitations,
          },
        };

        setPendingContextRef(contextRef);
        setInputMessage('');
        clearSelectedImage();
        setAnalyzingPhoto(false);

        if (result.analysis?.needsRetake) {
          showToast('Foto belum cukup jelas. Hasil dan keterbatasan tetap ditampilkan di chat.', 'warning');
        }

        const locationText = selectedBlock?.name ? ` dari ${selectedBlock.name}` : '';
        const promptToSend =
          userQuestion ||
          `Saya mengunggah foto tanaman${locationText}. Tolong analisis kemungkinan gejala, faktor penyebab, rekomendasi penanganan berdasarkan referensi yang tersedia, serta keterbatasannya.`;

        const chatResult = await sendMessage(promptToSend, { contextRef });
        if (!chatResult.ok) {
          setInputMessage(userQuestion);
        }
      } catch (err) {
        setPhotoError(
          toFriendlyAiError(
            err,
            'Foto belum dapat dianalisis saat ini. Anda tetap dapat berkonsultasi melalui pesan teks.',
          ),
        );
        setAnalyzingPhoto(false);
      }
      return;
    }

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

  const canSend = !isBusy && (Boolean(inputMessage.trim()) || Boolean(selectedImage));

  const renderConversationList = () => (
    <div className="space-y-1.5">
      <IonButton
        expand="block"
        color="primary"
        size="small"
        onClick={handleStartNew}
        className="mb-2"
      >
        <AppIcon slot="start" name="add-outline" />
        Percakapan Baru
      </IonButton>

      {loadingWorkspace ? (
        <div className="flex justify-center py-6">
          <IonSpinner name="crescent" />
        </div>
      ) : conversations.length === 0 ? (
        <p className="rounded-xl bg-slate-50 px-3 py-4 text-center text-xs text-slate-500">
          Belum ada riwayat percakapan. Mulai pertanyaan pertama Anda atau kirim foto tanaman.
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
                    ? 'border-[#245B35]/40 bg-emerald-50/70'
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
                      active ? 'font-bold text-[#245B35]' : 'font-medium text-slate-800'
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
                  <AppIcon name="trash-outline" className="text-sm" />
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
    <MainLayout title="AI Agent">
      <div className="mx-auto max-w-7xl space-y-3 sm:space-y-4">
        {/* Header Terpadu AI Agent */}
        <div className="flex flex-col justify-between gap-2.5 sm:flex-row sm:items-center">
          <div className="flex min-w-0 items-center gap-3">
            <div className="h-11 w-11 shrink-0 overflow-hidden rounded-2xl border border-emerald-200 bg-white shadow-xs sm:h-12 sm:w-12">
              <img
                src={robotMascot}
                alt="AI Agent"
                className="h-full w-full object-cover"
              />
            </div>
            <div className="min-w-0">
              <h1 className="text-lg font-bold text-[#1F2D24] sm:text-xl">AI Agent</h1>
              <p className="truncate text-xs text-slate-600 sm:text-sm">
                Konsultasi kebun &amp; deteksi foto tanaman dalam satu percakapan.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 lg:hidden">
            <IonButton
              fill="outline"
              size="small"
              onClick={() => setHistoryModalOpen(true)}
            >
              <AppIcon slot="start" name="chatbubbles-outline" />
              Riwayat ({conversations.length})
            </IonButton>
            <IonButton size="small" fill="outline" onClick={handleStartNew}>
              <AppIcon slot="start" name="add-outline" />
              Baru
            </IonButton>
          </div>
          <IonButton
            fill="outline"
            size="small"
            onClick={() => navigate('/recommendations')}
          >
            <AppIcon slot="start" name="document-text-outline" />
            Rekomendasi tersimpan
          </IonButton>
        </div>

        {inlineError && (
          <div className="flex items-start justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 sm:p-3.5 sm:text-sm">
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <div className="flex items-start gap-2">
                <AppIcon name="alert-circle-outline" className="mt-0.5 shrink-0 text-lg" />
                <p className="min-w-0 break-words">{inlineError}</p>
              </div>
              {canRetryLastMessage && (
                <div className="pl-7">
                  <button
                    type="button"
                    disabled={isBusy}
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
              <AppIcon name="close-outline" className="text-lg" />
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Sidebar Desktop */}
          <aside className="hidden space-y-4 lg:col-span-4 lg:block xl:col-span-3">
            <IonCard className="m-0">
              <IonCardHeader className="pb-2">
                <div className="flex items-center gap-2">
                  <AppIcon name="chatbubbles-outline" className="text-lg text-[#245B35]" />
                  <IonCardTitle className="text-sm font-bold text-[#1F2D24]">
                    Riwayat Percakapan
                  </IonCardTitle>
                </div>
              </IonCardHeader>
              <IonCardContent className="pt-1">{renderConversationList()}</IonCardContent>
            </IonCard>

            <WeatherCard
              accessToken={accessToken}
              initialWeather={weather}
              userLocation={userLocation}
              locationStatus={locationStatus}
              locationError={locationError}
              onRequestLocation={requestUserLocation}
              compact
            />
          </aside>

          {/* Ruang Kerja Percakapan Tunggal */}
          <main className="min-w-0 space-y-4 lg:col-span-8 xl:col-span-9">
            <IonCard className="m-0 overflow-hidden">
              {activeContextLabel.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 border-b border-emerald-100 bg-emerald-50/70 px-3.5 py-2 text-xs text-[#245B35] sm:px-4">
                  <AppIcon name="leaf-outline" className="shrink-0 text-sm" />
                  <span className="font-semibold">Konteks aktif:</span>
                  {activeContextLabel.map((item, idx) => (
                    <span
                      key={idx}
                      className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#245B35] shadow-xs"
                    >
                      {item}
                    </span>
                  ))}
                </div>
              )}

              <IonCardContent className="flex flex-col space-y-3 p-3 sm:space-y-4 sm:p-4">
                {/* Area Riwayat Pesan */}
                <div className="max-h-[54dvh] min-h-[260px] space-y-3.5 overflow-y-auto pr-1 sm:max-h-[520px] sm:min-h-[340px] sm:space-y-4">
                  {loadingMessages ? (
                    <div className="flex flex-col items-center justify-center gap-2 py-16 text-xs text-slate-500">
                      <IonSpinner name="crescent" />
                      <p>Memuat percakapan...</p>
                    </div>
                  ) : visibleMessages.length === 0 ? (
                    <div className="flex flex-col items-center justify-center space-y-3.5 py-6 text-center sm:space-y-4 sm:py-8">
                      <div className="h-16 w-16 overflow-hidden rounded-full border-2 border-emerald-200 bg-white shadow-sm sm:h-20 sm:w-20">
                        <img
                          src={robotMascot}
                          alt="Ikon AI Agent"
                          className="h-full w-full object-cover"
                        />
                      </div>
                      <div className="max-w-md space-y-1">
                        <h2 className="text-sm font-bold text-[#1F2D24] sm:text-base">
                          Ada yang bisa dibantu untuk kebun Anda hari ini?
                        </h2>
                        <p className="text-xs leading-relaxed text-slate-600">
                          Tanyakan cuaca, stok bahan, jadwal kerja, atau langsung lampirkan foto daun/buah
                          dari kamera maupun galeri untuk dianalisis.
                        </p>
                      </div>
                      <div className="grid w-full max-w-xl grid-cols-1 gap-2 sm:grid-cols-2">
                        {AI_STARTER_PROMPTS.map((item) => (
                          <button
                            key={item.label}
                            type="button"
                            onClick={() => void handleSend({ overrideText: item.prompt })}
                            disabled={isBusy}
                            className="cursor-pointer rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-left transition hover:border-[#245B35]/50 hover:bg-emerald-50/40"
                          >
                            <p className="text-xs font-bold text-[#245B35]">{item.label}</p>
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
                        const userDetectionId = meta?.contextRef?.detectionId;
                        const userVisual = userDetectionId
                          ? detectionVisuals[userDetectionId]
                          : undefined;
                        const userImageSrc =
                          userVisual?.previewUrl || userVisual?.signedImageUrl || null;

                        return (
                          <div key={msg.id} className="flex justify-end">
                            <div className="max-w-[88%] space-y-2 rounded-2xl rounded-br-md bg-[#245B35] px-3.5 py-2.5 text-sm text-white shadow-xs sm:max-w-[82%] sm:px-4">
                              {userImageSrc && (
                                <img
                                  src={userImageSrc}
                                  alt="Foto tanaman yang diunggah"
                                  loading="lazy"
                                  decoding="async"
                                  className="max-h-52 w-full rounded-xl border border-white/20 object-cover"
                                />
                              )}
                              {userDetectionId && (
                                <div className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2 py-0.5 text-[11px]">
                                  <AppIcon name="image-outline" className="text-xs" />
                                  <span>
                                    Foto {meta?.contextRef?.blockName ?? 'tanaman'} terlampir
                                  </span>
                                </div>
                              )}
                              {meta?.correction && (
                                <div className="inline-flex items-center gap-1 rounded-full bg-amber-300/25 px-2 py-0.5 text-[11px]">
                                  <AppIcon name="create-outline" className="text-xs" />
                                  <span>Koreksi pengelola</span>
                                </div>
                              )}
                              <p className="whitespace-pre-wrap break-words text-[13px] leading-relaxed sm:text-sm">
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
                      const visualDetail = analysis?.detectionId
                        ? detectionVisuals[analysis.detectionId]
                        : undefined;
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
                        <div key={msg.id} className="flex items-start gap-2 sm:gap-2.5">
                          <div className="mt-0.5 h-7 w-7 shrink-0 overflow-hidden rounded-full border border-emerald-200 bg-white sm:h-8 sm:w-8">
                            <img
                              src={robotMascot}
                              alt="AI"
                              className="h-full w-full object-cover"
                            />
                          </div>
                          <div className="min-w-0 w-full max-w-[92%] space-y-2.5 rounded-2xl rounded-bl-md border border-slate-200 bg-white px-3.5 py-2.5 shadow-xs sm:max-w-[90%] sm:px-4 sm:py-3">
                            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#245B35]">
                              <span>AI Agent</span>
                            </div>

                            {analysis && (
                              <div className="space-y-1.5 rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 text-xs text-slate-700">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <p className="font-bold text-[#1F2D24]">
                                    Hasil Analisis Awal: {analysis.suspectedIssue}
                                  </p>
                                  <IonBadge
                                    color={visualDetail?.analysis?.needsRetake ? 'danger' : 'warning'}
                                    className="text-[10px]"
                                  >
                                    {visualDetail?.analysis?.needsRetake
                                      ? 'Perlu Foto Ulang'
                                      : 'Indikasi Awal'}
                                  </IonBadge>
                                </div>
                                {visualDetail?.analysis?.needsRetake &&
                                  visualDetail.analysis.retakeGuidance && (
                                    <p className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-900">
                                      Panduan foto ulang: {visualDetail.analysis.retakeGuidance}
                                    </p>
                                  )}
                                {analysis.visualSymptoms.length > 0 && (
                                  <p>
                                    <span className="font-semibold">Gejala teramati:</span>{' '}
                                    {analysis.visualSymptoms.join(', ')}
                                  </p>
                                )}
                                {analysis.possibleCauses.length > 0 && (
                                  <p>
                                    <span className="font-semibold">Kemungkinan penyebab:</span>{' '}
                                    {analysis.possibleCauses.join(', ')}
                                  </p>
                                )}
                                <p className="text-[11px] text-slate-600">
                                  Keterbatasan: {analysis.limitations}
                                </p>

                                {visualDetail?.references && visualDetail.references.length > 0 && (
                                  <div className="mt-1.5 space-y-1 border-t border-emerald-200/70 pt-2">
                                    <p className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#245B35]">
                                      <AppIcon name="book-outline" className="text-xs" />
                                      Referensi Agronomi Terkait:
                                    </p>
                                    <ul className="ml-4 list-disc space-y-0.5 text-[11px] text-slate-600">
                                      {visualDetail.references.slice(0, 3).map((ref) => (
                                        <li key={ref.id}>
                                          <a
                                            href={ref.url}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="font-medium text-[#245B35] underline decoration-[#245B35]/40 underline-offset-2"
                                          >
                                            {ref.title}
                                          </a>{' '}
                                          <span className="text-slate-500">({ref.source})</span>
                                        </li>
                                      ))}
                                    </ul>
                                  </div>
                                )}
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
                                      <p className="font-bold text-[#1F2D24]">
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
                                      className="rounded-lg bg-[#245B35] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#15572f] disabled:opacity-50"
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
                                      <p className="font-bold text-[#1F2D24]">{draft.title}</p>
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
                                      <p className="font-bold text-[#1F2D24]">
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
                                      className="mt-2 cursor-pointer rounded-lg border border-emerald-400 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#245B35] hover:bg-emerald-50"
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
                                        ? 'bg-emerald-50 text-[#245B35]'
                                        : 'bg-slate-100 text-slate-500'
                                    }`}
                                  >
                                    <AppIcon
                                      name={
                                        src.status === 'USED'
                                          ? 'checkmark-circle-outline'
                                          : 'information-circle-outline'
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
                                    className="cursor-pointer rounded-full border border-[#245B35]/30 bg-white px-2.5 py-1 text-[11px] text-[#245B35] hover:bg-emerald-50"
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
                                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border-0 bg-transparent px-1.5 py-1 text-[11px] font-medium text-slate-500 hover:bg-slate-100 hover:text-[#245B35]"
                              >
                                <AppIcon name="create-outline" className="text-xs" />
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
                                <p className="text-xs font-semibold text-[#1F2D24]">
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

                  {(analyzingPhoto || sending) && (
                    <AgentActivityPanel
                      isProcessing
                      processingLabel={
                        analyzingPhoto
                          ? 'Mengunggah & menganalisis foto tanaman...'
                          : AI_PROCESSING_PHASES[phaseIndex]
                      }
                    />
                  )}

                  <div ref={chatEndRef} />
                </div>

                {/* Area Composer Terpadu: Lampiran Kamera/Galeri + Input Pertanyaan + Kirim */}
                <div className="scroll-mb-36 space-y-2 border-t border-[#E5EBE2] bg-white pt-3">
                  {/* Hidden file inputs for Camera & Gallery */}
                  <input
                    ref={cameraInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    aria-label="Input foto kamera"
                    className="hidden"
                    onChange={handleFileInputChange}
                  />
                  <input
                    ref={galleryInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                    aria-label="Input gambar galeri"
                    className="hidden"
                    onChange={handleFileInputChange}
                  />

                  {photoError && (
                    <div className="flex items-start justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                      <div className="flex items-start gap-2">
                        <AppIcon name="alert-circle-outline" className="mt-0.5 shrink-0 text-base" />
                        <span>{photoError}</span>
                      </div>
                      <button
                        type="button"
                        aria-label="Tutup error foto"
                        onClick={() => setPhotoError(null)}
                        className="cursor-pointer border-0 bg-transparent p-0 text-amber-800"
                      >
                        <AppIcon name="close-outline" />
                      </button>
                    </div>
                  )}

                  {/* Pratinjau Foto Terlampir Sebelum Dikirim */}
                  {selectedImage && (
                    <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/50 p-2.5">
                      <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-lg border border-emerald-200 bg-white">
                        <img
                          src={selectedImage.previewUrl}
                          alt="Pratinjau foto tanaman"
                          className="h-full w-full object-cover"
                        />
                        <button
                          type="button"
                          aria-label="Hapus foto terlampir"
                          disabled={isBusy}
                          onClick={clearSelectedImage}
                          className="absolute top-0.5 right-0.5 flex h-5 w-5 cursor-pointer items-center justify-center rounded-full border-0 bg-slate-900/75 text-white hover:bg-red-600 disabled:opacity-50"
                        >
                          <AppIcon name="close-outline" className="text-xs" />
                        </button>
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="truncate text-xs font-semibold text-[#1F2D24]">
                          {selectedImage.fileName}
                        </p>
                        {blocks.length > 0 ? (
                          <select
                            aria-label="Pilih blok kebun (opsional)"
                            value={photoBlockId}
                            disabled={isBusy}
                            onChange={(e) => setPhotoBlockId(e.target.value)}
                            className="w-full max-w-xs rounded-lg border border-emerald-200 bg-white px-2 py-1 text-[11px] text-slate-700 outline-none focus:border-[#245B35]"
                          >
                            <option value="">Tanpa blok (umum)</option>
                            {blocks.map((block) => (
                              <option key={block.id} value={block.id}>
                                {block.orchard?.name ? `${block.orchard.name} — ` : ''}
                                {block.name} ({CROP_LABELS[block.cropType]})
                              </option>
                            ))}
                          </select>
                        ) : (
                          <p className="text-[11px] text-[#245B35]">
                            Siap dianalisis dengan Gemini Vision (JPEG/PNG/WEBP, maks. 4 MB).
                          </p>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Baris Input Bersih: Kamera | Galeri | Pertanyaan | Kirim */}
                  <div className="flex items-end gap-1.5 sm:gap-2">
                    <button
                      type="button"
                      title="Ambil foto dengan kamera"
                      aria-label="Ambil foto dengan kamera"
                      disabled={isBusy}
                      onClick={() => void handleCameraClick()}
                      className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-[#245B35] transition hover:border-[#245B35]/40 hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <AppIcon name="camera-outline" className="text-lg" />
                    </button>
                    <button
                      type="button"
                      title="Unggah foto dari galeri"
                      aria-label="Unggah foto dari galeri"
                      disabled={isBusy}
                      onClick={() => void handleGalleryClick()}
                      className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-[#245B35] transition hover:border-[#245B35]/40 hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <AppIcon name="image-outline" className="text-lg" />
                    </button>
                    <textarea
                      rows={1}
                      value={inputMessage}
                      disabled={isBusy}
                      aria-label="Kolom pertanyaan AI Agent"
                      onChange={(e) => setInputMessage(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          if (canSend) {
                            void handleSend();
                          }
                        }
                      }}
                      placeholder={
                        selectedImage
                          ? 'Tanyakan soal foto ini (mis. Ini tanaman saya kenapa ya?)...'
                          : 'Tulis pertanyaan atau lampirkan foto tanaman...'
                      }
                      className="max-h-28 min-h-[40px] flex-1 resize-none scroll-mb-36 rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-800 outline-none focus:border-[#245B35] focus:bg-white disabled:opacity-60"
                    />
                    <button
                      type="button"
                      aria-label="Kirim pesan"
                      disabled={!canSend}
                      onClick={() => void handleSend()}
                      className="flex h-10 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl border-0 bg-[#245B35] px-3.5 text-sm font-semibold text-white transition hover:bg-[#153D29] disabled:cursor-not-allowed disabled:opacity-50 sm:px-4"
                    >
                      {isBusy ? (
                        <IonSpinner name="crescent" className="h-4 w-4 text-white" />
                      ) : (
                        <>
                          <AppIcon name="send-outline" className="text-base" />
                          <span className="hidden sm:inline">Kirim</span>
                        </>
                      )}
                    </button>
                  </div>

                  <p className="text-[11px] text-slate-500">
                    Hasil analisis foto bersifat indikasi visual awal (JPEG/PNG/WEBP, maks. 4 MB). Keputusan akhir tetap berada pada Anda.
                  </p>
                </div>
              </IonCardContent>
            </IonCard>

            {/* Draft Rencana Kerja */}
            <IonCard className="m-0">
              <IonCardHeader className="pb-2">
                <div className="flex items-center gap-2">
                  <AppIcon name="calendar-outline" className="text-lg text-[#245B35]" />
                  <IonCardTitle className="text-sm font-bold text-[#1F2D24]">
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
                        <p className="font-bold text-[#1F2D24]">{draft.title}</p>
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
                          className="cursor-pointer rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#245B35] hover:bg-emerald-50"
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

        {/* Modal Riwayat Percakapan untuk Mobile */}
        <IonModal isOpen={historyModalOpen} onDidDismiss={() => setHistoryModalOpen(false)}>
          <IonHeader>
            <IonToolbar>
              <IonTitle className="text-base font-bold">Riwayat Percakapan</IonTitle>
              <IonButton slot="end" fill="clear" onClick={() => setHistoryModalOpen(false)}>
                <AppIcon name="close-outline" />
              </IonButton>
            </IonToolbar>
          </IonHeader>
          <div className="overflow-y-auto p-4">{renderConversationList()}</div>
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

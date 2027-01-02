import React, { useEffect, useRef, useState } from 'react';
import { AppIcon } from '../common/AppIcon';
import { IonSpinner } from '@ionic/react';

import { useLocation, useNavigate } from 'react-router-dom';
import robotMascot from '../../assets/agrowana-mascot.webp';
import { useAiChat } from '../../hooks/useAiChat';
import { useAuth } from '../../hooks/useAuth';
import { apiClient } from '../../services/api';
import type { AiChatContextRef } from '../../types';
import { capturePlantPhoto, getPlatformInfo } from '../../utils/capacitor';
import {
  AI_PROCESSING_PHASES,
  dataUrlToBlob,
  toFriendlyAiError,
  validatePlantImageFile,
} from './aiUiHelpers';
import { FormattedAiMessage } from './FormattedAiMessage';
import { ReferenceImageGallery } from './ReferenceImageGallery';

const HIDDEN_ROUTES = ['/login', '/register', '/onboarding', '/forgot-password', '/ai-assistant', '/ai'];

/**
 * Floating Agrowana AI Assistant global.
 * Dipasang satu kali pada App.tsx di luar IonRouterOutlet agar tidak terduplikasi
 * saat berpindah halaman dan selalu berbagi riwayat percakapan yang sama dengan
 * halaman Agrowana AI melalui AiChatProvider.
 */
export const FloatingAiAssistant: React.FC = () => {
  const { user, accessToken } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const {
    blocks,
    visibleMessages,
    activeConversationId,
    activeContext,
    sending,
    phaseIndex,
    inlineError,
    canRetryLastMessage,
    clearInlineError,
    startNewConversation,
    sendMessage,
    retryLastMessage,
  } = useAiChat();

  const [panelOpen, setPanelOpen] = useState(false);
  const [bubbleVisible, setBubbleVisible] = useState(true);
  const [bubbleDismissed, setBubbleDismissed] = useState(false);
  const [inputValue, setInputValue] = useState('');
  const [selectedImage, setSelectedImage] = useState<{
    blob: Blob;
    fileName: string;
    previewUrl: string;
  } | null>(null);
  const [selectedBlockId, setSelectedBlockId] = useState('');
  const [uploadingImage, setUploadingImage] = useState(false);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);

  const endRef = useRef<HTMLDivElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);

  const isBusy = sending || uploadingImage;

  const shouldHide =
    !user || !accessToken || HIDDEN_ROUTES.some((route) => location.pathname.startsWith(route));

  // Sinkronkan pilihan blok opsional (kosong diperbolehkan untuk analisis foto tanpa blok)
  useEffect(() => {
    setSelectedBlockId((prev) => {
      if (!prev) return '';
      return blocks.some((b) => b.id === prev) ? prev : '';
    });
  }, [blocks]);

  // Sembunyikan balon sapaan secara otomatis setelah beberapa saat agar tidak mengganggu
  useEffect(() => {
    if (shouldHide || panelOpen || bubbleDismissed) return;
    const timer = window.setTimeout(() => {
      setBubbleVisible(false);
    }, 9000);
    return () => window.clearTimeout(timer);
  }, [shouldHide, panelOpen, bubbleDismissed]);

  // Tutup panel dengan tombol Escape agar interaksi keyboard nyaman
  useEffect(() => {
    if (!panelOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setPanelOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [panelOpen]);

  // Auto scroll ke pesan terbaru ketika panel terbuka
  useEffect(() => {
    if (
      panelOpen &&
      (visibleMessages.length > 0 || sending || uploadingImage) &&
      typeof endRef.current?.scrollIntoView === 'function'
    ) {
      endRef.current.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [panelOpen, visibleMessages.length, sending, uploadingImage]);

  if (shouldHide) {
    return null;
  }

  const handleOpenPanel = () => {
    setPanelOpen(true);
    setBubbleVisible(false);
  };

  const handleClosePanel = () => {
    setPanelOpen(false);
  };

  const handleMinimizePanel = () => {
    setPanelOpen(false);
  };

  const handleDismissBubble = (e: React.MouseEvent) => {
    e.stopPropagation();
    setBubbleVisible(false);
    setBubbleDismissed(true);
  };

  const clearSelectedImage = () => {
    setSelectedImage(null);
    setAttachmentError(null);
    if (cameraInputRef.current) cameraInputRef.current.value = '';
    if (galleryInputRef.current) galleryInputRef.current.value = '';
  };

  const attachFile = (file: File) => {
    setAttachmentError(null);
    const check = validatePlantImageFile(file);
    if (!check.ok) {
      setAttachmentError(check.error ?? 'File gambar tidak valid.');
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
      setAttachmentError('Gambar tidak dapat dibaca. Silakan pilih file lain.');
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
    setAttachmentError(null);
    if (getPlatformInfo().isNative) {
      try {
        const captured = await capturePlantPhoto('camera');
        const blob = dataUrlToBlob(captured.dataUrl);
        const check = validatePlantImageFile({
          type: blob.type,
          size: blob.size,
          name: `plant-camera.${captured.format || 'jpg'}`,
        });
        if (!check.ok) {
          setAttachmentError(check.error ?? 'Foto kamera tidak dapat digunakan.');
          return;
        }
        setSelectedImage({
          blob,
          fileName: `plant-camera.${captured.format || 'jpg'}`,
          previewUrl: captured.dataUrl,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message.toLowerCase() : '';
        if (msg.includes('cancel')) return;
        setAttachmentError(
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
    setAttachmentError(null);
    if (getPlatformInfo().isNative) {
      try {
        const captured = await capturePlantPhoto('gallery');
        const blob = dataUrlToBlob(captured.dataUrl);
        const check = validatePlantImageFile({
          type: blob.type,
          size: blob.size,
          name: `plant-gallery.${captured.format || 'jpg'}`,
        });
        if (!check.ok) {
          setAttachmentError(check.error ?? 'Gambar dari galeri tidak dapat digunakan.');
          return;
        }
        setSelectedImage({
          blob,
          fileName: `plant-gallery.${captured.format || 'jpg'}`,
          previewUrl: captured.dataUrl,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message.toLowerCase() : '';
        if (msg.includes('cancel')) return;
        setAttachmentError(
          toFriendlyAiError(err, 'Galeri perangkat belum dapat diakses saat ini.'),
        );
      }
      return;
    }
    galleryInputRef.current?.click();
  };

  const handleSend = async () => {
    const text = inputValue.trim();
    if (isBusy) return;

    // Alur kirim foto + analisis melalui endpoint /ai/detect (blockId opsional) lalu diteruskan ke percakapan AI utama
    if (selectedImage) {
      setUploadingImage(true);
      setAttachmentError(null);
      try {
        const selectedBlock = selectedBlockId
          ? blocks.find((b) => b.id === selectedBlockId)
          : undefined;
        const result = await apiClient.detectPlantImage(accessToken, {
          blockId: selectedBlock?.id,
          image: selectedImage.blob,
          fileName: selectedImage.fileName,
          notes: text || undefined,
        });

        const contextRef: AiChatContextRef = {
          ...(selectedBlock?.orchard?.id || selectedBlock?.orchardId
            ? { orchardId: selectedBlock?.orchard?.id ?? selectedBlock?.orchardId }
            : {}),
          ...(selectedBlock?.orchard?.name ? { orchardName: selectedBlock.orchard.name } : {}),
          ...(selectedBlock?.id ? { blockId: selectedBlock.id } : {}),
          ...(selectedBlock?.name ? { blockName: selectedBlock.name } : {}),
          detectionId: result.detection.id,
          storagePath: result.detection.storagePath,
          photoNotes: text || undefined,
          analysisSummary: {
            suspectedIssue: result.detection.suspectedIssue || 'Indikasi visual awal',
            visualSymptoms: result.detection.visualSymptoms,
            possibleCauses: result.possibleCauses,
            followUpAdvice: result.detection.followUpAdvice ?? undefined,
            limitations: result.limitations,
          },
        };

        const prompt =
          text ||
          (selectedBlock?.name
            ? `Saya mengunggah foto tanaman dari ${selectedBlock.name}. Tolong periksa kondisi tanaman ini dan jelaskan indikasi awal beserta keterbatasannya.`
            : 'Saya mengunggah foto tanaman. Tolong periksa kondisi tanaman ini dan jelaskan indikasi awal beserta keterbatasannya.');

        setInputValue('');
        clearSelectedImage();
        setUploadingImage(false);

        const chatResult = await sendMessage(prompt, { contextRef });
        if (!chatResult.ok) {
          setInputValue(text);
        }
      } catch (err) {
        setAttachmentError(
          toFriendlyAiError(
            err,
            'Foto belum dapat dianalisis saat ini. Silakan coba kembali beberapa saat lagi.',
          ),
        );
        setUploadingImage(false);
      }
      return;
    }

    if (!text) return;
    setInputValue('');
    const result = await sendMessage(text);
    if (!result.ok) {
      setInputValue(text);
    }
  };

  const canSend = !isBusy && (Boolean(inputValue.trim()) || Boolean(selectedImage));

  const handleOpenFullPage = () => {
    setPanelOpen(false);
    navigate('/ai-assistant');
  };

  const handleRetry = async () => {
    if (isBusy || !canRetryLastMessage) return;
    const result = await retryLastMessage();
    if (result.ok) {
      setInputValue('');
    }
  };

  return (
    <>
      {/* Panel Chat Slide-Over dari Kanan */}
      {panelOpen && (
        <section
          aria-label="Panel Percakapan Agrowana AI"
          className="tp-panel-slide-in fixed inset-x-2 top-14 bottom-4 z-[1050] flex flex-col overflow-hidden rounded-2xl border border-emerald-200 bg-white shadow-2xl lg:inset-x-auto lg:top-auto lg:right-6 lg:bottom-6 lg:h-[560px] lg:max-h-[calc(100vh-48px)] lg:w-[392px]"
        >
          {/* Header Panel */}
          <header className="flex items-center justify-between gap-2 bg-gradient-to-r from-[#245B35] to-[#153D29] px-4 py-3 text-white">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="h-9 w-9 shrink-0 overflow-hidden rounded-full border-2 border-white/80 bg-white">
                <img
                  src={robotMascot}
                  alt="Agrowana AI"
                  className="h-full w-full object-cover"
                />
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-bold leading-tight text-white">Agrowana AI</p>
                <p className="truncate text-[11px] text-emerald-100">
                  {activeConversationId ? 'Melanjutkan percakapan aktif' : 'Asisten Perkebunan Anda'}
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                title="Percakapan baru"
                aria-label="Mulai percakapan baru"
                onClick={startNewConversation}
                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border-0 bg-white/15 text-white transition hover:bg-white/25"
              >
                <AppIcon name="add-outline" className="text-base" />
              </button>
              <button
                type="button"
                title="Buka halaman penuh"
                aria-label="Buka halaman Agrowana AI penuh"
                onClick={handleOpenFullPage}
                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border-0 bg-white/15 text-white transition hover:bg-white/25"
              >
                <AppIcon name="expand-outline" className="text-sm" />
              </button>
              <button
                type="button"
                title="Minimalkan"
                aria-label="Minimalkan panel Agrowana AI"
                onClick={handleMinimizePanel}
                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border-0 bg-white/15 text-white transition hover:bg-white/25"
              >
                <AppIcon name="remove-outline" className="text-base" />
              </button>
              <button
                type="button"
                title="Tutup"
                aria-label="Tutup panel Agrowana AI"
                onClick={handleClosePanel}
                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border-0 bg-white/15 text-white transition hover:bg-white/25"
              >
                <AppIcon name="close-outline" className="text-base" />
              </button>
            </div>
          </header>

          {/* Pesan Error Ramah Pengguna */}
          {(inlineError || attachmentError) && (
            <div className="flex items-start justify-between gap-2 border-b border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                <div className="flex items-start gap-1.5">
                  <AppIcon name="alert-circle-outline" className="mt-0.5 shrink-0 text-sm" />
                  <span>{attachmentError || inlineError}</span>
                </div>
                {!attachmentError && canRetryLastMessage && (
                  <div className="pl-5">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleRetry()}
                      className="cursor-pointer rounded-md border border-amber-400 bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-900 transition hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      Coba Lagi
                    </button>
                  </div>
                )}
              </div>
              <button
                type="button"
                aria-label="Tutup pemberitahuan"
                onClick={() => {
                  setAttachmentError(null);
                  clearInlineError();
                }}
                className="cursor-pointer border-0 bg-transparent p-0 text-amber-800"
              >
                <AppIcon name="close-outline" />
              </button>
            </div>
          )}

          {/* Area Riwayat Pesan */}
          <div className="flex-1 space-y-3 overflow-y-auto bg-slate-50/70 p-3.5">
            {visibleMessages.length === 0 ? (
              <div className="flex flex-col items-center justify-center space-y-3 py-6 text-center">
                <div className="h-20 w-20 overflow-hidden rounded-full border-2 border-emerald-200 bg-white shadow-sm">
                  <img
                    src={robotMascot}
                    alt="Robot Agrowana AI"
                    className="h-full w-full object-cover"
                  />
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-bold text-[#1F2D24]">
                    Halo! Saya Agrowana AI
                  </p>
                  <p className="max-w-[260px] text-xs leading-relaxed text-slate-600">
                    Tanyakan kondisi kebun, prakiraan cuaca, stok bahan, jadwal kerja, atau minta
                    draft rencana perawatan.
                  </p>
                </div>
                <div className="flex flex-wrap justify-center gap-1.5 pt-1">
                  {[
                    'Bagaimana kondisi kebun saya?',
                    'Cek stok bahan saat ini',
                    'Bagaimana prakiraan cuaca?',
                  ].map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      disabled={sending}
                      onClick={() => void sendMessage(prompt)}
                      className="cursor-pointer rounded-full border border-emerald-200 bg-white px-2.5 py-1 text-[11px] font-medium text-[#245B35] transition hover:bg-emerald-50"
                    >
                      {prompt}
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
                      <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-[#245B35] px-3.5 py-2 text-xs leading-relaxed text-white shadow-xs">
                        {meta?.contextRef?.detectionId && (
                          <div className="mb-1 inline-flex items-center gap-1 rounded-full bg-white/15 px-2 py-0.5 text-[10px]">
                            <AppIcon name="image-outline" className="text-[11px]" />
                            <span>
                              Foto {meta.contextRef.blockName ?? 'tanaman'} terlampir
                            </span>
                          </div>
                        )}
                        <p className="whitespace-pre-wrap">{msg.content}</p>
                      </div>
                    </div>
                  );
                }

                const analysis = meta?.activeAnalysis;
                return (
                  <div key={msg.id} className="flex items-start gap-2">
                    <div className="h-6 w-6 shrink-0 overflow-hidden rounded-full border border-emerald-200 bg-white">
                      <img
                        src={robotMascot}
                        alt="AI"
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <div className="max-w-[86%] space-y-1.5 rounded-2xl rounded-bl-sm border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 shadow-xs">
                      {analysis && (
                        <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-2 text-[11px] text-slate-700">
                          <p className="font-bold text-[#1F2D24]">
                            Indikasi Awal: {analysis.suspectedIssue}
                          </p>
                          {analysis.visualSymptoms.length > 0 && (
                            <p className="mt-0.5">
                              Gejala: {analysis.visualSymptoms.join(', ')}
                            </p>
                          )}
                          <p className="mt-0.5 text-[10px] text-slate-500">
                            {analysis.limitations}
                          </p>
                        </div>
                      )}
                      <FormattedAiMessage text={msg.content} />
                      {meta?.referenceImages && meta.referenceImages.length > 0 && (
                        <ReferenceImageGallery images={meta.referenceImages} compact />
                      )}
                      {meta?.mutatedRecords && meta.mutatedRecords.length > 0 && (
                        <div className="space-y-1">
                          {meta.mutatedRecords.map((rec) => (
                            <p
                              key={`${rec.entityType}-${rec.id}`}
                              className="rounded-lg bg-emerald-50 px-2 py-1 text-[10px] text-emerald-900"
                            >
                              <strong>{rec.label}</strong> tersimpan ({rec.id.slice(0, 8)}…)
                            </p>
                          ))}
                        </div>
                      )}
                      {meta?.pendingConfirmation &&
                        activeContext?.pendingConfirmation?.id === meta.pendingConfirmation.id && (
                          <div className="space-y-1.5 rounded-lg border border-amber-300 bg-amber-50 p-2 text-[10px] text-amber-950">
                            <p className="font-semibold">{meta.pendingConfirmation.label}</p>
                            <p>{meta.pendingConfirmation.summary}</p>
                            <div className="flex gap-1.5">
                              <button
                                type="button"
                                disabled={sending}
                                onClick={() =>
                                  void sendMessage('Ya, konfirmasi dan jalankan perubahan stok ini.', {
                                    confirmPendingAction: true,
                                  })
                                }
                                className="rounded bg-[#245B35] px-2 py-1 font-semibold text-white disabled:opacity-50"
                              >
                                Konfirmasi
                              </button>
                              <button
                                type="button"
                                disabled={sending}
                                onClick={() =>
                                  void sendMessage('Batalkan perubahan stok ini.', {
                                    cancelPendingAction: true,
                                  })
                                }
                                className="rounded border border-amber-400 bg-white px-2 py-1 font-semibold text-amber-900 disabled:opacity-50"
                              >
                                Batalkan
                              </button>
                            </div>
                          </div>
                        )}
                      {meta?.createdDrafts && meta.createdDrafts.length > 0 && (
                        <p className="rounded-lg bg-amber-50 px-2 py-1 text-[10px] font-semibold text-amber-900">
                          {meta.createdDrafts.length} draft rencana kerja tersimpan untuk
                          ditinjau.
                        </p>
                      )}
                    </div>
                  </div>
                );
              })
            )}

            {(uploadingImage || sending) && (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-100 bg-white px-3 py-2 text-xs text-slate-600">
                <IonSpinner name="dots" color="primary" />
                <span>
                  {uploadingImage
                    ? 'Mengunggah & menganalisis foto tanaman...'
                    : AI_PROCESSING_PHASES[phaseIndex]}
                </span>
              </div>
            )}

            <div ref={endRef} />
          </div>

          {/* Composer Pesan + Lampiran Foto */}
          <footer className="border-t border-slate-200 bg-white p-3">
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

            {/* Preview Thumbnail Gambar Sebelum Dikirim */}
            {selectedImage && (
              <div className="mb-2.5 flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/50 p-2">
                <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-lg border border-emerald-200 bg-white">
                  <img
                    src={selectedImage.previewUrl}
                    alt="Pratinjau gambar tanaman"
                    className="h-full w-full object-cover"
                  />
                  <button
                    type="button"
                    aria-label="Hapus gambar"
                    disabled={isBusy}
                    onClick={clearSelectedImage}
                    className="absolute top-0.5 right-0.5 flex h-5 w-5 cursor-pointer items-center justify-center rounded-full border-0 bg-slate-900/75 text-white hover:bg-red-600 disabled:opacity-50"
                  >
                    <AppIcon name="close-outline" className="text-xs" />
                  </button>
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="truncate text-[11px] font-semibold text-[#1F2D24]">
                    {selectedImage.fileName}
                  </p>
                  {blocks.length > 0 ? (
                    <select
                      aria-label="Pilih blok kebun (opsional)"
                      value={selectedBlockId}
                      disabled={isBusy}
                      onChange={(e) => setSelectedBlockId(e.target.value)}
                      className="w-full rounded-md border border-emerald-200 bg-white px-1.5 py-0.5 text-[10px] text-slate-700 outline-none focus:border-[#245B35]"
                    >
                      <option value="">Tanpa blok (umum)</option>
                      {blocks.map((block) => (
                        <option key={block.id} value={block.id}>
                          {block.orchard?.name ? `${block.orchard.name} — ` : ''}
                          {block.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <p className="text-[10px] leading-snug text-[#245B35]">
                      Siap dianalisis langsung oleh Agrowana AI
                    </p>
                  )}
                </div>
              </div>
            )}

            <div className="flex items-end gap-1.5">
              <button
                type="button"
                title="Ambil foto dengan kamera"
                aria-label="Ambil foto dengan kamera"
                disabled={isBusy}
                onClick={() => void handleCameraClick()}
                className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-[#245B35] transition hover:border-[#245B35]/40 hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <AppIcon name="camera-outline" className="text-lg" />
              </button>
              <button
                type="button"
                title="Pilih gambar dari galeri"
                aria-label="Pilih gambar dari galeri"
                disabled={isBusy}
                onClick={() => void handleGalleryClick()}
                className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-[#245B35] transition hover:border-[#245B35]/40 hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <AppIcon name="image-outline" className="text-lg" />
              </button>
              <textarea
                rows={1}
                value={inputValue}
                disabled={isBusy}
                onChange={(e) => setInputValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSend();
                  }
                }}
                placeholder={
                  selectedImage
                    ? 'Tambahkan keterangan foto (opsional)...'
                    : 'Tulis pesan untuk Agrowana AI...'
                }
                className="max-h-24 flex-1 resize-none rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-800 outline-none focus:border-[#245B35] focus:bg-white disabled:opacity-60"
              />
              <button
                type="button"
                aria-label="Kirim pesan"
                disabled={!canSend}
                onClick={() => void handleSend()}
                className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl border-0 bg-[#245B35] text-white transition hover:bg-[#15572e] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <AppIcon name="send-outline" className="text-base" />
              </button>
            </div>
          </footer>
        </section>
      )}

      {/* Floating Robot Trigger + Balon Percakapan */}
      {!panelOpen && (
        <div
          className="fixed right-4 bottom-4 z-[1000] hidden flex-col items-end gap-2 lg:right-6 lg:bottom-6 lg:flex"
          onMouseEnter={() => {
            if (!bubbleDismissed) setBubbleVisible(true);
          }}
        >
          {/* Balon Percakapan */}
          {bubbleVisible && (
            <div className="tp-bubble-in relative max-w-[235px] rounded-2xl rounded-br-sm border border-emerald-200 bg-white px-3.5 py-2.5 text-left shadow-lg">
              <button
                type="button"
                aria-label="Tutup sapaan"
                onClick={handleDismissBubble}
                className="absolute top-1.5 right-1.5 flex h-5 w-5 cursor-pointer items-center justify-center rounded-full border-0 bg-slate-100 text-slate-500 hover:bg-slate-200"
              >
                <AppIcon name="close-outline" className="text-xs" />
              </button>
              <span className="inline-block rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold tracking-wide text-[#245B35] uppercase">
                AI Assistant
              </span>
              <p className="mt-1 pr-3 text-xs leading-snug font-medium text-slate-700">
                Halo! Saya Agrowana AI. Ada yang bisa saya bantu hari ini?
              </p>
            </div>
          )}

          {/* Tombol Karakter Robot */}
          <button
            type="button"
            aria-label="Buka Agrowana AI Assistant"
            onClick={handleOpenPanel}
            className="tp-robot-float group relative flex h-14 w-14 cursor-pointer items-center justify-center overflow-hidden rounded-full border-2 border-[#245B35] bg-white p-0 shadow-xl ring-4 ring-emerald-500/15 transition duration-200 hover:scale-105 hover:ring-emerald-500/25 focus:outline-none focus-visible:ring-emerald-600/40 lg:h-16 lg:w-16"
          >
            <img
              src={robotMascot}
              alt="Agrowana AI Robot Assistant"
              className="h-full w-full object-cover"
            />
            <span className="sr-only">Buka Asisten AI Agrowana</span>
          </button>
        </div>
      )}
    </>
  );
};

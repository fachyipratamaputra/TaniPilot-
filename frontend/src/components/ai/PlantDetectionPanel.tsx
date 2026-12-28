import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  IonBadge,
  IonButton,
  IonCard,
  IonCardContent,
  IonCardHeader,
  IonCardTitle,
  IonIcon,
  IonItem,
  IonSelect,
  IonSelectOption,
  IonSpinner,
  IonTextarea,
  IonToast,
} from '@ionic/react';
import {
  alertCircleOutline,
  cameraOutline,
  chatbubbleEllipsesOutline,
  cloudUploadOutline,
  imageOutline,
  leafOutline,
  refreshOutline,
  sparklesOutline,
} from 'ionicons/icons';
import { useAuth } from '../../hooks/useAuth';
import { apiClient } from '../../services/api';
import type { AiChatContextRef, Block, PlantDetection } from '../../types';
import { capturePlantPhoto } from '../../utils/capacitor';
import { CROP_LABELS } from '../../utils/labels';
import { toFriendlyAiError, validatePlantImageFile } from './aiUiHelpers';

function dataUrlToBlob(dataUrl: string): Blob {
  const [header, base64] = dataUrl.split(',');
  const mimeMatch = header.match(/data:(.*?);base64/);
  const mimeType = mimeMatch?.[1] || 'image/jpeg';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

interface PlantDetectionPanelProps {
  onAskInChat?: (contextRef: AiChatContextRef, prompt: string) => void;
}

/**
 * Panel Deteksi Tanaman terpadu di dalam halaman TaniPilot AI.
 * Tetap terhubung langsung ke ImageAnalysisService melalui endpoint /ai/detect & /detections.
 */
export const PlantDetectionPanel: React.FC<PlantDetectionPanelProps> = ({ onAskInChat }) => {
  const { accessToken } = useAuth();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [blocks, setBlocks] = useState<Block[]>([]);
  const [detections, setDetections] = useState<PlantDetection[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const [selectedBlockId, setSelectedBlockId] = useState('');
  const [notes, setNotes] = useState('');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [selectedBlob, setSelectedBlob] = useState<Blob | null>(null);
  const [selectedFileName, setSelectedFileName] = useState('plant-photo.jpg');
  const [toast, setToast] = useState<{ open: boolean; message: string; color: string }>({
    open: false,
    message: '',
    color: 'success',
  });

  const showToast = (message: string, color = 'success') => {
    setToast({ open: true, message, color });
  };

  const loadData = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setLoadError(null);
    try {
      const [blockResult, detectionResult] = await Promise.allSettled([
        apiClient.getBlocks(accessToken),
        apiClient.getDetections(accessToken),
      ]);

      if (blockResult.status === 'fulfilled') {
        setBlocks(blockResult.value);
      } else {
        setBlocks([]);
      }

      if (detectionResult.status === 'fulfilled') {
        setDetections(detectionResult.value);
      } else {
        setLoadError(
          toFriendlyAiError(
            detectionResult.reason,
            'Riwayat deteksi tanaman belum dapat dimuat saat ini.',
          ),
        );
      }
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleCapture = async (mode: 'camera' | 'gallery') => {
    setSubmitError(null);
    try {
      const captured = await capturePlantPhoto(mode);
      const blob = dataUrlToBlob(captured.dataUrl);
      const fileName = `plant-${mode}.${captured.format || 'jpg'}`;
      const check = validatePlantImageFile({
        type: blob.type,
        size: blob.size,
        name: fileName,
      });
      if (!check.ok) {
        const message = check.error ?? 'File gambar tidak valid.';
        setSubmitError(message);
        showToast(message, 'warning');
        return;
      }
      setPreviewUrl(captured.dataUrl);
      setSelectedBlob(blob);
      setSelectedFileName(fileName);
    } catch (err) {
      showToast(
        toFriendlyAiError(err, 'Tidak dapat mengakses kamera atau galeri perangkat.'),
        'warning',
      );
    }
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const check = validatePlantImageFile(file);
    if (!check.ok) {
      const message = check.error ?? 'File gambar tidak valid.';
      setSubmitError(message);
      showToast(message, 'warning');
      event.target.value = '';
      return;
    }
    setSubmitError(null);
    setSelectedBlob(file);
    setSelectedFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPreviewUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async () => {
    if (!accessToken) return;
    setSubmitError(null);
    if (!selectedBlob) {
      setSubmitError('Pilih atau ambil foto daun/buah terlebih dahulu.');
      return;
    }
    const check = validatePlantImageFile({
      type: selectedBlob.type,
      size: selectedBlob.size,
      name: selectedFileName,
    });
    if (!check.ok) {
      const message = check.error ?? 'File gambar tidak valid.';
      setSubmitError(message);
      showToast(message, 'warning');
      return;
    }

    setSubmitting(true);
    try {
      const result = await apiClient.detectPlantImage(accessToken, {
        blockId: selectedBlockId || undefined,
        image: selectedBlob,
        fileName: selectedFileName,
        notes,
      });
      setDetections((prev) => [
        {
          ...result.detection,
          possibleCauses: result.possibleCauses,
          limitations: result.limitations,
          signedImageUrl: result.signedImageUrl,
        },
        ...prev,
      ]);
      setNotes('');
      setPreviewUrl(null);
      setSelectedBlob(null);
      showToast('Foto berhasil dianalisis sebagai indikasi visual awal.');
    } catch (err) {
      setSubmitError(
        toFriendlyAiError(
          err,
          'Analisis foto belum dapat dilakukan saat ini. Silakan coba kembali beberapa saat lagi.',
        ),
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDiscussWithAi = (det: PlantDetection) => {
    if (!onAskInChat) return;
    const contextRef: AiChatContextRef = {
      ...(det.block?.orchard?.id ?? det.block?.orchardId
        ? { orchardId: det.block?.orchard?.id ?? det.block?.orchardId }
        : {}),
      ...(det.block?.orchard?.name ? { orchardName: det.block.orchard.name } : {}),
      ...(det.blockId ? { blockId: det.blockId } : {}),
      ...(det.block?.name ? { blockName: det.block.name } : {}),
      detectionId: det.id,
      storagePath: det.storagePath,
      analysisSummary: {
        suspectedIssue: det.suspectedIssue || 'Indikasi visual awal',
        visualSymptoms: det.visualSymptoms,
        possibleCauses: det.possibleCauses,
        followUpAdvice: det.followUpAdvice ?? undefined,
        limitations: det.limitations ?? 'Indikasi visual awal berbasis foto, bukan diagnosis pasti.',
      },
    };
    const prompt = det.block?.name
      ? `Berdasarkan hasil deteksi foto tanaman di ${det.block.name} (${det.suspectedIssue || 'indikasi visual awal'}), apa langkah pemeriksaan atau perawatan yang sebaiknya saya lakukan?`
      : `Berdasarkan hasil deteksi foto tanaman saya (${det.suspectedIssue || 'indikasi visual awal'}), apa langkah pemeriksaan atau perawatan yang sebaiknya saya lakukan?`;
    onAskInChat(contextRef, prompt);
  };

  return (
    <div className="space-y-5">
      <IonCard className="m-0">
        <IonCardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-[#1b6b3a]">
                <IonIcon icon={cameraOutline} className="text-lg" />
              </div>
              <div>
                <IonCardTitle className="text-base font-bold text-[#102116]">
                  Unggah &amp; Analisis Foto Tanaman
                </IonCardTitle>
                <p className="text-xs text-slate-500">
                  Ambil foto daun atau buah untuk mendapatkan indikasi visual awal dan saran langkah lanjut.
                </p>
              </div>
            </div>
            <IonButton fill="outline" size="small" onClick={() => void loadData()} disabled={loading}>
              <IonIcon slot="start" icon={refreshOutline} />
              Muat Ulang
            </IonButton>
          </div>
        </IonCardHeader>
        <IonCardContent className="space-y-4">
          {submitError && (
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
              <IonIcon icon={alertCircleOutline} className="mt-0.5 shrink-0 text-lg" />
              <p>{submitError}</p>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-3">
              <IonItem className="rounded-xl border border-slate-200">
                <IonSelect
                  label="Blok Kebun (Opsional)"
                  labelPlacement="stacked"
                  value={selectedBlockId}
                  placeholder="Tanpa blok (umum)"
                  onIonChange={(e) => setSelectedBlockId(String(e.detail.value ?? ''))}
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

              <IonItem className="rounded-xl border border-slate-200">
                <IonTextarea
                  label="Catatan Pengamatan (Opsional)"
                  labelPlacement="stacked"
                  rows={3}
                  placeholder="Contoh: Daun bagian pucuk tampak menggulung sejak beberapa hari lalu"
                  value={notes}
                  onIonInput={(e) => setNotes(String(e.detail.value ?? ''))}
                />
              </IonItem>

              <div className="flex flex-wrap gap-2">
                <IonButton size="small" fill="outline" onClick={() => void handleCapture('camera')}>
                  <IonIcon slot="start" icon={cameraOutline} />
                  Kamera
                </IonButton>
                <IonButton size="small" fill="outline" onClick={() => void handleCapture('gallery')}>
                  <IonIcon slot="start" icon={imageOutline} />
                  Galeri
                </IonButton>
                <IonButton size="small" fill="outline" onClick={() => fileInputRef.current?.click()}>
                  <IonIcon slot="start" icon={cloudUploadOutline} />
                  Pilih File
                </IonButton>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={handleFileChange}
                />
              </div>

              <IonButton
                expand="block"
                color="primary"
                disabled={submitting || !selectedBlob}
                onClick={() => void handleSubmit()}
              >
                {submitting ? (
                  <>
                    <IonSpinner name="crescent" className="mr-2" />
                    Menganalisis Foto...
                  </>
                ) : (
                  <>
                    <IonIcon slot="start" icon={sparklesOutline} />
                    Analisis Foto Tanaman
                  </>
                )}
              </IonButton>
            </div>

            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4">
              {previewUrl ? (
                <img
                  src={previewUrl}
                  alt="Pratinjau foto tanaman"
                  className="max-h-64 w-full rounded-lg object-contain"
                />
              ) : (
                <div className="space-y-2 py-8 text-center text-sm text-slate-500">
                  <IonIcon icon={leafOutline} className="text-4xl text-slate-400" />
                  <p>Belum ada foto dipilih (JPEG, PNG, atau WEBP maksimal 4 MB).</p>
                </div>
              )}
            </div>
          </div>

          <p className="text-xs text-slate-500">
            Catatan: Hasil analisis bersifat indikasi visual awal dan tidak menggantikan pemeriksaan langsung di lapangan.
          </p>
        </IonCardContent>
      </IonCard>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-[#102116]">
            Riwayat Deteksi Tanaman ({detections.length})
          </h2>
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-2 py-10 text-sm text-slate-500">
            <IonSpinner name="crescent" />
            <span>Memuat riwayat deteksi...</span>
          </div>
        ) : loadError ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            {loadError}
          </div>
        ) : detections.length === 0 ? (
          <IonCard className="m-0">
            <IonCardContent className="py-10 text-center">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
                <IonIcon icon={leafOutline} className="text-2xl" />
              </div>
              <p className="text-sm font-semibold text-slate-700">Belum ada hasil deteksi tanaman</p>
              <p className="mt-1 text-xs text-slate-500">
                Unggah foto daun atau buah di atas untuk mulai mencatat riwayat pemeriksaan tanaman.
              </p>
            </IonCardContent>
          </IonCard>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {detections.map((det) => (
              <IonCard key={det.id} className="m-0">
                <IonCardHeader className="pb-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <IonCardTitle className="text-sm font-bold text-[#102116]">
                        {det.suspectedIssue || 'Indikasi visual awal'}
                      </IonCardTitle>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {det.block?.name
                          ? `${det.block.orchard?.name ? `${det.block.orchard.name} / ` : ''}${det.block.name}`
                          : 'Foto tanaman umum'}{' '}
                        • {new Date(det.createdAt).toLocaleString('id-ID')}
                      </p>
                    </div>
                    <IonBadge color="warning">Indikasi Awal</IonBadge>
                  </div>
                </IonCardHeader>
                <IonCardContent className="space-y-2.5 text-sm text-slate-700">
                  {det.signedImageUrl && (
                    <img
                      src={det.signedImageUrl}
                      alt="Foto deteksi tanaman"
                      className="max-h-48 w-full rounded-lg border border-slate-200 object-cover"
                    />
                  )}

                  {typeof det.confidenceScore === 'number' && (
                    <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-[#1b6b3a]">
                      Tingkat keyakinan: {Math.round(det.confidenceScore * 100)}%
                    </div>
                  )}

                  {det.visualSymptoms.length > 0 && (
                    <div>
                      <p className="text-xs font-semibold text-slate-500">Gejala Visual:</p>
                      <ul className="ml-4 list-disc text-xs">
                        {det.visualSymptoms.map((s, idx) => (
                          <li key={idx}>{s}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {det.possibleCauses.length > 0 && (
                    <div>
                      <p className="text-xs font-semibold text-slate-500">Kemungkinan Penyebab:</p>
                      <ul className="ml-4 list-disc text-xs">
                        {det.possibleCauses.map((c, idx) => (
                          <li key={idx}>{c}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {det.followUpAdvice && (
                    <div>
                      <p className="text-xs font-semibold text-slate-500">Saran Penanganan Awal:</p>
                      <p className="text-xs leading-relaxed">{det.followUpAdvice}</p>
                    </div>
                  )}

                  {det.limitations && (
                    <p className="rounded-lg bg-slate-50 p-2 text-[11px] text-slate-500">
                      Keterbatasan: {det.limitations}
                    </p>
                  )}

                  {onAskInChat && (
                    <IonButton
                      size="small"
                      fill="outline"
                      expand="block"
                      onClick={() => handleDiscussWithAi(det)}
                    >
                      <IonIcon slot="start" icon={chatbubbleEllipsesOutline} />
                      Tanyakan ke Chat AI
                    </IonButton>
                  )}
                </IonCardContent>
              </IonCard>
            ))}
          </div>
        )}
      </section>

      <IonToast
        isOpen={toast.open}
        message={toast.message}
        color={toast.color}
        duration={4000}
        onDidDismiss={() => setToast((prev) => ({ ...prev, open: false }))}
      />
    </div>
  );
};

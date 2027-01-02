import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppIcon } from '../components/common/AppIcon';
import { IonBadge, IonButton, IonCard, IonCardContent, IonCardHeader, IonCardTitle, IonItem, IonSelect, IonSelectOption, IonSpinner, IonTextarea, IonToast } from '@ionic/react';

import { dataUrlToBlob, toFriendlyAiError, validatePlantImageFile } from '../components/ai/aiUiHelpers';
import { PlantDetectionMeta } from '../components/ai/PlantDetectionMeta';
import {
  getDetectionBadgeInfo,
  mergeDetectionUploadResponse,
} from '../components/ai/plantDetectionMetaHelpers';
import { useAuth } from '../hooks/useAuth';
import { MainLayout } from '../layouts/MainLayout';
import { apiClient } from '../services/api';
import type { BackendHealthResponse, Block, PlantDetection } from '../types';
import { capturePlantPhoto } from '../utils/capacitor';
import { CROP_LABELS } from '../utils/labels';

export const DetectionsPage: React.FC = () => {
  const { accessToken } = useAuth();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [blocks, setBlocks] = useState<Block[]>([]);
  const [detections, setDetections] = useState<PlantDetection[]>([]);
  const [health, setHealth] = useState<BackendHealthResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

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
      const [blockList, detectionList, healthData] = await Promise.all([
        apiClient.getBlocks(accessToken),
        apiClient.getDetections(accessToken),
        apiClient.getHealth().catch(() => null),
      ]);
      setBlocks(blockList);
      setDetections(detectionList);
      setHealth(healthData);
      if (!selectedBlockId && blockList.length > 0) {
        setSelectedBlockId(blockList[0].id);
      }
    } catch (err) {
      setLoadError(toFriendlyAiError(err, 'Gagal memuat data deteksi tanaman.'));
    } finally {
      setLoading(false);
    }
  }, [accessToken, selectedBlockId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleCapture = async (mode: 'camera' | 'gallery') => {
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
        showToast(check.error ?? 'File gambar tidak valid.', 'warning');
        return;
      }
      setPreviewUrl(captured.dataUrl);
      setSelectedBlob(blob);
      setSelectedFileName(fileName);
    } catch (err) {
      showToast(
        toFriendlyAiError(err, 'Tidak dapat mengakses kamera/galeri perangkat.'),
        'warning',
      );
    }
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const check = validatePlantImageFile(file);
    if (!check.ok) {
      showToast(check.error ?? 'File gambar tidak valid.', 'warning');
      event.target.value = '';
      return;
    }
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
    if (!selectedBlob) {
      showToast('Pilih atau ambil foto daun/buah terlebih dahulu.', 'warning');
      return;
    }
    const check = validatePlantImageFile({
      type: selectedBlob.type,
      size: selectedBlob.size,
      name: selectedFileName,
    });
    if (!check.ok) {
      showToast(check.error ?? 'File gambar tidak valid.', 'warning');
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
      setDetections((prev) => [mergeDetectionUploadResponse(result), ...prev]);
      setNotes('');
      setPreviewUrl(null);
      setSelectedBlob(null);
      if (result.analysis?.needsRetake) {
        showToast('Foto belum cukup jelas. Mohon unggah foto ulang sesuai panduan.', 'warning');
      } else {
        showToast('Foto berhasil dianalisis sebagai indikasi visual awal.');
      }
    } catch (err) {
      showToast(
        toFriendlyAiError(
          err,
          'Analisis foto belum dapat dilakukan saat ini. Silakan coba kembali beberapa saat lagi.',
        ),
        'danger',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const geminiReady = Boolean(health?.integrations.gemini.configured);
  const storageReady = Boolean(
    health?.integrations.supabase.storageConfigured ?? health?.integrations.supabase.hasServiceRole,
  );

  return (
    <MainLayout title="Deteksi Tanaman">
      <div className="mx-auto max-w-5xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-[#1F2D24]">Deteksi Foto Tanaman (AI Multimodal)</h1>
            <p className="text-sm text-slate-600">
              Unggah foto daun/buah untuk penyimpanan privat Supabase Storage dan indikasi visual
              awal berbasis Gemini.
            </p>
          </div>
          <IonButton fill="outline" size="small" onClick={() => void loadData()} disabled={loading}>
            <AppIcon slot="start" name="refresh-outline" />
            Muat Ulang
          </IonButton>
        </div>

        {health && (!geminiReady || !storageReady) && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
            <div className="flex items-start gap-2.5">
              <AppIcon name="alert-circle-outline" className="mt-0.5 text-lg shrink-0" />
              <div className="space-y-1">
                <p className="font-semibold">Konfigurasi Eksternal Belum Lengkap</p>
                {!geminiReady && (
                  <p>
                    • <strong>GEMINI_API_KEY</strong> belum dikonfigurasi di <code>backend/.env</code>.
                  </p>
                )}
                {!storageReady && (
                  <p>
                    • <strong>SUPABASE_SECRET_KEY</strong> (atau <code>SUPABASE_SERVICE_ROLE_KEY</code>)
                    belum dikonfigurasi di <code>backend/.env</code> untuk bucket privat{' '}
                    <code>{health.integrations.supabase.storageBucket}</code>.
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

        <IonCard>
          <IonCardHeader>
            <div className="flex items-center gap-2">
              <AppIcon name="camera-outline" className="text-xl text-[#245B35]" />
              <IonCardTitle className="text-base font-bold text-[#1F2D24]">
                Unggah Foto Daun atau Buah
              </IonCardTitle>
            </div>
          </IonCardHeader>
          <IonCardContent className="space-y-4">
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
                    placeholder="Contoh: Daun pucuk menggulung sejak 3 hari lalu"
                    value={notes}
                    onIonInput={(e) => setNotes(String(e.detail.value ?? ''))}
                  />
                </IonItem>

                <div className="flex flex-wrap gap-2">
                  <IonButton size="small" fill="outline" onClick={() => void handleCapture('camera')}>
                    <AppIcon slot="start" name="camera-outline" />
                    Ambil Kamera
                  </IonButton>
                  <IonButton size="small" fill="outline" onClick={() => void handleCapture('gallery')}>
                    <AppIcon slot="start" name="image-outline" />
                    Galeri
                  </IonButton>
                  <IonButton
                    size="small"
                    fill="outline"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <AppIcon slot="start" name="cloud-upload-outline" />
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
                      <AppIcon slot="start" name="sparkles-outline" />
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
                    <AppIcon name="leaf-outline" className="text-4xl text-slate-400" />
                    <p>Belum ada foto dipilih (JPEG, PNG, atau WEBP maksimal 4 MB).</p>
                  </div>
                )}
              </div>
            </div>

            <p className="text-xs text-slate-500">
              Catatan penting: Hasil analisis merupakan indikasi visual awal berbasis AI, bukan
              diagnosis pasti atau resep dosis bahan kimia.
            </p>
          </IonCardContent>
        </IonCard>

        <section className="space-y-3">
          <h2 className="text-base font-bold text-[#1F2D24]">Riwayat Deteksi Foto</h2>
          {loading ? (
            <div className="flex items-center justify-center py-10">
              <IonSpinner name="crescent" />
            </div>
          ) : loadError ? (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
              {loadError}
            </div>
          ) : detections.length === 0 ? (
            <IonCard>
              <IonCardContent className="py-8 text-center text-sm text-slate-500">
                Belum ada riwayat deteksi foto tanaman pada akun Anda.
              </IonCardContent>
            </IonCard>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {detections.map((det) => (
                <IonCard key={det.id} className="m-0">
                  <IonCardHeader>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <IonCardTitle className="text-sm font-bold text-[#1F2D24]">
                          {det.suspectedIssue || 'Indikasi visual awal'}
                        </IonCardTitle>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {det.block?.name
                            ? `${det.block.orchard?.name ? `${det.block.orchard.name} / ` : ''}${det.block.name}`
                            : 'Foto tanaman umum'}{' '}
                          • {new Date(det.createdAt).toLocaleString('id-ID')}
                        </p>
                      </div>
                      {(() => {
                        const badge = getDetectionBadgeInfo(det);
                        return <IonBadge color={badge.color}>{badge.label}</IonBadge>;
                      })()}
                    </div>
                  </IonCardHeader>
                  <IonCardContent className="space-y-2.5 text-sm text-slate-700">
                    {det.signedImageUrl && (
                      <img
                        src={det.signedImageUrl}
                        alt="Foto deteksi tanaman"
                        loading="lazy"
                        decoding="async"
                        className="max-h-48 w-full rounded-lg border border-slate-200 object-cover"
                      />
                    )}
                    <PlantDetectionMeta detection={det} />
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
                        <p className="text-xs font-semibold text-slate-500">
                          Saran Pemeriksaan Lanjutan:
                        </p>
                        <p className="text-xs">{det.followUpAdvice}</p>
                      </div>
                    )}
                    {det.limitations && (
                      <p className="rounded-lg bg-slate-50 p-2 text-[11px] text-slate-500">
                        Keterbatasan: {det.limitations}
                      </p>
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
    </MainLayout>
  );
};

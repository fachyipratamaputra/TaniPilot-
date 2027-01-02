import React, { useCallback, useEffect, useState } from 'react';
import { AppIcon } from '../components/common/AppIcon';
import { IonAlert, IonBadge, IonButton, IonInput, IonItem, IonList, IonSelect, IonSelectOption, IonSpinner, IonTextarea, IonToast } from '@ionic/react';

import { useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { MainLayout } from '../layouts/MainLayout';
import { apiClient } from '../services/api';
import type { Block, BlockActiveStatus, BlockGrowthStage, CropType } from '../types';
import { CROP_LABELS, GROWTH_STAGE_LABELS } from '../utils/labels';

export const BlockDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const { accessToken } = useAuth();
  const navigate = useNavigate();

  const [block, setBlock] = useState<Block | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [toast, setToast] = useState<{ open: boolean; message: string; color: string }>({
    open: false,
    message: '',
    color: 'success',
  });

  const [name, setName] = useState('');
  const [areaHa, setAreaHa] = useState('');
  const [cropType, setCropType] = useState<CropType>('CITRUS');
  const [plantCount, setPlantCount] = useState('');
  const [plantAgeMonths, setPlantAgeMonths] = useState('');
  const [plantedAt, setPlantedAt] = useState('');
  const [variety, setVariety] = useState('');
  const [growthStage, setGrowthStage] = useState<BlockGrowthStage>('UNKNOWN');
  const [activeStatus, setActiveStatus] = useState<BlockActiveStatus>('ACTIVE');
  const [soilCondition, setSoilCondition] = useState('');
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [conditionNotes, setConditionNotes] = useState('');

  const showToast = (message: string, color = 'success') => {
    setToast({ open: true, message, color });
  };

  const loadBlock = useCallback(async () => {
    if (!accessToken || !id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);
    try {
      const data = await apiClient.getBlock(accessToken, id);
      setBlock(data);
      setName(data.name);
      setAreaHa(String(data.areaHa));
      setCropType(data.cropType);
      setPlantCount(data.plantCount !== null ? String(data.plantCount) : '');
      setPlantAgeMonths(data.plantAgeMonths !== null ? String(data.plantAgeMonths) : '');
      setPlantedAt(data.plantedAt ? data.plantedAt.slice(0, 10) : '');
      setVariety(data.variety ?? '');
      setGrowthStage(data.growthStage ?? 'UNKNOWN');
      setActiveStatus(data.activeStatus ?? 'ACTIVE');
      setSoilCondition(data.soilCondition ?? '');
      setLatitude(data.latitude !== null ? String(data.latitude) : '');
      setLongitude(data.longitude !== null ? String(data.longitude) : '');
      setConditionNotes(data.conditionNotes ?? '');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal memuat detail blok.';
      setLoadError(msg);
      showToast(msg, 'danger');
    } finally {
      setLoading(false);
    }
  }, [accessToken, id]);

  useEffect(() => {
    void loadBlock();
  }, [loadBlock]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken || !id) return;

    const parsedArea = Number(areaHa);
    if (!name.trim() || !areaHa.trim() || !Number.isFinite(parsedArea) || parsedArea <= 0) {
      showToast('Nama blok dan luas lahan (> 0 ha) wajib diisi.', 'warning');
      return;
    }

    const parsedCount = plantCount.trim() ? Number(plantCount) : undefined;
    if (parsedCount !== undefined && (!Number.isInteger(parsedCount) || parsedCount < 0)) {
      showToast('Populasi tanaman harus berupa bilangan bulat non-negatif.', 'warning');
      return;
    }

    const parsedAge = plantAgeMonths.trim() ? Number(plantAgeMonths) : undefined;
    if (parsedAge !== undefined && (!Number.isInteger(parsedAge) || parsedAge < 0)) {
      showToast('Usia tanaman (bulan) harus berupa bilangan bulat non-negatif.', 'warning');
      return;
    }

    const parsedLat = latitude.trim() ? Number(latitude) : undefined;
    if (parsedLat !== undefined && (!Number.isFinite(parsedLat) || parsedLat < -90 || parsedLat > 90)) {
      showToast('Latitude harus berada di antara -90 dan 90.', 'warning');
      return;
    }

    const parsedLng = longitude.trim() ? Number(longitude) : undefined;
    if (parsedLng !== undefined && (!Number.isFinite(parsedLng) || parsedLng < -180 || parsedLng > 180)) {
      showToast('Longitude harus berada di antara -180 dan 180.', 'warning');
      return;
    }

    setSaving(true);
    try {
      const updated = await apiClient.updateBlock(accessToken, id, {
        name: name.trim(),
        areaHa: parsedArea,
        cropType,
        plantCount: parsedCount,
        plantAgeMonths: parsedAge,
        plantedAt: plantedAt || undefined,
        variety: variety.trim() || undefined,
        growthStage,
        activeStatus,
        soilCondition: soilCondition.trim() || undefined,
        latitude: parsedLat,
        longitude: parsedLng,
        conditionNotes: conditionNotes.trim(),
      });
      setBlock(updated);
      showToast('Detail blok berhasil disimpan.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan detail blok.', 'danger');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!accessToken || !id) return;
    try {
      await apiClient.deleteBlock(accessToken, id);
      navigate(block?.orchardId ? `/orchards/${block.orchardId}` : '/orchards', { replace: true });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus blok.', 'danger');
    }
  };

  return (
    <MainLayout title={block ? `Blok: ${block.name}` : 'Detail Blok'}>
      <div className="mx-auto max-w-4xl space-y-5">
        <div>
          <IonButton
            fill="outline"
            size="small"
            onClick={() =>
              navigate(block?.orchardId ? `/orchards/${block.orchardId}` : '/orchards')
            }
          >
            <AppIcon slot="start" name="arrow-back-outline" />
            Kembali ke Kebun
          </IonButton>
        </div>

        {loading ? (
          <div className="flex flex-col items-center justify-center gap-2 py-14 text-sm text-[#7C887D]">
            <IonSpinner name="crescent" color="primary" />
            <span>Memuat detail blok...</span>
          </div>
        ) : loadError ? (
          <div className="rounded-[20px] border border-red-200 bg-red-50 p-6 text-center">
            <AppIcon name="alert-circle-outline" className="mx-auto text-4xl text-red-600" />
            <p className="mt-2 text-sm font-bold text-red-900">{loadError}</p>
            <IonButton size="small" color="danger" fill="outline" className="mt-3" onClick={() => void loadBlock()}>
              <AppIcon slot="start" name="refresh-outline" />
              Coba Lagi
            </IonButton>
          </div>
        ) : !block ? (
          <div className="tp-surface-card p-8 text-center text-sm text-[#7C887D]">
            Data blok tidak ditemukan.
          </div>
        ) : (
          <>
            {/* Actual Data Summary Header */}
            <section className="tp-hero-card p-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-[11px] font-semibold text-[#DCEAD5]">
                    {block.orchard?.name ?? 'Kebun'}
                    {block.orchard?.location ? ` • ${block.orchard.location}` : ''}
                  </p>
                  <h1 className="mt-0.5 text-2xl font-extrabold text-white">{block.name}</h1>
                  <p className="mt-1 text-xs text-[#E7F2E2]">
                    {block.commodity?.scientificName ?? 'Nama ilmiah belum dipetakan'}
                    {block.variety ? ` • Varietas ${block.variety}` : ''}
                  </p>
                </div>
                <IonBadge color="tertiary">{CROP_LABELS[block.cropType]}</IonBadge>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="rounded-2xl bg-white/12 p-3">
                  <p className="text-[10px] text-[#DCEAD5]">Luas Lahan</p>
                  <p className="mt-0.5 text-base font-extrabold text-white">{block.areaHa} ha</p>
                </div>
                <div className="rounded-2xl bg-white/12 p-3">
                  <p className="text-[10px] text-[#DCEAD5]">Populasi</p>
                  <p className="mt-0.5 text-base font-extrabold text-white">
                    {block.plantCount !== null ? `${block.plantCount} btg` : '-'}
                  </p>
                </div>
                <div className="rounded-2xl bg-white/12 p-3">
                  <p className="text-[10px] text-[#DCEAD5]">Usia Tanaman</p>
                  <p className="mt-0.5 text-base font-extrabold text-white">
                    {block.plantAgeMonths !== null ? `${block.plantAgeMonths} bln` : '-'}
                  </p>
                </div>
                <div className="rounded-2xl bg-white/12 p-3">
                  <p className="text-[10px] text-[#DCEAD5]">Fase</p>
                  <p className="mt-0.5 text-xs leading-snug font-extrabold text-white sm:text-sm">
                    {GROWTH_STAGE_LABELS[block.growthStage ?? 'UNKNOWN']}
                  </p>
                </div>
              </div>
            </section>

            {/* Editable Form */}
            <section className="tp-surface-card p-5">
              <h2 className="mb-3.5 text-base font-extrabold text-[#1F2D24]">
                Perbarui Informasi Blok
              </h2>
              <form onSubmit={handleSave} className="space-y-4">
                <IonList lines="full" className="overflow-hidden rounded-2xl border border-[#E5EBE2]">
                  <IonItem>
                    <IonInput
                      label="Nama Blok *"
                      labelPlacement="stacked"
                      value={name}
                      onIonInput={(e) => setName(String(e.detail.value ?? ''))}
                      required
                    />
                  </IonItem>
                  <IonItem>
                    <IonInput
                      label="Luas Lahan (ha) *"
                      labelPlacement="stacked"
                      type="number"
                      step="0.01"
                      value={areaHa}
                      onIonInput={(e) => setAreaHa(String(e.detail.value ?? ''))}
                      required
                    />
                  </IonItem>
                  <IonItem>
                    <IonSelect
                      label="Jenis Tanaman"
                      labelPlacement="stacked"
                      value={cropType}
                      onIonChange={(e) => setCropType(e.detail.value as CropType)}
                    >
                      <IonSelectOption value="CITRUS">Jeruk</IonSelectOption>
                      <IonSelectOption value="MANGO">Mangga</IonSelectOption>
                      <IonSelectOption value="BANANA">Pisang</IonSelectOption>
                      <IonSelectOption value="GUAVA">Jambu</IonSelectOption>
                      <IonSelectOption value="OTHER">Lainnya</IonSelectOption>
                    </IonSelect>
                  </IonItem>
                  <IonItem>
                    <IonInput
                      label="Varietas (opsional)"
                      labelPlacement="stacked"
                      value={variety}
                      onIonInput={(e) => setVariety(String(e.detail.value ?? ''))}
                    />
                  </IonItem>
                  <IonItem>
                    <IonSelect
                      label="Fase Pertumbuhan"
                      labelPlacement="stacked"
                      value={growthStage}
                      onIonChange={(e) => setGrowthStage(e.detail.value as BlockGrowthStage)}
                    >
                      {Object.entries(GROWTH_STAGE_LABELS).map(([stage, label]) => (
                        <IonSelectOption key={stage} value={stage}>
                          {label}
                        </IonSelectOption>
                      ))}
                    </IonSelect>
                  </IonItem>
                  <IonItem>
                    <IonSelect
                      label="Status Blok"
                      labelPlacement="stacked"
                      value={activeStatus}
                      onIonChange={(e) => setActiveStatus(e.detail.value as BlockActiveStatus)}
                    >
                      <IonSelectOption value="ACTIVE">Aktif</IonSelectOption>
                      <IonSelectOption value="INACTIVE">Tidak aktif</IonSelectOption>
                    </IonSelect>
                  </IonItem>
                  <IonItem>
                    <IonInput
                      label="Jumlah Tanaman (pohon)"
                      labelPlacement="stacked"
                      type="number"
                      value={plantCount}
                      onIonInput={(e) => setPlantCount(String(e.detail.value ?? ''))}
                    />
                  </IonItem>
                  <IonItem>
                    <IonInput
                      label="Usia Tanaman (bulan)"
                      labelPlacement="stacked"
                      type="number"
                      value={plantAgeMonths}
                      onIonInput={(e) => setPlantAgeMonths(String(e.detail.value ?? ''))}
                    />
                  </IonItem>
                  <IonItem>
                    <IonInput
                      label="Tanggal Tanam"
                      labelPlacement="stacked"
                      type="date"
                      value={plantedAt}
                      onIonInput={(e) => setPlantedAt(String(e.detail.value ?? ''))}
                    />
                  </IonItem>
                  <IonItem>
                    <IonInput
                      label="Latitude"
                      labelPlacement="stacked"
                      type="number"
                      step="0.000001"
                      value={latitude}
                      onIonInput={(e) => setLatitude(String(e.detail.value ?? ''))}
                    />
                  </IonItem>
                  <IonItem>
                    <IonInput
                      label="Longitude"
                      labelPlacement="stacked"
                      type="number"
                      step="0.000001"
                      value={longitude}
                      onIonInput={(e) => setLongitude(String(e.detail.value ?? ''))}
                    />
                  </IonItem>
                  <IonItem>
                    <IonInput
                      label="Kondisi Tanah / Drainase (opsional)"
                      labelPlacement="stacked"
                      value={soilCondition}
                      onIonInput={(e) => setSoilCondition(String(e.detail.value ?? ''))}
                    />
                  </IonItem>
                  <IonItem lines="none">
                    <IonTextarea
                      label="Catatan Kondisi"
                      labelPlacement="stacked"
                      rows={3}
                      value={conditionNotes}
                      onIonInput={(e) => setConditionNotes(String(e.detail.value ?? ''))}
                    />
                  </IonItem>
                </IonList>

                <div className="flex flex-wrap gap-2.5">
                  <IonButton type="submit" color="primary" disabled={saving}>
                    {saving ? (
                      <IonSpinner name="crescent" className="mr-2" />
                    ) : (
                      <AppIcon slot="start" name="save-outline" />
                    )}
                    Simpan Perubahan Blok
                  </IonButton>
                  <IonButton
                    type="button"
                    color="danger"
                    fill="outline"
                    disabled={saving}
                    onClick={() => setDeleteConfirmOpen(true)}
                  >
                    <AppIcon slot="start" name="trash-outline" />
                    Hapus Blok
                  </IonButton>
                </div>
              </form>
            </section>
          </>
        )}
      </div>

      <IonAlert
        isOpen={deleteConfirmOpen}
        onDidDismiss={() => setDeleteConfirmOpen(false)}
        header="Hapus Blok?"
        message={`Blok "${block?.name ?? ''}" akan dihapus permanen.`}
        buttons={[
          { text: 'Batal', role: 'cancel' },
          { text: 'Hapus', role: 'destructive', handler: handleDelete },
        ]}
      />

      <IonToast
        isOpen={toast.open}
        message={toast.message}
        color={toast.color}
        duration={3000}
        onDidDismiss={() => setToast((prev) => ({ ...prev, open: false }))}
      />
    </MainLayout>
  );
};

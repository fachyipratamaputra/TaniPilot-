import React, { useCallback, useEffect, useState } from 'react';
import { AppIcon } from '../components/common/AppIcon';
import { IonAlert, IonBadge, IonButton, IonButtons, IonContent, IonHeader, IonInput, IonItem, IonList, IonModal, IonSelect, IonSelectOption, IonSpinner, IonTextarea, IonTitle, IonToast, IonToolbar } from '@ionic/react';

import { useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { MainLayout } from '../layouts/MainLayout';
import { apiClient } from '../services/api';
import type { Block, BlockActiveStatus, BlockGrowthStage, CropType, Orchard } from '../types';
import { CROP_LABELS, GROWTH_STAGE_LABELS } from '../utils/labels';

export const OrchardDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const { accessToken } = useAuth();
  const navigate = useNavigate();

  const [orchard, setOrchard] = useState<Orchard | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingBlock, setEditingBlock] = useState<Block | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Block | null>(null);
  const [toast, setToast] = useState<{ open: boolean; message: string; color: string }>({
    open: false,
    message: '',
    color: 'success',
  });

  const [blockName, setBlockName] = useState('');
  const [areaHa, setAreaHa] = useState('');
  const [cropType, setCropType] = useState<CropType>('CITRUS');
  const [plantCount, setPlantCount] = useState('');
  const [plantAgeMonths, setPlantAgeMonths] = useState('');
  const [plantedAt, setPlantedAt] = useState('');
  const [variety, setVariety] = useState('');
  const [growthStage, setGrowthStage] = useState<BlockGrowthStage>('UNKNOWN');
  const [activeStatus, setActiveStatus] = useState<BlockActiveStatus>('ACTIVE');
  const [soilCondition, setSoilCondition] = useState('');
  const [conditionNotes, setConditionNotes] = useState('');

  const showToast = (message: string, color = 'success') => {
    setToast({ open: true, message, color });
  };

  const loadOrchard = useCallback(async () => {
    if (!accessToken || !id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);
    try {
      const data = await apiClient.getOrchard(accessToken, id);
      setOrchard(data);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal memuat detail kebun.';
      setLoadError(msg);
      showToast(msg, 'danger');
    } finally {
      setLoading(false);
    }
  }, [accessToken, id]);

  useEffect(() => {
    void loadOrchard();
  }, [loadOrchard]);

  const openCreateModal = () => {
    setEditingBlock(null);
    setBlockName('');
    setAreaHa('');
    setCropType(orchard?.primaryCrop ?? 'CITRUS');
    setPlantCount('');
    setPlantAgeMonths('');
    setPlantedAt('');
    setVariety('');
    setGrowthStage('UNKNOWN');
    setActiveStatus('ACTIVE');
    setSoilCondition('');
    setConditionNotes('');
    setModalOpen(true);
  };

  const openEditModal = (block: Block) => {
    setEditingBlock(block);
    setBlockName(block.name);
    setAreaHa(String(block.areaHa));
    setCropType(block.cropType);
    setPlantCount(block.plantCount !== null ? String(block.plantCount) : '');
    setPlantAgeMonths(block.plantAgeMonths !== null ? String(block.plantAgeMonths) : '');
    setPlantedAt(block.plantedAt ? block.plantedAt.slice(0, 10) : '');
    setVariety(block.variety ?? '');
    setGrowthStage(block.growthStage ?? 'UNKNOWN');
    setActiveStatus(block.activeStatus ?? 'ACTIVE');
    setSoilCondition(block.soilCondition ?? '');
    setConditionNotes(block.conditionNotes ?? '');
    setModalOpen(true);
  };

  const handleSaveBlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken || !id) return;
    const parsedArea = Number(areaHa);
    if (!blockName.trim() || !areaHa.trim() || !Number.isFinite(parsedArea) || parsedArea <= 0) {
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

    setSaving(true);
    try {
      if (editingBlock) {
        await apiClient.updateBlock(accessToken, editingBlock.id, {
          name: blockName.trim(),
          areaHa: parsedArea,
          cropType,
          plantCount: parsedCount,
          plantAgeMonths: parsedAge,
          plantedAt: plantedAt || undefined,
          variety: variety.trim() || undefined,
          growthStage,
          activeStatus,
          soilCondition: soilCondition.trim() || undefined,
          conditionNotes: conditionNotes.trim(),
        });
        showToast('Data blok berhasil diperbarui.');
      } else {
        await apiClient.createBlock(accessToken, {
          orchardId: id,
          name: blockName.trim(),
          areaHa: parsedArea,
          cropType,
          plantCount: parsedCount,
          plantAgeMonths: parsedAge,
          plantedAt: plantedAt || undefined,
          variety: variety.trim() || undefined,
          growthStage,
          activeStatus,
          soilCondition: soilCondition.trim() || undefined,
          conditionNotes: conditionNotes.trim() || undefined,
        });
        showToast('Blok baru berhasil ditambahkan.');
      }
      setModalOpen(false);
      await loadOrchard();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan blok.', 'danger');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteBlock = async () => {
    if (!accessToken || !deleteTarget) return;
    try {
      await apiClient.deleteBlock(accessToken, deleteTarget.id);
      showToast(`Blok "${deleteTarget.name}" berhasil dihapus.`);
      setDeleteTarget(null);
      await loadOrchard();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus blok.', 'danger');
    }
  };

  return (
    <MainLayout title={orchard ? orchard.name : 'Detail Kebun'}>
      <div className="mx-auto max-w-6xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <IonButton fill="outline" size="small" onClick={() => navigate('/orchards')}>
            <AppIcon slot="start" name="arrow-back-outline" />
            Kembali ke Daftar Kebun
          </IonButton>
          {orchard && (
            <IonButton color="primary" size="small" onClick={openCreateModal}>
              <AppIcon slot="start" name="add-outline" />
              Tambah Blok
            </IonButton>
          )}
        </div>

        {loading ? (
          <div className="flex flex-col items-center justify-center gap-2 py-14 text-sm text-[#7C887D]">
            <IonSpinner name="crescent" color="primary" />
            <span>Memuat detail kebun...</span>
          </div>
        ) : loadError ? (
          <div className="rounded-[20px] border border-red-200 bg-red-50 p-6 text-center">
            <AppIcon name="alert-circle-outline" className="mx-auto text-4xl text-red-600" />
            <p className="mt-2 text-sm font-bold text-red-900">{loadError}</p>
            <IonButton size="small" color="danger" fill="outline" className="mt-3" onClick={() => void loadOrchard()}>
              <AppIcon slot="start" name="refresh-outline" />
              Coba Lagi
            </IonButton>
          </div>
        ) : !orchard ? (
          <div className="tp-surface-card p-8 text-center text-sm text-[#7C887D]">
            Data kebun tidak ditemukan atau Anda tidak memiliki akses.
          </div>
        ) : (
          <>
            {/* Hero Detail Kebun */}
            <section className="overflow-hidden rounded-[24px] border border-[#E5EBE2] bg-white shadow-[0_8px_28px_rgba(21,61,41,0.08)]">
              <div className="relative h-48 w-full overflow-hidden bg-[#153D29] sm:h-56">
                <picture>
                  <source srcSet="/assets/plantation-hero.webp" type="image/webp" />
                  <img
                    src="/assets/plantation-hero.jpg"
                    alt={orchard.name}
                    decoding="async"
                    className="h-full w-full object-cover"
                  />
                </picture>
                <div className="absolute inset-0 bg-gradient-to-t from-[#153D29]/92 via-[#153D29]/35 to-transparent" />
                <div className="absolute top-4 left-4">
                  <span className="rounded-full bg-white/95 px-3 py-1 text-xs font-bold text-[#245B35]">
                    {CROP_LABELS[orchard.primaryCrop]}
                  </span>
                </div>
                <div className="absolute right-5 bottom-4 left-5 text-white">
                  <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">
                    {orchard.name}
                  </h1>
                  <p className="mt-1 flex items-center gap-1.5 text-xs text-[#DCEAD5] sm:text-sm">
                    <AppIcon name="location-outline" />
                    <span>{orchard.location}</span>
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-3">
                <div className="rounded-2xl bg-[#F6F8F3] p-3.5">
                  <p className="text-[11px] font-semibold text-[#7C887D]">Luas Total</p>
                  <p className="mt-1 text-lg font-extrabold text-[#1F2D24]">
                    {orchard.totalAreaHa !== null ? `${orchard.totalAreaHa} ha` : '-'}
                  </p>
                </div>
                <div className="rounded-2xl bg-[#F6F8F3] p-3.5">
                  <p className="text-[11px] font-semibold text-[#7C887D]">Jumlah Blok</p>
                  <p className="mt-1 text-lg font-extrabold text-[#1F2D24]">
                    {orchard.blocks?.length ?? 0} blok
                  </p>
                </div>
                <div className="rounded-2xl bg-[#F6F8F3] p-3.5">
                  <p className="text-[11px] font-semibold text-[#7C887D]">Koordinat Lahan</p>
                  <p className="mt-1 text-sm font-bold text-[#1F2D24]">
                    {orchard.latitude !== null && orchard.longitude !== null
                      ? `${orchard.latitude}, ${orchard.longitude}`
                      : 'Belum diatur'}
                  </p>
                </div>
              </div>

              {orchard.conditionNotes && (
                <div className="border-t border-[#E5EBE2] px-5 py-3.5 text-xs leading-relaxed text-[#7C887D]">
                  <strong className="text-[#1F2D24]">Catatan Kondisi: </strong>
                  {orchard.conditionNotes}
                </div>
              )}
            </section>

            {/* Daftar Blok */}
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-extrabold text-[#1F2D24]">
                  Blok Tanaman ({orchard.blocks?.length ?? 0})
                </h2>
              </div>

              {!orchard.blocks || orchard.blocks.length === 0 ? (
                <div className="tp-surface-card p-8 text-center">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EAF4E4] text-[#245B35]">
                    <AppIcon name="leaf-outline" className="text-2xl" />
                  </div>
                  <p className="mt-2.5 text-sm font-bold text-[#1F2D24]">
                    Belum ada blok pada kebun ini
                  </p>
                  <p className="mt-1 text-xs text-[#7C887D]">
                    Klik &quot;Tambah Blok&quot; untuk mulai mencatat informasi lahan per blok.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {orchard.blocks.map((block) => (
                    <article key={block.id} className="tp-surface-card space-y-3.5 p-5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="truncate text-base font-extrabold text-[#1F2D24]">
                            {block.name}
                          </h3>
                          <p className="mt-0.5 text-[11px] text-[#7C887D]">
                            {block.commodity?.scientificName ?? 'Nama ilmiah belum dipetakan'}
                            {block.variety ? ` • Varietas ${block.variety}` : ''}
                          </p>
                        </div>
                        <IonBadge color={block.activeStatus === 'INACTIVE' ? 'medium' : 'success'}>
                          {CROP_LABELS[block.cropType]}
                        </IonBadge>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5 rounded-2xl bg-[#F6F8F3] p-3 text-xs sm:grid-cols-4">
                        <div>
                          <p className="text-[10px] text-[#7C887D]">Luas</p>
                          <p className="font-extrabold text-[#1F2D24]">{block.areaHa} ha</p>
                        </div>
                        <div>
                          <p className="text-[10px] text-[#7C887D]">Populasi</p>
                          <p className="font-extrabold text-[#1F2D24]">
                            {block.plantCount !== null ? `${block.plantCount} btg` : '-'}
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] text-[#7C887D]">Usia</p>
                          <p className="font-extrabold text-[#1F2D24]">
                            {block.plantAgeMonths !== null ? `${block.plantAgeMonths} bln` : '-'}
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] text-[#7C887D]">Fase</p>
                          <p className="truncate font-extrabold text-[#1F2D24]">
                            {GROWTH_STAGE_LABELS[block.growthStage ?? 'UNKNOWN']}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-2 text-[11px]">
                        <span className="rounded-full bg-[#EAF4E4] px-2.5 py-0.5 font-semibold text-[#245B35]">
                          {block.activeStatus === 'INACTIVE' ? 'Tidak Aktif' : 'Aktif'}
                        </span>
                        {block.soilCondition && (
                          <span className="rounded-full bg-[#F6F8F3] px-2.5 py-0.5 font-semibold text-[#1F2D24]">
                            Tanah: {block.soilCondition}
                          </span>
                        )}
                      </div>

                      {block.conditionNotes && (
                        <p className="line-clamp-2 text-xs text-[#7C887D]">
                          {block.conditionNotes}
                        </p>
                      )}

                      <div className="flex items-center gap-2 pt-1">
                        <IonButton
                          size="small"
                          className="flex-1"
                          onClick={() => navigate(`/blocks/${block.id}`)}
                        >
                          <AppIcon slot="start" name="open-outline" />
                          Detail Blok
                        </IonButton>
                        <IonButton
                          size="small"
                          fill="outline"
                          color="medium"
                          aria-label={`Ubah ${block.name}`}
                          onClick={() => openEditModal(block)}
                        >
                          <AppIcon slot="icon-only" name="create-outline" />
                        </IonButton>
                        <IonButton
                          size="small"
                          fill="outline"
                          color="danger"
                          aria-label={`Hapus ${block.name}`}
                          onClick={() => setDeleteTarget(block)}
                        >
                          <AppIcon slot="icon-only" name="trash-outline" />
                        </IonButton>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </div>

      <IonModal isOpen={modalOpen} onDidDismiss={() => setModalOpen(false)}>
        <IonHeader>
          <IonToolbar>
            <IonTitle className="font-bold">
              {editingBlock ? 'Ubah Blok' : 'Tambah Blok Baru'}
            </IonTitle>
            <IonButtons slot="end">
              <IonButton onClick={() => setModalOpen(false)}>Tutup</IonButton>
            </IonButtons>
          </IonToolbar>
        </IonHeader>
        <IonContent className="ion-padding">
          <form onSubmit={handleSaveBlock} className="space-y-4 pb-8">
            <IonList lines="full" className="overflow-hidden rounded-2xl border border-[#E5EBE2] bg-white">
              <IonItem>
                <IonInput
                  label="Nama Blok *"
                  labelPlacement="stacked"
                  value={blockName}
                  placeholder="Contoh: Blok A — Jeruk Keprok"
                  onIonInput={(e) => setBlockName(String(e.detail.value ?? ''))}
                  required
                />
              </IonItem>
              <IonItem>
                <IonInput
                  label="Luas Blok (hektar) *"
                  labelPlacement="stacked"
                  type="number"
                  step="0.01"
                  value={areaHa}
                  placeholder="Contoh: 1.5"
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
                  placeholder="Contoh: 450"
                  onIonInput={(e) => setPlantCount(String(e.detail.value ?? ''))}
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
              <IonItem>
                <IonInput
                  label="Usia Tanaman (bulan)"
                  labelPlacement="stacked"
                  type="number"
                  value={plantAgeMonths}
                  placeholder="Contoh: 36"
                  onIonInput={(e) => setPlantAgeMonths(String(e.detail.value ?? ''))}
                />
              </IonItem>
              <IonItem>
                <IonInput
                  label="Tanggal Tanam (opsional)"
                  labelPlacement="stacked"
                  type="date"
                  value={plantedAt}
                  onIonInput={(e) => setPlantedAt(String(e.detail.value ?? ''))}
                />
              </IonItem>
              <IonItem lines="none">
                <IonTextarea
                  label="Catatan Kondisi"
                  labelPlacement="stacked"
                  rows={3}
                  value={conditionNotes}
                  placeholder="Kondisi daun, fase vegetatif/berbunga, hama..."
                  onIonInput={(e) => setConditionNotes(String(e.detail.value ?? ''))}
                />
              </IonItem>
            </IonList>

            <IonButton type="submit" expand="block" color="primary" disabled={saving}>
              {saving ? <IonSpinner name="crescent" className="mr-2" /> : null}
              {editingBlock ? 'Simpan Perubahan Blok' : 'Simpan Blok'}
            </IonButton>
          </form>
        </IonContent>
      </IonModal>

      <IonAlert
        isOpen={Boolean(deleteTarget)}
        onDidDismiss={() => setDeleteTarget(null)}
        header="Hapus Blok?"
        message={`Blok "${deleteTarget?.name ?? ''}" akan dihapus permanen.`}
        buttons={[
          { text: 'Batal', role: 'cancel' },
          { text: 'Hapus', role: 'destructive', handler: handleDeleteBlock },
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

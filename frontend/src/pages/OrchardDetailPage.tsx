import React, { useCallback, useEffect, useState } from 'react';
import {
  IonAlert,
  IonBadge,
  IonButton,
  IonButtons,
  IonCard,
  IonCardContent,
  IonCardHeader,
  IonCardTitle,
  IonContent,
  IonHeader,
  IonIcon,
  IonInput,
  IonItem,
  IonList,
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
  arrowBackOutline,
  createOutline,
  openOutline,
  refreshOutline,
  trashOutline,
} from 'ionicons/icons';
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
    if (!accessToken || !id) return;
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
    loadOrchard();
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
      <div className="mx-auto max-w-6xl space-y-5 pb-10">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <IonButton fill="outline" size="small" onClick={() => navigate('/orchards')}>
            <IonIcon slot="start" icon={arrowBackOutline} />
            Kembali ke Daftar Kebun
          </IonButton>
          {orchard && (
            <IonButton color="primary" size="small" onClick={openCreateModal}>
              <IonIcon slot="start" icon={addOutline} />
              Tambah Blok
            </IonButton>
          )}
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-2 py-12 text-slate-600">
            <IonSpinner name="crescent" color="primary" />
            <span>Memuat detail kebun...</span>
          </div>
        ) : loadError ? (
          <IonCard className="border-red-200 bg-red-50">
            <IonCardContent className="flex flex-col items-center gap-3 py-8 text-center">
              <IonIcon icon={alertCircleOutline} className="text-4xl text-red-600" />
              <p className="text-sm font-semibold text-red-900">{loadError}</p>
              <IonButton size="small" color="danger" fill="outline" onClick={loadOrchard}>
                <IonIcon slot="start" icon={refreshOutline} />
                Coba Lagi
              </IonButton>
            </IonCardContent>
          </IonCard>
        ) : !orchard ? (
          <IonCard>
            <IonCardContent className="py-8 text-center text-sm text-slate-600">
              Data kebun tidak ditemukan atau Anda tidak memiliki akses.
            </IonCardContent>
          </IonCard>
        ) : (
          <>
            <IonCard>
              <IonCardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <IonCardTitle className="text-xl font-bold text-[#102116]">
                    {orchard.name}
                  </IonCardTitle>
                  <IonBadge color="success">{CROP_LABELS[orchard.primaryCrop]}</IonBadge>
                </div>
              </IonCardHeader>
              <IonCardContent className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-3">
                <div>
                  <p className="text-xs text-slate-500">Lokasi</p>
                  <p className="font-semibold text-slate-800">{orchard.location}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Luas Total / Koordinat</p>
                  <p className="font-semibold text-slate-800">
                    {orchard.totalAreaHa !== null ? `${orchard.totalAreaHa} ha` : '-'}
                    {orchard.latitude !== null && orchard.longitude !== null
                      ? ` (${orchard.latitude}, ${orchard.longitude})`
                      : ''}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Catatan Kondisi</p>
                  <p className="text-slate-700">{orchard.conditionNotes || 'Belum ada catatan.'}</p>
                </div>
              </IonCardContent>
            </IonCard>

            <div className="space-y-3">
              <h2 className="text-base font-bold text-[#102116]">
                Blok Tanaman ({orchard.blocks?.length ?? 0})
              </h2>

              {!orchard.blocks || orchard.blocks.length === 0 ? (
                <IonCard>
                  <IonCardContent className="py-8 text-center text-sm text-slate-600">
                    Belum ada blok pada kebun ini. Klik &quot;Tambah Blok&quot; untuk membuat blok.
                  </IonCardContent>
                </IonCard>
              ) : (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {orchard.blocks.map((block) => (
                    <IonCard key={block.id}>
                      <IonCardHeader>
                        <div className="flex items-center justify-between gap-2">
                          <IonCardTitle className="text-base font-bold text-[#102116]">
                            {block.name}
                          </IonCardTitle>
                          <IonBadge color="primary">{CROP_LABELS[block.cropType]}</IonBadge>
                        </div>
                      </IonCardHeader>
                      <IonCardContent className="space-y-3 text-sm">
                        <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-3 text-xs sm:grid-cols-4">
                          <div>
                            <p className="text-slate-500">Luas</p>
                            <p className="font-bold text-slate-800">{block.areaHa} ha</p>
                          </div>
                          <div>
                            <p className="text-slate-500">Populasi</p>
                            <p className="font-bold text-slate-800">
                              {block.plantCount !== null ? `${block.plantCount} btg` : '-'}
                            </p>
                          </div>
                          <div>
                            <p className="text-slate-500">Usia</p>
                            <p className="font-bold text-slate-800">
                              {block.plantAgeMonths !== null ? `${block.plantAgeMonths} bln` : '-'}
                            </p>
                          </div>
                          <div>
                            <p className="text-slate-500">Fase</p>
                            <p className="font-bold text-slate-800">
                              {GROWTH_STAGE_LABELS[block.growthStage ?? 'UNKNOWN']}
                            </p>
                          </div>
                        </div>
                        <p className="text-xs text-slate-600">
                          {block.commodity?.scientificName ?? 'Nama ilmiah belum dipetakan'}
                          {block.variety ? ` • Varietas ${block.variety}` : ''}
                          {' • '}
                          {block.activeStatus === 'INACTIVE' ? 'Tidak aktif' : 'Aktif'}
                        </p>
                        {block.soilCondition && (
                          <p className="text-xs text-slate-600">Tanah: {block.soilCondition}</p>
                        )}
                        {block.conditionNotes && (
                          <p className="text-xs text-slate-600">{block.conditionNotes}</p>
                        )}
                        <div className="flex flex-wrap gap-2">
                          <IonButton
                            size="small"
                            onClick={() => navigate(`/blocks/${block.id}`)}
                          >
                            <IonIcon slot="start" icon={openOutline} />
                            Detail Blok
                          </IonButton>
                          <IonButton
                            size="small"
                            fill="outline"
                            color="medium"
                            onClick={() => openEditModal(block)}
                          >
                            <IonIcon slot="icon-only" icon={createOutline} />
                          </IonButton>
                          <IonButton
                            size="small"
                            fill="outline"
                            color="danger"
                            onClick={() => setDeleteTarget(block)}
                          >
                            <IonIcon slot="icon-only" icon={trashOutline} />
                          </IonButton>
                        </div>
                      </IonCardContent>
                    </IonCard>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>

      <IonModal isOpen={modalOpen} onDidDismiss={() => setModalOpen(false)}>
        <IonHeader>
          <IonToolbar>
            <IonTitle>{editingBlock ? 'Ubah Blok' : 'Tambah Blok Baru'}</IonTitle>
            <IonButtons slot="end">
              <IonButton onClick={() => setModalOpen(false)}>Tutup</IonButton>
            </IonButtons>
          </IonToolbar>
        </IonHeader>
        <IonContent className="ion-padding">
          <form onSubmit={handleSaveBlock} className="space-y-4">
            <IonList lines="full" className="rounded-xl border border-slate-200">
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
                    <IonSelectOption key={stage} value={stage}>{label}</IonSelectOption>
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

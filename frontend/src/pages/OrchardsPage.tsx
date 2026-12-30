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
  createOutline,
  leafOutline,
  locationOutline,
  openOutline,
  refreshOutline,
  trashOutline,
} from 'ionicons/icons';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { MainLayout } from '../layouts/MainLayout';
import { apiClient } from '../services/api';
import type { CropType, Orchard } from '../types';
import { CROP_LABELS } from '../utils/labels';

export const OrchardsPage: React.FC = () => {
  const { accessToken } = useAuth();
  const navigate = useNavigate();

  const [orchards, setOrchards] = useState<Orchard[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Orchard | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Orchard | null>(null);
  const [toast, setToast] = useState<{ open: boolean; message: string; color: string }>({
    open: false,
    message: '',
    color: 'success',
  });

  // Form state
  const [name, setName] = useState('');
  const [location, setLocation] = useState('');
  const [primaryCrop, setPrimaryCrop] = useState<CropType>('CITRUS');
  const [totalAreaHa, setTotalAreaHa] = useState('');
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [conditionNotes, setConditionNotes] = useState('');

  const showToast = (message: string, color = 'success') => {
    setToast({ open: true, message, color });
  };

  const loadOrchards = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setLoadError(null);
    try {
      const data = await apiClient.getOrchards(accessToken);
      setOrchards(data);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal memuat daftar kebun.';
      setLoadError(msg);
      showToast(msg, 'danger');
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    loadOrchards();
  }, [loadOrchards]);

  const openCreateModal = () => {
    setEditing(null);
    setName('');
    setLocation('');
    setPrimaryCrop('CITRUS');
    setTotalAreaHa('');
    setLatitude('');
    setLongitude('');
    setConditionNotes('');
    setModalOpen(true);
  };

  const openEditModal = (orchard: Orchard) => {
    setEditing(orchard);
    setName(orchard.name);
    setLocation(orchard.location);
    setPrimaryCrop(orchard.primaryCrop);
    setTotalAreaHa(orchard.totalAreaHa !== null ? String(orchard.totalAreaHa) : '');
    setLatitude(orchard.latitude !== null ? String(orchard.latitude) : '');
    setLongitude(orchard.longitude !== null ? String(orchard.longitude) : '');
    setConditionNotes(orchard.conditionNotes ?? '');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken) return;
    if (name.trim().length < 2 || location.trim().length < 2) {
      showToast('Nama kebun dan lokasi wajib diisi (minimal 2 karakter).', 'warning');
      return;
    }

    const parsedArea = totalAreaHa.trim() ? Number(totalAreaHa) : undefined;
    if (parsedArea !== undefined && (!Number.isFinite(parsedArea) || parsedArea <= 0)) {
      showToast('Luas lahan harus berupa angka lebih dari 0 hektar.', 'warning');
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

    const payload = {
      name: name.trim(),
      location: location.trim(),
      primaryCrop,
      totalAreaHa: parsedArea,
      latitude: parsedLat,
      longitude: parsedLng,
      conditionNotes: editing ? conditionNotes.trim() : conditionNotes.trim() || undefined,
    };

    setSaving(true);
    try {
      if (editing) {
        await apiClient.updateOrchard(accessToken, editing.id, payload);
        showToast('Data kebun berhasil diperbarui.');
      } else {
        await apiClient.createOrchard(accessToken, payload);
        showToast('Kebun baru berhasil ditambahkan.');
      }
      setModalOpen(false);
      await loadOrchards();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan data kebun.', 'danger');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!accessToken || !deleteTarget) return;
    try {
      await apiClient.deleteOrchard(accessToken, deleteTarget.id);
      showToast(`Kebun "${deleteTarget.name}" berhasil dihapus.`);
      setDeleteTarget(null);
      await loadOrchards();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus kebun.', 'danger');
    }
  };

  return (
    <MainLayout title="Data Kebun & Blok">
      <div className="mx-auto max-w-6xl space-y-5 pb-10">
        <div className="tp-surface-card flex flex-col justify-between gap-3 p-5 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-xl font-bold text-[#102116]">Daftar Kebun</h1>
            <p className="mt-1 text-sm text-slate-600">
              Kelola kebun dan blok dengan komoditas berbeda yang terikat pada akun Anda.
            </p>
          </div>
          <IonButton color="primary" onClick={openCreateModal}>
            <IonIcon slot="start" icon={addOutline} />
            Tambah Kebun
          </IonButton>
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-2 py-12 text-slate-600">
            <IonSpinner name="crescent" color="primary" />
            <span>Memuat data kebun...</span>
          </div>
        ) : loadError ? (
          <IonCard className="border-red-200 bg-red-50">
            <IonCardContent className="flex flex-col items-center gap-3 py-8 text-center">
              <IonIcon icon={alertCircleOutline} className="text-4xl text-red-600" />
              <p className="text-sm font-semibold text-red-900">{loadError}</p>
              <IonButton size="small" color="danger" fill="outline" onClick={loadOrchards}>
                <IonIcon slot="start" icon={refreshOutline} />
                Coba Lagi
              </IonButton>
            </IonCardContent>
          </IonCard>
        ) : orchards.length === 0 ? (
          <IonCard>
            <IonCardContent className="py-10 text-center">
              <IonIcon icon={leafOutline} className="mx-auto text-4xl text-[#1b6b3a]" />
              <h2 className="mt-3 text-base font-bold text-slate-800">Belum ada data kebun</h2>
              <p className="mt-1 text-sm text-slate-600">
                Tambahkan kebun pertama Anda untuk mulai mengelola blok tanaman.
              </p>
              <IonButton className="mt-4" color="primary" onClick={openCreateModal}>
                <IonIcon slot="start" icon={addOutline} />
                Tambah Kebun Pertama
              </IonButton>
            </IonCardContent>
          </IonCard>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {orchards.map((orchard) => (
              <IonCard key={orchard.id} className="flex flex-col justify-between">
                <IonCardHeader>
                  <div className="flex items-start justify-between gap-2">
                    <IonCardTitle className="text-base font-bold text-[#102116]">
                      {orchard.name}
                    </IonCardTitle>
                    <IonBadge color="success">{CROP_LABELS[orchard.primaryCrop]}</IonBadge>
                  </div>
                </IonCardHeader>
                <IonCardContent className="space-y-3 text-sm text-slate-600">
                  <div className="flex items-start gap-2">
                    <IonIcon icon={locationOutline} className="mt-0.5 shrink-0 text-slate-500" />
                    <span>{orchard.location}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-3 text-xs">
                    <div>
                      <p className="text-slate-500">Luas Total</p>
                      <p className="font-bold text-slate-800">
                        {orchard.totalAreaHa !== null ? `${orchard.totalAreaHa} ha` : '-'}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">Jumlah Blok</p>
                      <p className="font-bold text-slate-800">{orchard._count?.blocks ?? 0} blok</p>
                    </div>
                  </div>
                  {orchard.conditionNotes && (
                    <p className="line-clamp-2 text-xs text-slate-500">{orchard.conditionNotes}</p>
                  )}

                  <div className="flex flex-wrap gap-2 pt-2">
                    <IonButton
                      size="small"
                      color="primary"
                      onClick={() => navigate(`/orchards/${orchard.id}`)}
                    >
                      <IonIcon slot="start" icon={openOutline} />
                      Detail &amp; Blok
                    </IonButton>
                    <IonButton
                      size="small"
                      fill="outline"
                      color="medium"
                      onClick={() => openEditModal(orchard)}
                    >
                      <IonIcon slot="icon-only" icon={createOutline} />
                    </IonButton>
                    <IonButton
                      size="small"
                      fill="outline"
                      color="danger"
                      onClick={() => setDeleteTarget(orchard)}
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

      <IonModal isOpen={modalOpen} onDidDismiss={() => setModalOpen(false)}>
        <IonHeader>
          <IonToolbar>
            <IonTitle>{editing ? 'Ubah Data Kebun' : 'Tambah Kebun Baru'}</IonTitle>
            <IonButtons slot="end">
              <IonButton onClick={() => setModalOpen(false)}>Tutup</IonButton>
            </IonButtons>
          </IonToolbar>
        </IonHeader>
        <IonContent className="ion-padding">
          <form onSubmit={handleSave} className="space-y-4">
            <IonList lines="full" className="rounded-xl border border-slate-200">
              <IonItem>
                <IonInput
                  label="Nama Kebun *"
                  labelPlacement="stacked"
                  value={name}
                  placeholder="Contoh: Kebun Jeruk Dau"
                  onIonInput={(e) => setName(String(e.detail.value ?? ''))}
                  required
                />
              </IonItem>
              <IonItem>
                <IonInput
                  label="Lokasi *"
                  labelPlacement="stacked"
                  value={location}
                  placeholder="Kecamatan / Kabupaten"
                  onIonInput={(e) => setLocation(String(e.detail.value ?? ''))}
                  required
                />
              </IonItem>
              <IonItem>
                <IonSelect
                  label="Tanaman Utama"
                  labelPlacement="stacked"
                  value={primaryCrop}
                  onIonChange={(e) => setPrimaryCrop(e.detail.value as CropType)}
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
                  label="Luas Lahan (hektar)"
                  labelPlacement="stacked"
                  type="number"
                  step="0.01"
                  value={totalAreaHa}
                  placeholder="Contoh: 3.5"
                  onIonInput={(e) => setTotalAreaHa(String(e.detail.value ?? ''))}
                />
              </IonItem>
              <IonItem>
                <IonInput
                  label="Latitude (opsional)"
                  labelPlacement="stacked"
                  type="number"
                  step="0.000001"
                  value={latitude}
                  placeholder="-7.9125"
                  onIonInput={(e) => setLatitude(String(e.detail.value ?? ''))}
                />
              </IonItem>
              <IonItem>
                <IonInput
                  label="Longitude (opsional)"
                  labelPlacement="stacked"
                  type="number"
                  step="0.000001"
                  value={longitude}
                  placeholder="112.5678"
                  onIonInput={(e) => setLongitude(String(e.detail.value ?? ''))}
                />
              </IonItem>
              <IonItem lines="none">
                <IonTextarea
                  label="Catatan Kondisi"
                  labelPlacement="stacked"
                  rows={3}
                  value={conditionNotes}
                  placeholder="Catatan topografi, sumber air, kondisi umum..."
                  onIonInput={(e) => setConditionNotes(String(e.detail.value ?? ''))}
                />
              </IonItem>
            </IonList>

            <IonButton type="submit" expand="block" color="primary" disabled={saving}>
              {saving ? <IonSpinner name="crescent" className="mr-2" /> : null}
              {editing ? 'Simpan Perubahan' : 'Simpan Kebun'}
            </IonButton>
          </form>
        </IonContent>
      </IonModal>

      <IonAlert
        isOpen={Boolean(deleteTarget)}
        onDidDismiss={() => setDeleteTarget(null)}
        header="Hapus Kebun?"
        message={`Kebun "${deleteTarget?.name ?? ''}" dan seluruh blok di dalamnya akan dihapus permanen.`}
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

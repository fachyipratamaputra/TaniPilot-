import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AppIcon } from '../components/common/AppIcon';
import { IonAlert, IonButton, IonButtons, IonContent, IonHeader, IonInput, IonItem, IonList, IonModal, IonSelect, IonSelectOption, IonSpinner, IonTextarea, IonTitle, IonToast, IonToolbar } from '@ionic/react';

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
  const [searchQuery, setSearchQuery] = useState('');
  const [cropFilter, setCropFilter] = useState<CropType | 'ALL'>('ALL');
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
    if (!accessToken) {
      setLoading(false);
      return;
    }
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
    void loadOrchards();
  }, [loadOrchards]);

  const filteredOrchards = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return orchards.filter((orchard) => {
      const matchCrop = cropFilter === 'ALL' || orchard.primaryCrop === cropFilter;
      const matchQuery =
        !q ||
        orchard.name.toLowerCase().includes(q) ||
        orchard.location.toLowerCase().includes(q);
      return matchCrop && matchQuery;
    });
  }, [cropFilter, orchards, searchQuery]);

  const totalArea = useMemo(
    () => orchards.reduce((sum, o) => sum + (o.totalAreaHa ?? 0), 0),
    [orchards],
  );
  const totalBlocks = useMemo(
    () => orchards.reduce((sum, o) => sum + (o._count?.blocks ?? 0), 0),
    [orchards],
  );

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
    <MainLayout title="Kebun & Blok">
      <div className="mx-auto max-w-6xl space-y-5">
        {/* Header Summary */}
        <section className="tp-hero-card relative overflow-hidden p-5 sm:p-6">
          <div className="relative z-10 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <h1 className="text-xl font-extrabold tracking-tight text-white sm:text-2xl">
                Daftar Kebun
              </h1>
              <p className="mt-1 max-w-lg text-xs text-[#E7F2E2] sm:text-sm">
                Kelola seluruh lahan perkebunan, blok tanaman, dan informasi lokasi Anda.
              </p>
            </div>
            <IonButton color="tertiary" onClick={openCreateModal} className="shrink-0">
              <AppIcon slot="start" name="add-outline" />
              Tambah Kebun
            </IonButton>
          </div>

          <div className="relative z-10 mt-5 grid grid-cols-3 gap-2.5">
            <div className="rounded-2xl bg-white/12 p-3 backdrop-blur-xs">
              <p className="text-[10px] font-semibold text-[#DCEAD5]">Total Kebun</p>
              <p className="mt-0.5 text-lg font-extrabold text-white">{orchards.length}</p>
            </div>
            <div className="rounded-2xl bg-white/12 p-3 backdrop-blur-xs">
              <p className="text-[10px] font-semibold text-[#DCEAD5]">Total Blok</p>
              <p className="mt-0.5 text-lg font-extrabold text-white">{totalBlocks}</p>
            </div>
            <div className="rounded-2xl bg-white/12 p-3 backdrop-blur-xs">
              <p className="text-[10px] font-semibold text-[#DCEAD5]">Total Luas</p>
              <p className="mt-0.5 text-lg font-extrabold text-white">
                {totalArea > 0
                  ? `${totalArea.toLocaleString('id-ID', { maximumFractionDigits: 2 })} ha`
                  : '-'}
              </p>
            </div>
          </div>
        </section>

        {/* Search & Filter */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 sm:max-w-sm">
            <AppIcon
              name="search-outline"
              className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-base text-[#7C887D]"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama kebun atau lokasi..."
              className="w-full rounded-2xl border border-[#E5EBE2] bg-white py-2.5 pr-4 pl-10 text-sm text-[#1F2D24] placeholder-[#7C887D] outline-none focus:border-[#245B35]"
            />
          </div>

          <div className="tp-no-scrollbar flex gap-2 overflow-x-auto pb-0.5">
            {(['ALL', 'CITRUS', 'MANGO', 'BANANA', 'GUAVA', 'OTHER'] as const).map((crop) => (
              <button
                key={crop}
                type="button"
                onClick={() => setCropFilter(crop)}
                className={`shrink-0 cursor-pointer rounded-full border px-3.5 py-1.5 text-xs font-bold transition ${
                  cropFilter === crop
                    ? 'border-[#245B35] bg-[#245B35] text-white'
                    : 'border-[#E5EBE2] bg-white text-[#7C887D] hover:text-[#1F2D24]'
                }`}
              >
                {crop === 'ALL' ? 'Semua' : CROP_LABELS[crop]}
              </button>
            ))}
          </div>
        </div>

        {/* Content */}
        {loading ? (
          <div className="flex flex-col items-center justify-center gap-2 py-14 text-sm text-[#7C887D]">
            <IonSpinner name="crescent" color="primary" />
            <span>Memuat data kebun...</span>
          </div>
        ) : loadError ? (
          <div className="rounded-[20px] border border-red-200 bg-red-50 p-6 text-center">
            <AppIcon name="alert-circle-outline" className="mx-auto text-4xl text-red-600" />
            <p className="mt-2 text-sm font-bold text-red-900">{loadError}</p>
            <IonButton size="small" color="danger" fill="outline" className="mt-3" onClick={() => void loadOrchards()}>
              <AppIcon slot="start" name="refresh-outline" />
              Coba Lagi
            </IonButton>
          </div>
        ) : filteredOrchards.length === 0 ? (
          <div className="tp-surface-card p-10 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#EAF4E4] text-[#245B35]">
              <AppIcon name="leaf-outline" className="text-3xl" />
            </div>
            <h2 className="mt-3 text-base font-extrabold text-[#1F2D24]">
              {orchards.length === 0 ? 'Belum ada data kebun' : 'Kebun tidak ditemukan'}
            </h2>
            <p className="mx-auto mt-1 max-w-xs text-xs leading-relaxed text-[#7C887D]">
              {orchards.length === 0
                ? 'Tambahkan kebun pertama Anda untuk mulai mengelola blok tanaman.'
                : 'Coba ubah kata kunci pencarian atau filter komoditas.'}
            </p>
            {orchards.length === 0 && (
              <IonButton className="mt-4" color="primary" onClick={openCreateModal}>
                <AppIcon slot="start" name="add-outline" />
                Tambah Kebun Pertama
              </IonButton>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {filteredOrchards.map((orchard) => (
              <article
                key={orchard.id}
                className="tp-surface-card flex flex-col overflow-hidden transition hover:border-[#245B35]/35"
              >
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => navigate(`/orchards/${orchard.id}`)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      navigate(`/orchards/${orchard.id}`);
                    }
                  }}
                  className="relative h-36 w-full cursor-pointer overflow-hidden bg-[#153D29]"
                >
                  <picture>
                    <source srcSet="/assets/plantation-hero.webp" type="image/webp" />
                    <img
                      src="/assets/plantation-hero.jpg"
                      alt={orchard.name}
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover opacity-90 transition duration-300 hover:scale-105"
                    />
                  </picture>
                  <div className="absolute inset-0 bg-gradient-to-t from-[#153D29]/90 via-[#153D29]/20 to-transparent" />
                  <span className="absolute top-3 left-3 rounded-full bg-white/95 px-2.5 py-0.5 text-[10px] font-bold text-[#245B35]">
                    {CROP_LABELS[orchard.primaryCrop]}
                  </span>
                  <div className="absolute right-3.5 bottom-3 left-3.5">
                    <h2 className="truncate text-base font-extrabold text-white">
                      {orchard.name}
                    </h2>
                    <p className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-[#DCEAD5]">
                      <AppIcon name="location-outline" className="shrink-0" />
                      <span>{orchard.location}</span>
                    </p>
                  </div>
                </div>

                <div className="flex flex-1 flex-col justify-between gap-3 p-4">
                  <div className="space-y-2.5">
                    <div className="grid grid-cols-2 gap-2.5 rounded-2xl bg-[#F6F8F3] p-3 text-xs">
                      <div>
                        <p className="text-[10px] font-semibold text-[#7C887D]">Luas Total</p>
                        <p className="font-extrabold text-[#1F2D24]">
                          {orchard.totalAreaHa !== null ? `${orchard.totalAreaHa} ha` : '-'}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] font-semibold text-[#7C887D]">Jumlah Blok</p>
                        <p className="font-extrabold text-[#1F2D24]">
                          {orchard._count?.blocks ?? 0} blok
                        </p>
                      </div>
                    </div>

                    {orchard.conditionNotes && (
                      <p className="line-clamp-2 text-xs leading-relaxed text-[#7C887D]">
                        {orchard.conditionNotes}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <IonButton
                      size="small"
                      color="primary"
                      className="flex-1"
                      onClick={() => navigate(`/orchards/${orchard.id}`)}
                    >
                      <AppIcon slot="start" name="open-outline" />
                      Detail &amp; Blok
                    </IonButton>
                    <IonButton
                      size="small"
                      fill="outline"
                      color="medium"
                      aria-label={`Ubah ${orchard.name}`}
                      onClick={() => openEditModal(orchard)}
                    >
                      <AppIcon slot="icon-only" name="create-outline" />
                    </IonButton>
                    <IonButton
                      size="small"
                      fill="outline"
                      color="danger"
                      aria-label={`Hapus ${orchard.name}`}
                      onClick={() => setDeleteTarget(orchard)}
                    >
                      <AppIcon slot="icon-only" name="trash-outline" />
                    </IonButton>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      <IonModal isOpen={modalOpen} onDidDismiss={() => setModalOpen(false)}>
        <IonHeader>
          <IonToolbar>
            <IonTitle className="font-bold">
              {editing ? 'Ubah Data Kebun' : 'Tambah Kebun Baru'}
            </IonTitle>
            <IonButtons slot="end">
              <IonButton onClick={() => setModalOpen(false)}>Tutup</IonButton>
            </IonButtons>
          </IonToolbar>
        </IonHeader>
        <IonContent className="ion-padding">
          <form onSubmit={handleSave} className="space-y-4 pb-8">
            <IonList lines="full" className="overflow-hidden rounded-2xl border border-[#E5EBE2] bg-white">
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

import React, { useCallback, useEffect, useState } from 'react';
import { AppIcon } from '../components/common/AppIcon';
import { IonBadge, IonButton, IonInput, IonItem, IonList, IonSpinner, IonToast } from '@ionic/react';

import { useNavigate } from 'react-router-dom';
import { AgrowanaLogo } from '../components/common/AgrowanaLogo';
import { useAuth } from '../hooks/useAuth';
import { MainLayout } from '../layouts/MainLayout';
import { apiClient } from '../services/api';
import type { UserProfile } from '../types';

export const ProfilePage: React.FC = () => {
  const { accessToken, user, isDemo, resetDemoData, signOut } = useAuth();
  const navigate = useNavigate();
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [weatherLabel, setWeatherLabel] = useState('');
  const [weatherLat, setWeatherLat] = useState('');
  const [weatherLon, setWeatherLon] = useState('');
  const [gettingGps, setGettingGps] = useState(false);
  const [confirmResetDemo, setConfirmResetDemo] = useState(false);
  const [resettingDemo, setResettingDemo] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ open: boolean; message: string; color: string }>({
    open: false,
    message: '',
    color: 'success',
  });

  const loadProfile = useCallback(async () => {
    if (!accessToken) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const data = await apiClient.getProfile(accessToken);
      setProfile(data);
      setFullName(data.fullName);
      setPhone(data.phone ?? '');
      const savedLoc =
        (data.preferences?.weatherLocation as Record<string, unknown> | undefined) ?? undefined;
      if (savedLoc) {
        setWeatherLabel(typeof savedLoc.label === 'string' ? savedLoc.label : '');
        setWeatherLat(typeof savedLoc.latitude === 'number' ? String(savedLoc.latitude) : '');
        setWeatherLon(typeof savedLoc.longitude === 'number' ? String(savedLoc.longitude) : '');
      }
    } catch (err) {
      setToast({
        open: true,
        message: err instanceof Error ? err.message : 'Gagal memuat profil.',
        color: 'danger',
      });
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  const handleCaptureGps = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setToast({
        open: true,
        message: 'Perangkat ini tidak mendukung akses lokasi GPS.',
        color: 'warning',
      });
      return;
    }
    setGettingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setWeatherLat(pos.coords.latitude.toFixed(6));
        setWeatherLon(pos.coords.longitude.toFixed(6));
        if (!weatherLabel.trim()) {
          setWeatherLabel('Lokasi Pengelola');
        }
        setGettingGps(false);
        setToast({
          open: true,
          message: 'Koordinat GPS berhasil diambil. Klik Simpan Profil untuk menyimpannya.',
          color: 'success',
        });
      },
      () => {
        setGettingGps(false);
        setToast({
          open: true,
          message: 'Izin lokasi ditolak atau belum tersedia. Anda dapat mengisinya secara manual.',
          color: 'warning',
        });
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken) return;

    let nextWeatherLocation: Record<string, unknown> | undefined;
    const hasLat = weatherLat.trim() !== '';
    const hasLon = weatherLon.trim() !== '';
    if (hasLat || hasLon) {
      const lat = Number(weatherLat.trim());
      const lon = Number(weatherLon.trim());
      if (
        !Number.isFinite(lat) ||
        lat < -90 ||
        lat > 90 ||
        !Number.isFinite(lon) ||
        lon < -180 ||
        lon > 180
      ) {
        setToast({
          open: true,
          message: 'Koordinat lokasi tidak valid (latitude -90..90, longitude -180..180).',
          color: 'warning',
        });
        return;
      }
      nextWeatherLocation = {
        latitude: lat,
        longitude: lon,
        ...(weatherLabel.trim() ? { label: weatherLabel.trim() } : {}),
        updatedAt: new Date().toISOString(),
      };
    }

    setSaving(true);
    try {
      const mergedPrefs: Record<string, unknown> = {
        ...(profile?.preferences ?? {}),
        ...(nextWeatherLocation ? { weatherLocation: nextWeatherLocation } : {}),
      };
      if (!hasLat && !hasLon && 'weatherLocation' in mergedPrefs) {
        delete mergedPrefs.weatherLocation;
      }
      const updated = await apiClient.updateProfile(accessToken, {
        fullName: fullName.trim(),
        phone: phone.trim() || undefined,
        preferences: mergedPrefs,
      });
      setProfile(updated);
      setToast({ open: true, message: 'Profil pengelola berhasil diperbarui.', color: 'success' });
    } catch (err) {
      setToast({
        open: true,
        message: err instanceof Error ? err.message : 'Gagal menyimpan profil.',
        color: 'danger',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleLogout = async () => {
    await signOut();
    navigate('/login', { replace: true });
  };

  const handleResetDemo = async () => {
    if (!resetDemoData || resettingDemo) return;
    setResettingDemo(true);
    const { error } = await resetDemoData();
    setResettingDemo(false);
    setConfirmResetDemo(false);
    if (error) {
      setToast({ open: true, message: error, color: 'danger' });
      return;
    }
    setToast({
      open: true,
      message: 'Data demo berhasil dimulai ulang. Perubahan hanya memengaruhi akun demo.',
      color: 'success',
    });
  };

  const displayName = profile?.fullName ?? user?.fullName ?? 'Pengelola Kebun';
  const displayEmail = profile?.email ?? user?.email ?? '';

  return (
    <MainLayout title="Profil Pengelola">
      <div className="mx-auto max-w-3xl space-y-5">
        {loading ? (
          <div className="flex flex-col items-center justify-center gap-2 py-14 text-sm text-[#7C887D]">
            <IonSpinner name="crescent" color="primary" />
            <span>Memuat profil...</span>
          </div>
        ) : (
          <>
            {/* Hero Identity Card */}
            <section className="tp-hero-card flex flex-wrap items-center justify-between gap-4 p-5 sm:p-6">
              <div className="flex items-center gap-4">
                <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border-2 border-white/30 bg-white/15 text-2xl font-extrabold text-white">
                  {displayName.slice(0, 1).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <h1 className="truncate text-xl font-extrabold text-white">{displayName}</h1>
                  <p className="truncate text-xs text-[#DCEAD5]">{displayEmail}</p>
                  <IonBadge color={isDemo ? 'warning' : 'tertiary'} className="mt-2">
                    {isDemo ? 'MODE DEMO' : 'PENGELOLA KEBUN'}
                  </IonBadge>
                </div>
              </div>
              <AgrowanaLogo size="sm" surface="dark" className="hidden sm:inline-flex" />
            </section>

            {isDemo && (
              <section className="rounded-2xl border border-amber-300 bg-amber-50 p-5 text-sm text-amber-950">
                <div className="space-y-1">
                  <h2 className="flex items-center gap-2 font-extrabold">
                    <AppIcon name="sparkles-outline" className="text-lg text-amber-700" />
                    <span>Mode Demo Aktif</span>
                  </h2>
                  <p className="text-xs leading-relaxed text-amber-900">
                    Seluruh kebun, stok, jadwal, rekomendasi, dan laporan pada sesi ini merupakan <strong>DATA DEMO</strong> terpisah dari akun pengguna asli. Tindakan persetujuan, penolakan, dan realisasi tetap mengikuti mekanisme Human-in-the-Loop.
                  </p>
                  <p className="text-xs leading-relaxed text-amber-900">
                    Catatan bersama: akun Demo dapat digunakan beberapa panitia secara bersamaan. Perubahan stok atau reset data akan memengaruhi sesi Demo aktif lainnya.
                  </p>
                </div>
                {confirmResetDemo ? (
                  <div
                    role="alertdialog"
                    aria-label="Konfirmasi mulai ulang data demo"
                    className="mt-4 rounded-xl border border-amber-400 bg-white p-3 text-xs text-amber-950"
                  >
                    <p className="font-bold">Konfirmasi Mulai Ulang Data Demo</p>
                    <p className="mt-1 leading-relaxed">
                      Tindakan ini mengembalikan seluruh data contoh milik akun Demo ke kondisi awal dan akan memengaruhi panitia lain yang sedang menggunakan akun Demo bersamaan. Lanjutkan?
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <IonButton
                        type="button"
                        size="small"
                        color="warning"
                        disabled={resettingDemo}
                        onClick={() => void handleResetDemo()}
                      >
                        {resettingDemo ? (
                          <IonSpinner name="crescent" className="mr-1.5 h-3.5 w-3.5" />
                        ) : null}
                        Ya, mulai ulang
                      </IonButton>
                      <IonButton
                        type="button"
                        size="small"
                        color="medium"
                        fill="outline"
                        disabled={resettingDemo}
                        onClick={() => setConfirmResetDemo(false)}
                      >
                        Batal
                      </IonButton>
                    </div>
                  </div>
                ) : (
                  <div className="mt-4 flex flex-wrap gap-2">
                    <IonButton
                      type="button"
                      size="small"
                      color="warning"
                      fill="outline"
                      disabled={resettingDemo || !resetDemoData}
                      onClick={() => setConfirmResetDemo(true)}
                    >
                      <AppIcon slot="start" name="refresh-outline" />
                      Mulai ulang data demo
                    </IonButton>
                    <IonButton
                      type="button"
                      size="small"
                      color="danger"
                      fill="outline"
                      onClick={() => void handleLogout()}
                    >
                      <AppIcon slot="start" name="log-out-outline" />
                      Keluar dari Mode Demo
                    </IonButton>
                  </div>
                )}
              </section>
            )}

            {/* Profile Form Card */}
            <section className="tp-surface-card p-5 sm:p-6">
              <form onSubmit={handleSave} className="space-y-5">
                <div>
                  <h2 className="mb-3 text-base font-extrabold text-[#1F2D24]">Informasi Akun</h2>
                  <IonList lines="full" className="overflow-hidden rounded-2xl border border-[#E5EBE2]">
                    <IonItem>
                      <IonInput
                        label="Email Akun"
                        labelPlacement="stacked"
                        value={displayEmail}
                        readonly
                      />
                    </IonItem>
                    <IonItem>
                      <IonInput
                        label="Nama Lengkap *"
                        labelPlacement="stacked"
                        value={fullName}
                        onIonInput={(e) => setFullName(String(e.detail.value ?? ''))}
                        required
                      />
                    </IonItem>
                    <IonItem lines="none">
                      <IonInput
                        label="Nomor Telepon (opsional)"
                        labelPlacement="stacked"
                        value={phone}
                        placeholder="+62..."
                        onIonInput={(e) => setPhone(String(e.detail.value ?? ''))}
                      />
                    </IonItem>
                  </IonList>
                </div>

                <div className="space-y-3 rounded-2xl border border-[#C6DFBA] bg-[#EAF4E4]/55 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-sm font-extrabold text-[#1F2D24]">
                      <AppIcon name="location-outline" className="text-lg text-[#245B35]" />
                      <span>Lokasi Cuaca Pengelola (Opsional)</span>
                    </div>
                    <IonButton
                      type="button"
                      size="small"
                      fill="outline"
                      disabled={gettingGps}
                      onClick={handleCaptureGps}
                    >
                      {gettingGps ? 'Mengambil GPS...' : 'Gunakan Lokasi GPS'}
                    </IonButton>
                  </div>
                  <p className="text-xs leading-relaxed text-[#7C887D]">
                    Digunakan sebagai cadangan untuk informasi cuaca ketika izin lokasi perangkat tidak aktif.
                  </p>
                  <IonList
                    lines="full"
                    className="overflow-hidden rounded-2xl border border-[#E5EBE2] bg-white"
                  >
                    <IonItem>
                      <IonInput
                        label="Nama / Label Lokasi"
                        labelPlacement="stacked"
                        value={weatherLabel}
                        placeholder="Contoh: Rumah / Kota Anda"
                        onIonInput={(e) => setWeatherLabel(String(e.detail.value ?? ''))}
                      />
                    </IonItem>
                    <IonItem>
                      <IonInput
                        label="Latitude"
                        labelPlacement="stacked"
                        type="number"
                        step="any"
                        value={weatherLat}
                        placeholder="Contoh: -7.8705"
                        onIonInput={(e) => setWeatherLat(String(e.detail.value ?? ''))}
                      />
                    </IonItem>
                    <IonItem lines="none">
                      <IonInput
                        label="Longitude"
                        labelPlacement="stacked"
                        type="number"
                        step="any"
                        value={weatherLon}
                        placeholder="Contoh: 112.5269"
                        onIonInput={(e) => setWeatherLon(String(e.detail.value ?? ''))}
                      />
                    </IonItem>
                  </IonList>
                </div>

                <div className="flex flex-wrap gap-2.5">
                  <IonButton type="submit" color="primary" disabled={saving}>
                    {saving ? (
                      <IonSpinner name="crescent" className="mr-2" />
                    ) : (
                      <AppIcon slot="start" name="save-outline" />
                    )}
                    Simpan Profil
                  </IonButton>
                  <IonButton
                    type="button"
                    fill="outline"
                    color="medium"
                    onClick={() => navigate('/settings')}
                  >
                    Pengaturan
                  </IonButton>
                  <IonButton
                    type="button"
                    fill="outline"
                    color="danger"
                    onClick={handleLogout}
                  >
                    <AppIcon slot="start" name="log-out-outline" />
                    Keluar
                  </IonButton>
                </div>
              </form>
            </section>
          </>
        )}
      </div>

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

import React, { useCallback, useEffect, useState } from 'react';
import {
  IonBadge,
  IonButton,
  IonCard,
  IonCardContent,
  IonCardHeader,
  IonCardTitle,
  IonIcon,
  IonInput,
  IonItem,
  IonList,
  IonSpinner,
  IonToast,
} from '@ionic/react';
import { locationOutline, personCircleOutline, saveOutline } from 'ionicons/icons';
import { useAuth } from '../hooks/useAuth';
import { MainLayout } from '../layouts/MainLayout';
import { apiClient } from '../services/api';
import type { UserProfile } from '../types';

export const ProfilePage: React.FC = () => {
  const { accessToken, user } = useAuth();
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [weatherLabel, setWeatherLabel] = useState('');
  const [weatherLat, setWeatherLat] = useState('');
  const [weatherLon, setWeatherLon] = useState('');
  const [gettingGps, setGettingGps] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ open: boolean; message: string; color: string }>({
    open: false,
    message: '',
    color: 'success',
  });

  const loadProfile = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    try {
      const data = await apiClient.getProfile(accessToken);
      setProfile(data);
      setFullName(data.fullName);
      setPhone(data.phone ?? '');
      const savedLoc = (data.preferences?.weatherLocation as Record<string, unknown> | undefined) ?? undefined;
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
    loadProfile();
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
      if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lon) || lon < -180 || lon > 180) {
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

  return (
    <MainLayout title="Profil Pengelola Kebun">
      <div className="mx-auto max-w-3xl space-y-5 pb-10">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-12 text-slate-600">
            <IonSpinner name="crescent" color="primary" />
            <span>Memuat profil...</span>
          </div>
        ) : (
          <IonCard>
            <IonCardHeader>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <IonIcon icon={personCircleOutline} className="text-3xl text-[#1b6b3a]" />
                  <div>
                    <IonCardTitle className="text-lg font-bold text-[#102116]">
                      {profile?.fullName ?? user?.fullName}
                    </IonCardTitle>
                    <p className="text-xs text-slate-500">{profile?.email ?? user?.email}</p>
                  </div>
                </div>
                <IonBadge color="primary">PENGELOLA KEBUN</IonBadge>
              </div>
            </IonCardHeader>
            <IonCardContent>
              <form onSubmit={handleSave} className="space-y-4">
                <IonList lines="full" className="rounded-xl border border-slate-200">
                  <IonItem>
                    <IonInput
                      label="Email Akun"
                      labelPlacement="stacked"
                      value={profile?.email ?? user?.email ?? ''}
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

                <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/40 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-sm font-bold text-[#102116]">
                      <IonIcon icon={locationOutline} className="text-lg text-[#1b6b3a]" />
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
                  <p className="text-xs text-slate-600">
                    Digunakan sebagai cadangan untuk informasi cuaca ketika izin lokasi perangkat tidak aktif.
                  </p>
                  <IonList lines="full" className="rounded-xl border border-slate-200 bg-white">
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

                <IonButton type="submit" color="primary" disabled={saving}>
                  {saving ? (
                    <IonSpinner name="crescent" className="mr-2" />
                  ) : (
                    <IonIcon slot="start" icon={saveOutline} />
                  )}
                  Simpan Profil
                </IonButton>
              </form>
            </IonCardContent>
          </IonCard>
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

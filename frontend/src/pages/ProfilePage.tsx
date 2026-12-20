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
import { personCircleOutline, saveOutline } from 'ionicons/icons';
import { useAuth } from '../hooks/useAuth';
import { MainLayout } from '../layouts/MainLayout';
import { apiClient } from '../services/api';
import type { UserProfile } from '../types';

export const ProfilePage: React.FC = () => {
  const { accessToken, user } = useAuth();
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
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

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken) return;
    setSaving(true);
    try {
      const updated = await apiClient.updateProfile(accessToken, {
        fullName: fullName.trim(),
        phone: phone.trim() || undefined,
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

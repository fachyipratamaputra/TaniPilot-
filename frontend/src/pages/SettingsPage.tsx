import React, { useEffect, useState } from 'react';
import {
  IonBadge,
  IonButton,
  IonCard,
  IonCardContent,
  IonCardHeader,
  IonCardTitle,
  IonIcon,
  IonSpinner,
} from '@ionic/react';
import { logOutOutline, settingsOutline } from 'ionicons/icons';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { MainLayout } from '../layouts/MainLayout';
import { apiClient } from '../services/api';
import type { BackendHealthResponse } from '../types';
import { getPlatformInfo } from '../utils/capacitor';

export const SettingsPage: React.FC = () => {
  const { signOut, supabaseConfigured, user } = useAuth();
  const navigate = useNavigate();
  const [health, setHealth] = useState<BackendHealthResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const platform = getPlatformInfo();

  useEffect(() => {
    apiClient
      .getHealth()
      .then(setHealth)
      .catch(() => setHealth(null))
      .finally(() => setLoading(false));
  }, []);

  const handleLogout = async () => {
    await signOut();
    navigate('/login', { replace: true });
  };

  return (
    <MainLayout title="Pengaturan">
      <div className="mx-auto max-w-3xl space-y-5 pb-10">
        <IonCard>
          <IonCardHeader>
            <div className="flex items-center gap-2">
              <IonIcon icon={settingsOutline} className="text-xl text-[#1b6b3a]" />
              <IonCardTitle className="text-lg font-bold text-[#102116]">
                Pengaturan Akun &amp; Koneksi
              </IonCardTitle>
            </div>
          </IonCardHeader>
          <IonCardContent className="space-y-4 text-sm text-slate-700">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-slate-200 p-3">
                <p className="text-xs text-slate-500">Akun Aktif</p>
                <p className="font-semibold">{user?.email ?? 'Belum login'}</p>
              </div>
              <div className="rounded-xl border border-slate-200 p-3">
                <p className="text-xs text-slate-500">Platform Aplikasi</p>
                <p className="font-semibold">
                  {platform.platform} ({platform.isNative ? 'Native Capacitor' : 'Web Browser'})
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 p-3">
                <p className="text-xs text-slate-500">Supabase Auth Frontend</p>
                <IonBadge color={supabaseConfigured ? 'success' : 'warning'}>
                  {supabaseConfigured ? 'Terkonfigurasi' : 'Belum Dikonfigurasi'}
                </IonBadge>
              </div>
              <div className="rounded-xl border border-slate-200 p-3">
                <p className="text-xs text-slate-500">Backend PostgreSQL</p>
                {loading ? (
                  <IonSpinner name="dots" />
                ) : (
                  <IonBadge color={health?.integrations.database.connected ? 'success' : 'warning'}>
                    {health?.integrations.database.connected ? 'Terhubung' : 'Belum Terhubung'}
                  </IonBadge>
                )}
              </div>
            </div>

            {user && (
              <IonButton color="danger" fill="outline" onClick={handleLogout}>
                <IonIcon slot="start" icon={logOutOutline} />
                Keluar dari Akun Pengelola
              </IonButton>
            )}
          </IonCardContent>
        </IonCard>
      </div>
    </MainLayout>
  );
};

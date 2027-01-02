import React, { useEffect, useState } from 'react';
import { AppIcon } from '../components/common/AppIcon';
import { IonBadge, IonButton, IonSpinner } from '@ionic/react';

import { Link, useNavigate } from 'react-router-dom';
import { AgrowanaLogo } from '../components/common/AgrowanaLogo';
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
      <div className="mx-auto max-w-3xl space-y-5">
        {/* App Identity Banner */}
        <section className="tp-surface-card flex items-center gap-4 p-5">
          <AgrowanaLogo size="md" surface="light" />
          <div>
            <p className="text-[10px] font-extrabold tracking-[0.2em] text-[#245B35] uppercase">
              AGROWANA
            </p>
            <h1 className="text-lg font-extrabold text-[#1F2D24]">
              Pengaturan Akun &amp; Aplikasi
            </h1>
            <p className="text-xs text-[#7C887D]">
              Platform Manajemen Perkebunan Cerdas Berbasis AI
            </p>
          </div>
        </section>

        <section className="tp-surface-card space-y-4 p-5">
          <div className="flex items-center gap-2">
            <AppIcon name="settings-outline" className="text-xl text-[#245B35]" />
            <h2 className="text-base font-extrabold text-[#1F2D24]">Status Akun &amp; Koneksi</h2>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-2xl border border-[#E5EBE2] bg-[#F6F8F3] p-4">
              <p className="text-[11px] font-semibold text-[#7C887D]">Akun Aktif</p>
              <p className="mt-1 truncate text-sm font-bold text-[#1F2D24]">
                {user?.email ?? 'Belum login'}
              </p>
            </div>
            <div className="rounded-2xl border border-[#E5EBE2] bg-[#F6F8F3] p-4">
              <p className="text-[11px] font-semibold text-[#7C887D]">Platform Aplikasi</p>
              <p className="mt-1 text-sm font-bold text-[#1F2D24]">
                {platform.platform} ({platform.isNative ? 'Native Capacitor' : 'Web Browser'})
              </p>
            </div>
            <div className="rounded-2xl border border-[#E5EBE2] bg-[#F6F8F3] p-4">
              <p className="text-[11px] font-semibold text-[#7C887D]">Status Autentikasi</p>
              <IonBadge color={supabaseConfigured ? 'success' : 'warning'} className="mt-1.5">
                {supabaseConfigured ? 'Terkonfigurasi' : 'Belum Dikonfigurasi'}
              </IonBadge>
            </div>
            <div className="rounded-2xl border border-[#E5EBE2] bg-[#F6F8F3] p-4">
              <p className="text-[11px] font-semibold text-[#7C887D]">Status Layanan Kebun</p>
              <div className="mt-1.5">
                {loading ? (
                  <IonSpinner name="dots" color="primary" />
                ) : (
                  <IonBadge color={health?.integrations.database.connected ? 'success' : 'warning'}>
                    {health?.integrations.database.connected ? 'Terhubung' : 'Belum Terhubung'}
                  </IonBadge>
                )}
              </div>
            </div>
          </div>

          {user && (
            <div className="border-t border-[#E5EBE2] pt-4">
              <IonButton color="danger" fill="outline" onClick={handleLogout}>
                <AppIcon slot="start" name="log-out-outline" />
                Keluar dari Akun Pengelola
              </IonButton>
            </div>
          )}
        </section>

        <Link
          to="/settings/about"
          className="tp-surface-card flex items-center justify-between gap-3 p-5 transition hover:border-[#B8CBB0]"
        >
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#EAF4E4] text-[#245B35]">
              <AppIcon name="information-circle-outline" className="text-xl" />
            </span>
            <span>
              <span className="block text-sm font-extrabold text-[#1F2D24]">
                Tentang Agrowana
              </span>
              <span className="mt-1 block text-xs text-[#7C887D]">
                Informasi aplikasi dan tim pengembang
              </span>
            </span>
          </div>
          <AppIcon name="arrow-forward-outline" className="text-lg text-[#245B35]" />
        </Link>
      </div>
    </MainLayout>
  );
};

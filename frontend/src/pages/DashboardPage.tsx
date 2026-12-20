import React, { useCallback, useEffect, useState } from 'react';
import {
  IonBadge,
  IonButton,
  IonCard,
  IonCardContent,
  IonCardHeader,
  IonCardTitle,
  IonChip,
  IonIcon,
  IonRefresher,
  IonRefresherContent,
  IonSpinner,
  RefresherEventDetail,
} from '@ionic/react';
import {
  alertCircleOutline,
  checkmarkCircleOutline,
  cloudDoneOutline,
  cubeOutline,
  leafOutline,
  refreshOutline,
  sparklesOutline,
  timeOutline,
} from 'ionicons/icons';
import { useAuth } from '../hooks/useAuth';
import { MainLayout } from '../layouts/MainLayout';
import { apiClient } from '../services/api';
import type {
  BackendHealthResponse,
  CitrusSimulationPreview,
  DashboardOverviewResponse,
} from '../types';
import { getPlatformInfo } from '../utils/capacitor';

interface DashboardPageProps {
  previewMode?: boolean;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({ previewMode = false }) => {
  const { accessToken, user } = useAuth();
  const [health, setHealth] = useState<BackendHealthResponse | null>(null);
  const [overview, setOverview] = useState<DashboardOverviewResponse | null>(null);
  const [simulation, setSimulation] = useState<CitrusSimulationPreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const platformInfo = getPlatformInfo();

  const loadData = useCallback(async () => {
    setError(null);
    try {
      const [healthRes, simRes] = await Promise.all([
        apiClient.getHealth(),
        apiClient.getCitrusSimulation(),
      ]);
      setHealth(healthRes);
      setSimulation(simRes);

      if (!previewMode && accessToken) {
        const overviewRes = await apiClient.getDashboardOverview(accessToken);
        setOverview(overviewRes);
      } else {
        setOverview(null);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Gagal terhubung ke Backend API TaniPilot. Pastikan backend NestJS berjalan.',
      );
    } finally {
      setLoading(false);
    }
  }, [accessToken, previewMode]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleRefresh = async (event: CustomEvent<RefresherEventDetail>) => {
    await loadData();
    event.detail.complete();
  };

  const metrics = overview?.metrics;

  return (
    <MainLayout title="Dashboard Perkebunan" previewMode={previewMode}>
      <IonRefresher slot="fixed" onIonRefresh={handleRefresh}>
        <IonRefresherContent />
      </IonRefresher>

      <div className="mx-auto max-w-6xl space-y-5 pb-8">
        {/* Header Ringkas */}
        <div className="tp-surface-card flex flex-col justify-between gap-4 p-5 md:flex-row md:items-center">
          <div>
            <p className="text-xs font-semibold tracking-wider text-[#1b6b3a] uppercase">
              TaniPilot • Fokus Implementasi Awal: Perkebunan Jeruk
            </p>
            <h1 className="mt-1 text-xl font-bold text-[#102116] md:text-2xl">
              {previewMode
                ? 'Pratinjau Fondasi & DATA SIMULASI (Tahap 1)'
                : `Selamat datang, ${user?.fullName ?? 'Pengelola Kebun'}`}
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Platform pengelolaan perkebunan buah dengan AI Agent dan persetujuan manusia sebagai
              pengambil keputusan akhir.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <IonChip color="medium" outline>
              <span>Platform: {platformInfo.platform}</span>
            </IonChip>
            <IonButton fill="outline" size="small" onClick={loadData}>
              <IonIcon slot="start" icon={refreshOutline} />
              Muat Ulang
            </IonButton>
          </div>
        </div>

        {/* Status Koneksi Backend API */}
        <IonCard>
          <IonCardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <IonCardTitle className="text-base font-bold text-[#102116]">
                Status Layanan Backend API ({apiClient.baseUrl})
              </IonCardTitle>
              {health ? (
                <IonBadge color="success" className="px-2.5 py-1">
                  Backend Terhubung ({health.stage})
                </IonBadge>
              ) : (
                <IonBadge color="danger" className="px-2.5 py-1">
                  Belum Terhubung
                </IonBadge>
              )}
            </div>
          </IonCardHeader>
          <IonCardContent>
            {loading ? (
              <div className="flex items-center gap-2 text-sm text-slate-600">
                <IonSpinner name="crescent" />
                <span>Memeriksa status backend NestJS...</span>
              </div>
            ) : error ? (
              <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
                <IonIcon icon={alertCircleOutline} className="mt-0.5 shrink-0 text-lg" />
                <div>
                  <p className="font-semibold">Koneksi ke Backend API gagal</p>
                  <p className="text-xs">{error}</p>
                </div>
              </div>
            ) : health ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <StatusPill
                  label="PostgreSQL + Prisma"
                  active={health.integrations.database.connected}
                  detail={
                    health.integrations.database.connected
                      ? 'Terhubung'
                      : health.integrations.database.configured
                        ? 'Terkonfigurasi (Belum Terhubung)'
                        : 'Menunggu DATABASE_URL (Tahap 2)'
                  }
                />
                <StatusPill
                  label="Supabase Auth"
                  active={health.integrations.supabase.configured}
                  detail={
                    health.integrations.supabase.configured
                      ? 'JWT Guard Aktif'
                      : 'Menunggu SUPABASE_URL (Tahap 2)'
                  }
                />
                <StatusPill
                  label="Gemini API"
                  active={health.integrations.gemini.configured}
                  detail={
                    health.integrations.gemini.configured
                      ? `Model: ${health.integrations.gemini.model}`
                      : `Model: ${health.integrations.gemini.model} (Tahap 3)`
                  }
                />
                <StatusPill
                  label="Cuaca"
                  active={true}
                  detail={`Provider: ${health.integrations.weather.provider} (Tahap 3)`}
                />
              </div>
            ) : null}
          </IonCardContent>
        </IonCard>

        {/* Ringkasan Operasional Aktual dari PostgreSQL */}
        {!previewMode && (
          <div className="space-y-3">
            <h2 className="text-base font-bold text-[#102116]">
              Ringkasan Operasional Aktual (PostgreSQL)
            </h2>
            {overview && !overview.connected ? (
              <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
                {overview.message}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <MetricCard
                  icon={leafOutline}
                  title="Kebun & Blok"
                  value={metrics ? `${metrics.orchardCount} / ${metrics.blockCount}` : '0 / 0'}
                  subtitle="Data aktual PostgreSQL"
                />
                <MetricCard
                  icon={cubeOutline}
                  title="Stok & Peringatan"
                  value={metrics ? `${metrics.inventoryCount} (${metrics.lowStockCount} rendah)` : '0'}
                  subtitle="Pupuk & pestisida"
                />
                <MetricCard
                  icon={timeOutline}
                  title="Menunggu Persetujuan"
                  value={metrics ? String(metrics.pendingApprovalCount) : '0'}
                  subtitle="Draft AI / jadwal"
                />
                <MetricCard
                  icon={checkmarkCircleOutline}
                  title="Jadwal Aktif"
                  value={metrics ? String(metrics.activeScheduleCount) : '0'}
                  subtitle="Sudah disetujui pengelola"
                />
              </div>
            )}
          </div>
        )}

        {/* Data Simulasi Terpisah */}
        {simulation && (
          <IonCard className="border-amber-300">
            <IonCardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <IonIcon icon={sparklesOutline} className="text-xl text-amber-600" />
                  <IonCardTitle className="text-base font-bold text-[#102116]">
                    Contoh Perkebunan Jeruk ({simulation.orchard.name})
                  </IonCardTitle>
                </div>
                <span className="tp-badge-simulation">{simulation.label}</span>
              </div>
            </IonCardHeader>
            <IonCardContent className="space-y-4">
              <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                {simulation.disclaimer}
              </p>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                  <p className="text-xs font-bold text-slate-500 uppercase">Blok Jeruk (Simulasi)</p>
                  <ul className="mt-2 space-y-2 text-sm">
                    {simulation.blocks.map((block) => (
                      <li key={block.name} className="border-b border-slate-200 pb-2 last:border-none last:pb-0">
                        <p className="font-semibold text-slate-800">{block.name}</p>
                        <p className="text-xs text-slate-600">
                          {block.areaHa} ha • {block.plantCount} pohon • {block.plantAgeMonths} bulan
                        </p>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                  <p className="text-xs font-bold text-slate-500 uppercase">Stok Bahan (Simulasi)</p>
                  <ul className="mt-2 space-y-2 text-sm">
                    {simulation.inventoryItems.map((item) => (
                      <li key={item.productName} className="border-b border-slate-200 pb-2 last:border-none last:pb-0">
                        <p className="font-semibold text-slate-800">{item.productName}</p>
                        <p className="text-xs text-slate-600">
                          Stok: {item.currentStock} {item.unit} (Min: {item.minimumStock} {item.unit})
                        </p>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                  <p className="text-xs font-bold text-slate-500 uppercase">
                    Alur Persetujuan (Simulasi)
                  </p>
                  <p className="mt-2 text-sm font-semibold text-slate-800">
                    {simulation.pendingApprovalDraft.title}
                  </p>
                  <p className="mt-1 text-xs text-slate-600">
                    {simulation.pendingApprovalDraft.recommendationReason}
                  </p>
                  <div className="mt-2">
                    <IonBadge color="warning">{simulation.pendingApprovalDraft.status}</IonBadge>
                  </div>
                </div>
              </div>
            </IonCardContent>
          </IonCard>
        )}
      </div>
    </MainLayout>
  );
};

const StatusPill: React.FC<{ label: string; active: boolean; detail: string }> = ({
  label,
  active,
  detail,
}) => (
  <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3">
    <IonIcon
      icon={active ? cloudDoneOutline : timeOutline}
      className={`mt-0.5 shrink-0 text-lg ${active ? 'text-[#1b6b3a]' : 'text-amber-600'}`}
    />
    <div>
      <p className="text-xs font-bold text-slate-800">{label}</p>
      <p className="text-xs text-slate-600">{detail}</p>
    </div>
  </div>
);

const MetricCard: React.FC<{
  icon: string;
  title: string;
  value: string;
  subtitle: string;
}> = ({ icon, title, value, subtitle }) => (
  <IonCard>
    <IonCardContent className="p-4">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-slate-500">{title}</span>
        <IonIcon icon={icon} className="text-lg text-[#1b6b3a]" />
      </div>
      <p className="mt-2 text-2xl font-bold text-[#102116]">{value}</p>
      <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>
    </IonCardContent>
  </IonCard>
);

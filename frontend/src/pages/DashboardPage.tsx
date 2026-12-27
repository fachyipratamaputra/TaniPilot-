import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  IonBadge,
  IonCard,
  IonCardContent,
  IonCardHeader,
  IonCardTitle,
  IonIcon,
  IonRefresher,
  IonRefresherContent,
  IonSpinner,
  RefresherEventDetail,
} from '@ionic/react';
import {
  alertCircleOutline,
  arrowForwardOutline,
  calendarOutline,
  cameraOutline,
  checkmarkCircleOutline,
  cubeOutline,
  leafOutline,
  timeOutline,
} from 'ionicons/icons';
import { useNavigate } from 'react-router-dom';
import { toFriendlyAiError } from '../components/ai/aiUiHelpers';
import { useAuth } from '../hooks/useAuth';
import { MainLayout } from '../layouts/MainLayout';
import { apiClient } from '../services/api';
import type {
  Block,
  DashboardOverviewResponse,
  PlantDetection,
  WorkSchedule,
} from '../types';
import { WORK_TYPE_LABELS } from '../utils/labels';

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 11) return 'Selamat pagi';
  if (hour < 15) return 'Selamat siang';
  if (hour < 19) return 'Selamat sore';
  return 'Selamat malam';
}

function getFriendlyScheduleBadge(status: WorkSchedule['status']): {
  label: string;
  color: 'warning' | 'success' | 'medium' | 'danger';
} {
  switch (status) {
    case 'APPROVED':
      return { label: 'Berlangsung / Disetujui', color: 'success' };
    case 'PENDING_APPROVAL':
      return { label: 'Menunggu Persetujuan', color: 'warning' };
    case 'DRAFT':
      return { label: 'Draft Rencana', color: 'warning' };
    case 'COMPLETED':
      return { label: 'Selesai', color: 'success' };
    case 'REJECTED':
      return { label: 'Ditolak', color: 'danger' };
    case 'CANCELLED':
      return { label: 'Dibatalkan', color: 'medium' };
  }
}

export const DashboardPage: React.FC = () => {
  const { accessToken, user } = useAuth();
  const navigate = useNavigate();

  const [overview, setOverview] = useState<DashboardOverviewResponse | null>(null);
  const [blocks, setBlocks] = useState<Block[]>([]);
  const [schedules, setSchedules] = useState<WorkSchedule[]>([]);
  const [detections, setDetections] = useState<PlantDetection[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadWarning, setLoadWarning] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!accessToken) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setLoadWarning(null);
    try {
      const [overviewRes, blocksRes, schedulesRes, detectionsRes] = await Promise.allSettled([
        apiClient.getDashboardOverview(accessToken),
        apiClient.getBlocks(accessToken),
        apiClient.getWorkSchedules(accessToken),
        apiClient.getDetections(accessToken),
      ]);

      let hadFailure = false;

      if (overviewRes.status === 'fulfilled') {
        setOverview(overviewRes.value);
      } else {
        setOverview(null);
        hadFailure = true;
      }

      if (blocksRes.status === 'fulfilled') {
        setBlocks(blocksRes.value);
      } else {
        setBlocks([]);
        hadFailure = true;
      }

      if (schedulesRes.status === 'fulfilled') {
        setSchedules(schedulesRes.value);
      } else {
        setSchedules([]);
        hadFailure = true;
      }

      if (detectionsRes.status === 'fulfilled') {
        setDetections(detectionsRes.value);
      } else {
        setDetections([]);
      }

      if (hadFailure) {
        const firstReason =
          overviewRes.status === 'rejected'
            ? overviewRes.reason
            : blocksRes.status === 'rejected'
              ? blocksRes.reason
              : schedulesRes.status === 'rejected'
                ? schedulesRes.reason
                : 'Gagal memuat sebagian data.';
        setLoadWarning(
          toFriendlyAiError(
            firstReason,
            'Sebagian ringkasan kebun belum dapat dimuat saat ini. Silakan coba muat ulang beberapa saat lagi.',
          ),
        );
      }
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleRefresh = async (event: CustomEvent<RefresherEventDetail>) => {
    await loadData();
    event.detail.complete();
  };

  const metrics = overview?.metrics ?? null;

  const totalPlants = useMemo(() => {
    return blocks.reduce((sum, block) => sum + (block.plantCount ?? 0), 0);
  }, [blocks]);

  const totalAreaHa = useMemo(() => {
    return blocks.reduce((sum, block) => sum + (block.areaHa ?? 0), 0);
  }, [blocks]);

  const upcomingSchedules = useMemo(() => {
    return [...schedules]
      .filter((s) => s.status !== 'CANCELLED' && s.status !== 'REJECTED' && s.status !== 'COMPLETED')
      .sort((a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime())
      .slice(0, 4);
  }, [schedules]);

  const inProgressCounts = useMemo(() => {
    return {
      draft: schedules.filter((s) => s.status === 'DRAFT').length,
      pending: schedules.filter((s) => s.status === 'PENDING_APPROVAL').length,
      approved: schedules.filter((s) => s.status === 'APPROVED').length,
      completed: schedules.filter((s) => s.status === 'COMPLETED').length,
    };
  }, [schedules]);

  const lowStockItems = metrics?.lowStockItems ?? [];
  const recentDetections = detections.slice(0, 3);
  const todayLabel = new Date().toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  return (
    <MainLayout title="Dashboard">
      <IonRefresher slot="fixed" onIonRefresh={handleRefresh}>
        <IonRefresherContent />
      </IonRefresher>

      <div className="mx-auto max-w-6xl space-y-6 pb-10 lg:pb-12">
        {/* Header Sapaan Pengguna */}
        <section className="relative overflow-hidden rounded-2xl border border-emerald-200/70 bg-gradient-to-br from-[#1b6b3a] via-[#227c45] to-[#2e8b57] p-6 text-white shadow-sm">
          <div className="relative z-10 space-y-1.5">
            <p className="text-xs font-medium tracking-wide text-emerald-100">{todayLabel}</p>
            <h1 className="text-2xl font-bold tracking-tight text-white md:text-3xl">
              {getGreeting()}, {user?.fullName ?? 'Pengelola Kebun'}
            </h1>
            <p className="max-w-2xl text-sm text-emerald-50/95">
              Pantau kondisi kebun, persediaan bahan, jadwal perawatan, dan hasil deteksi tanaman Anda dalam satu ruang kerja.
            </p>
          </div>
          <div className="pointer-events-none absolute -top-12 -right-12 h-48 w-48 rounded-full bg-white/10" />
          <div className="pointer-events-none absolute -bottom-16 right-20 h-36 w-36 rounded-full bg-emerald-300/10" />
        </section>

        {/* Peringatan Ramah Jika Data Belum Dapat Dimuat */}
        {loadWarning && (
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
            <IonIcon icon={alertCircleOutline} className="mt-0.5 shrink-0 text-lg" />
            <p>{loadWarning}</p>
          </div>
        )}

        {/* Loading Awal */}
        {loading ? (
          <div className="flex flex-col items-center justify-center gap-2 py-16 text-sm text-slate-500">
            <IonSpinner name="crescent" color="primary" />
            <span>Memuat ringkasan perkebunan Anda...</span>
          </div>
        ) : (
          <>
            {/* Kartu Statistik Utama */}
            <section aria-label="Ringkasan Perkebunan" className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
              <MetricCard
                icon={leafOutline}
                title="Jumlah Kebun"
                value={String(metrics?.orchardCount ?? 0)}
                subtitle={
                  metrics && metrics.orchardCount > 0
                    ? 'Kebun aktif terdaftar'
                    : 'Belum ada data kebun'
                }
                onClick={() => navigate('/orchards')}
              />
              <MetricCard
                icon={calendarOutline}
                title="Blok Perkebunan"
                value={String(metrics?.blockCount ?? blocks.length)}
                subtitle={
                  totalAreaHa > 0
                    ? `Total luas ${totalAreaHa.toLocaleString('id-ID', { maximumFractionDigits: 2 })} ha`
                    : 'Belum ada blok tercatat'
                }
                onClick={() => navigate('/orchards')}
              />
              <MetricCard
                icon={checkmarkCircleOutline}
                title="Jumlah Tanaman"
                value={totalPlants > 0 ? totalPlants.toLocaleString('id-ID') : '0'}
                subtitle={totalPlants > 0 ? 'Populasi pohon tercatat' : 'Belum ada data populasi'}
                onClick={() => navigate('/orchards')}
              />
              <MetricCard
                icon={cubeOutline}
                title="Stok Bahan"
                value={String(metrics?.inventoryCount ?? 0)}
                subtitle={
                  metrics && metrics.lowStockCount > 0
                    ? `${metrics.lowStockCount} bahan perlu ditambah`
                    : metrics && metrics.inventoryCount > 0
                      ? 'Seluruh stok mencukupi'
                      : 'Belum ada data stok'
                }
                accent={metrics && metrics.lowStockCount > 0 ? 'warning' : 'default'}
                onClick={() => navigate('/inventory')}
              />
            </section>

            {/* Grid Utama 2 Kolom */}
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              {/* Kolom Kiri: Jadwal & Status Pekerjaan */}
              <div className="space-y-5 lg:col-span-7">
                {/* Jadwal Pekerjaan Terdekat */}
                <IonCard className="m-0">
                  <IonCardHeader className="pb-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-[#1b6b3a]">
                          <IonIcon icon={calendarOutline} className="text-base" />
                        </div>
                        <IonCardTitle className="text-base font-bold text-[#102116]">
                          Jadwal Pekerjaan Terdekat
                        </IonCardTitle>
                      </div>
                      <button
                        type="button"
                        onClick={() => navigate('/schedules')}
                        className="inline-flex cursor-pointer items-center gap-1 border-0 bg-transparent text-xs font-semibold text-[#1b6b3a] hover:underline"
                      >
                        Lihat Semua
                        <IonIcon icon={arrowForwardOutline} />
                      </button>
                    </div>
                  </IonCardHeader>
                  <IonCardContent className="pt-1">
                    {upcomingSchedules.length === 0 ? (
                      <EmptyStateBox
                        icon={calendarOutline}
                        title="Belum ada jadwal pekerjaan terdekat"
                        description="Buat atau tinjau draft rencana kerja melalui TaniPilot AI maupun menu Jadwal Kerja."
                      />
                    ) : (
                      <div className="space-y-2.5">
                        {upcomingSchedules.map((item) => {
                          const badge = getFriendlyScheduleBadge(item.status);
                          return (
                            <div
                              key={item.id}
                              className="flex flex-col justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 sm:flex-row sm:items-center"
                            >
                              <div className="min-w-0">
                                <p className="truncate text-sm font-semibold text-[#102116]">
                                  {item.title}
                                </p>
                                <p className="mt-0.5 text-xs text-slate-600">
                                  {WORK_TYPE_LABELS[item.workType]}
                                  {item.block?.name ? ` • ${item.block.name}` : ''} •{' '}
                                  {new Date(item.scheduledAt).toLocaleDateString('id-ID', {
                                    day: 'numeric',
                                    month: 'short',
                                    year: 'numeric',
                                  })}
                                </p>
                              </div>
                              <IonBadge color={badge.color} className="shrink-0 self-start sm:self-center">
                                {badge.label}
                              </IonBadge>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </IonCardContent>
                </IonCard>

                {/* Status Pekerjaan & Aktivitas Kebun */}
                <IonCard className="m-0">
                  <IonCardHeader className="pb-2">
                    <div className="flex items-center gap-2">
                      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-[#1b6b3a]">
                        <IonIcon icon={timeOutline} className="text-base" />
                      </div>
                      <IonCardTitle className="text-base font-bold text-[#102116]">
                        Status Pekerjaan Perkebunan
                      </IonCardTitle>
                    </div>
                  </IonCardHeader>
                  <IonCardContent className="pt-1">
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                      <StatusSummaryTile
                        label="Draft"
                        value={inProgressCounts.draft}
                        tone="amber"
                      />
                      <StatusSummaryTile
                        label="Menunggu"
                        value={inProgressCounts.pending}
                        tone="amber"
                      />
                      <StatusSummaryTile
                        label="Aktif"
                        value={inProgressCounts.approved}
                        tone="emerald"
                      />
                      <StatusSummaryTile
                        label="Selesai"
                        value={inProgressCounts.completed}
                        tone="slate"
                      />
                    </div>
                  </IonCardContent>
                </IonCard>
              </div>

              {/* Kolom Kanan: Stok Bahan & Deteksi Terbaru */}
              <div className="space-y-5 lg:col-span-5">
                {/* Ringkasan Stok Bahan */}
                <IonCard className="m-0">
                  <IonCardHeader className="pb-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-[#1b6b3a]">
                          <IonIcon icon={cubeOutline} className="text-base" />
                        </div>
                        <IonCardTitle className="text-base font-bold text-[#102116]">
                          Ringkasan Stok Bahan
                        </IonCardTitle>
                      </div>
                      <button
                        type="button"
                        onClick={() => navigate('/inventory')}
                        className="inline-flex cursor-pointer items-center gap-1 border-0 bg-transparent text-xs font-semibold text-[#1b6b3a] hover:underline"
                      >
                        Kelola
                        <IonIcon icon={arrowForwardOutline} />
                      </button>
                    </div>
                  </IonCardHeader>
                  <IonCardContent className="pt-1">
                    {!metrics || metrics.inventoryCount === 0 ? (
                      <EmptyStateBox
                        icon={cubeOutline}
                        title="Belum ada data stok bahan"
                        description="Catat stok pupuk dan pestisida Anda untuk memantau ketersediaan bahan secara akurat."
                      />
                    ) : lowStockItems.length === 0 ? (
                      <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-sm text-emerald-900">
                        <IonIcon icon={checkmarkCircleOutline} className="shrink-0 text-xl text-[#1b6b3a]" />
                        <div>
                          <p className="font-semibold">Seluruh stok dalam kondisi aman</p>
                          <p className="text-xs text-emerald-800">
                            {metrics.inventoryCount} jenis bahan tersedia di atas batas minimum.
                          </p>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {lowStockItems.slice(0, 4).map((item) => (
                          <div
                            key={item.id}
                            className="flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs"
                          >
                            <div className="min-w-0">
                              <p className="truncate font-semibold text-[#102116]">
                                {item.productName}
                              </p>
                              <p className="text-slate-600">
                                Minimum: {item.minimumStock} {item.unit}
                              </p>
                            </div>
                            <IonBadge color="warning">
                              {item.currentStock} {item.unit}
                            </IonBadge>
                          </div>
                        ))}
                      </div>
                    )}
                  </IonCardContent>
                </IonCard>

                {/* Deteksi Tanaman Terbaru */}
                <IonCard className="m-0">
                  <IonCardHeader className="pb-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-[#1b6b3a]">
                          <IonIcon icon={cameraOutline} className="text-base" />
                        </div>
                        <IonCardTitle className="text-base font-bold text-[#102116]">
                          Deteksi Tanaman Terbaru
                        </IonCardTitle>
                      </div>
                      <button
                        type="button"
                        onClick={() => navigate('/ai-assistant?tab=detect')}
                        className="inline-flex cursor-pointer items-center gap-1 border-0 bg-transparent text-xs font-semibold text-[#1b6b3a] hover:underline"
                      >
                        Deteksi
                        <IonIcon icon={arrowForwardOutline} />
                      </button>
                    </div>
                  </IonCardHeader>
                  <IonCardContent className="pt-1">
                    {recentDetections.length === 0 ? (
                      <EmptyStateBox
                        icon={cameraOutline}
                        title="Belum ada deteksi tanaman"
                        description="Unggah foto daun atau buah melalui menu TaniPilot AI untuk pemeriksaan visual awal."
                      />
                    ) : (
                      <div className="space-y-2.5">
                        {recentDetections.map((det) => (
                          <button
                            key={det.id}
                            type="button"
                            onClick={() => navigate('/ai-assistant?tab=detect')}
                            className="flex w-full cursor-pointer items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 text-left transition hover:border-[#1b6b3a]/40 hover:bg-emerald-50/40"
                          >
                            {det.signedImageUrl ? (
                              <img
                                src={det.signedImageUrl}
                                alt="Foto deteksi tanaman"
                                className="h-12 w-12 shrink-0 rounded-lg object-cover"
                              />
                            ) : (
                              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-[#1b6b3a]">
                                <IonIcon icon={leafOutline} className="text-xl" />
                              </div>
                            )}
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-semibold text-[#102116]">
                                {det.suspectedIssue || 'Indikasi visual awal'}
                              </p>
                              <p className="truncate text-xs text-slate-500">
                                {det.block?.name ?? 'Foto tanaman'} •{' '}
                                {new Date(det.createdAt).toLocaleDateString('id-ID', {
                                  day: 'numeric',
                                  month: 'short',
                                })}
                              </p>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </IonCardContent>
                </IonCard>
              </div>
            </div>
          </>
        )}
      </div>
    </MainLayout>
  );
};

const MetricCard: React.FC<{
  icon: string;
  title: string;
  value: string;
  subtitle: string;
  accent?: 'default' | 'warning';
  onClick?: () => void;
}> = ({ icon, title, value, subtitle, accent = 'default', onClick }) => (
  <IonCard
    className={`m-0 transition ${onClick ? 'cursor-pointer hover:border-[#1b6b3a]/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1b6b3a]/40' : ''}`}
    role={onClick ? 'button' : undefined}
    tabIndex={onClick ? 0 : undefined}
    onClick={onClick}
    onKeyDown={
      onClick
        ? (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onClick();
            }
          }
        : undefined
    }
  >
    <IonCardContent className="p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-500">{title}</span>
        <div
          className={`flex h-8 w-8 items-center justify-center rounded-lg ${
            accent === 'warning'
              ? 'bg-amber-50 text-amber-600'
              : 'bg-emerald-50 text-[#1b6b3a]'
          }`}
        >
          <IonIcon icon={icon} className="text-base" />
        </div>
      </div>
      <p className="mt-2.5 text-2xl font-bold tracking-tight text-[#102116]">{value}</p>
      <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>
    </IonCardContent>
  </IonCard>
);

const StatusSummaryTile: React.FC<{
  label: string;
  value: number;
  tone: 'amber' | 'emerald' | 'slate';
}> = ({ label, value, tone }) => {
  const toneClasses =
    tone === 'emerald'
      ? 'border-emerald-200 bg-emerald-50/70 text-[#1b6b3a]'
      : tone === 'amber'
        ? 'border-amber-200 bg-amber-50/70 text-amber-800'
        : 'border-slate-200 bg-slate-50 text-slate-700';

  return (
    <div className={`rounded-xl border p-3 text-center ${toneClasses}`}>
      <p className="text-xl font-bold">{value}</p>
      <p className="mt-0.5 text-[11px] font-semibold">{label}</p>
    </div>
  );
};

const EmptyStateBox: React.FC<{
  icon: string;
  title: string;
  description: string;
}> = ({ icon, title, description }) => (
  <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-4 py-6 text-center">
    <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-xl bg-white text-slate-400 shadow-xs">
      <IonIcon icon={icon} className="text-xl" />
    </div>
    <p className="text-sm font-semibold text-slate-700">{title}</p>
    <p className="mt-1 max-w-xs text-xs leading-relaxed text-slate-500">{description}</p>
  </div>
);

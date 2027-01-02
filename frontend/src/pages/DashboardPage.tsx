import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AppIcon } from '../components/common/AppIcon';
import { IonBadge, IonRefresher, IonRefresherContent, IonSpinner, RefresherEventDetail } from '@ionic/react';

import { useNavigate } from 'react-router-dom';
import { toFriendlyAiError } from '../components/ai/aiUiHelpers';
import { WeatherCard } from '../components/common/WeatherCard';
import { useAiChat } from '../hooks/useAiChat';
import { useAuth } from '../hooks/useAuth';
import { MainLayout } from '../layouts/MainLayout';
import { apiClient } from '../services/api';
import type {
  Block,
  DashboardOverviewResponse,
  Orchard,
  PlantDetection,
  WorkSchedule,
} from '../types';
import { CROP_LABELS, WORK_TYPE_LABELS } from '../utils/labels';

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

const MOBILE_SHORTCUTS = [
  { label: 'Stok', path: '/inventory', icon: 'cube-outline' },
  { label: 'Dosis', path: '/dose-rules', icon: 'flask-outline' },
  { label: 'Jadwal', path: '/schedules', icon: 'calendar-outline' },
  { label: 'Setujui', path: '/approvals', icon: 'checkmark-done-circle-outline' },
  { label: 'Realisasi', path: '/realizations', icon: 'clipboard-outline' },
  { label: 'Laporan', path: '/reports', icon: 'analytics-outline' },
];

export const DashboardPage: React.FC = () => {
  const { accessToken, user, isDemo } = useAuth();
  const { weather, userLocation, locationStatus, locationError, requestUserLocation } = useAiChat();
  const navigate = useNavigate();

  const [overview, setOverview] = useState<DashboardOverviewResponse | null>(null);
  const [orchards, setOrchards] = useState<Orchard[]>([]);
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
      const [overviewRes, orchardsRes, blocksRes, schedulesRes, detectionsRes] =
        await Promise.allSettled([
          apiClient.getDashboardOverview(accessToken),
          typeof apiClient.getOrchards === 'function'
            ? apiClient.getOrchards(accessToken)
            : Promise.resolve([] as Orchard[]),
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

      if (orchardsRes.status === 'fulfilled') {
        setOrchards(orchardsRes.value);
      } else {
        setOrchards([]);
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

      <div className="mx-auto max-w-6xl space-y-5">
        {/* Header Sapaan Pengguna */}
        <section className="tp-hero-card relative overflow-hidden p-5 sm:p-6">
          <div className="relative z-10 flex items-start justify-between gap-4">
            <div className="space-y-1">
              <p className="text-xs font-semibold tracking-wide text-[#DCEAD5]">{todayLabel}</p>
              <h1 className="text-2xl font-extrabold tracking-tight text-white md:text-3xl">
                {getGreeting()}, {user?.fullName ?? 'Pengelola Kebun'}
              </h1>
              <p className="max-w-2xl text-xs leading-relaxed text-[#E7F2E2] sm:text-sm">
                Pantau kondisi kebun, cuaca aktual, persediaan bahan, jadwal perawatan, dan hasil deteksi tanaman dalam satu ruang kerja.
              </p>
            </div>
            <button
              type="button"
              aria-label="Profil pengguna"
              onClick={() => navigate('/profile')}
              className="hidden h-12 w-12 shrink-0 cursor-pointer items-center justify-center rounded-2xl border border-white/25 bg-white/15 text-lg font-extrabold text-white backdrop-blur-xs transition hover:bg-white/25 sm:flex"
            >
              {(user?.fullName ?? user?.email ?? 'P').slice(0, 1).toUpperCase()}
            </button>
          </div>
          <div className="pointer-events-none absolute -top-12 -right-12 h-44 w-44 rounded-full bg-[#8BCB65]/15" />
          <div className="pointer-events-none absolute -bottom-16 right-16 h-36 w-36 rounded-full bg-white/8" />
        </section>

        {isDemo && (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950"
          >
            <div className="flex items-start gap-2">
              <AppIcon name="sparkles-outline" className="mt-0.5 shrink-0 text-base text-amber-700" />
              <p className="leading-relaxed">
                <strong>MODE DEMO · DATA DEMO:</strong> Seluruh kebun, stok, jadwal, dan rekomendasi di bawah ini adalah data contoh terpisah dari akun asli. Akun Demo dapat dipakai bersama; perubahan sementara dapat terlihat oleh sesi Demo aktif lainnya.
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/profile')}
              className="shrink-0 cursor-pointer rounded-xl border border-amber-400 bg-white px-3 py-1.5 text-[11px] font-bold text-amber-900 hover:bg-amber-100"
            >
              Kelola Demo
            </button>
          </div>
        )}

        {/* Peringatan Ramah Jika Data Belum Dapat Dimuat */}
        {loadWarning && (
          <div className="flex items-start gap-2.5 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900 sm:text-sm">
            <AppIcon name="alert-circle-outline" className="mt-0.5 shrink-0 text-lg" />
            <p>{loadWarning}</p>
          </div>
        )}

        {/* Pintasan Cepat Mobile */}
        <section
          aria-label="Pintasan Fitur Mobile"
          className="tp-no-scrollbar flex gap-2.5 overflow-x-auto pb-1 lg:hidden"
        >
          {MOBILE_SHORTCUTS.map((item) => (
            <button
              key={item.path}
              type="button"
              onClick={() => navigate(item.path)}
              className="flex shrink-0 cursor-pointer items-center gap-1.5 rounded-2xl border border-[#E5EBE2] bg-white px-3.5 py-2.5 text-xs font-bold text-[#1F2D24] shadow-[0_2px_10px_rgba(21,61,41,0.04)] transition active:scale-95"
            >
              <AppIcon name={item.icon} className="text-base text-[#245B35]" />
              <span>{item.label}</span>
            </button>
          ))}
        </section>

        {loading ? (
          <div className="flex flex-col items-center justify-center gap-2 py-16 text-sm text-[#7C887D]">
            <IonSpinner name="crescent" color="primary" />
            <span>Memuat ringkasan perkebunan Anda...</span>
          </div>
        ) : (
          <>
            {/* Grid Atas: Cuaca + Ringkasan Statistik */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              <div className="lg:col-span-5">
                <WeatherCard
                  accessToken={accessToken}
                  initialWeather={weather}
                  userLocation={userLocation}
                  locationStatus={locationStatus}
                  locationError={locationError}
                  onRequestLocation={requestUserLocation}
                  compact
                />
              </div>

              <section
                aria-label="Ringkasan Perkebunan"
                className="grid grid-cols-2 gap-3 lg:col-span-7"
              >
                <MetricCard
                  icon="leaf-outline"
                  title="Jumlah Kebun"
                  value={String(metrics?.orchardCount ?? orchards.length)}
                  subtitle={
                    (metrics?.orchardCount ?? orchards.length) > 0
                      ? 'Kebun aktif terdaftar'
                      : 'Belum ada data kebun'
                  }
                  onClick={() => navigate('/orchards')}
                />
                <MetricCard
                  icon="calendar-outline"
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
                  icon="checkmark-circle-outline"
                  title="Jumlah Tanaman"
                  value={totalPlants > 0 ? totalPlants.toLocaleString('id-ID') : '0'}
                  subtitle={totalPlants > 0 ? 'Populasi pohon tercatat' : 'Belum ada data populasi'}
                  onClick={() => navigate('/orchards')}
                />
                <MetricCard
                  icon="cube-outline"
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
            </div>

            {/* Kebun Saya (Plantation Cards) */}
            <section aria-label="Daftar Kebun Saya" className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-extrabold text-[#1F2D24]">Kebun Saya</h2>
                  <p className="text-xs text-[#7C887D]">
                    Daftar kebun terdaftar pada akun pengelola Anda
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('/orchards')}
                  className="inline-flex cursor-pointer items-center gap-1 border-0 bg-transparent text-xs font-bold text-[#245B35] hover:underline"
                >
                  <span>Kelola Kebun</span>
                  <AppIcon name="arrow-forward-outline" />
                </button>
              </div>

              {orchards.length === 0 ? (
                <div className="tp-surface-card flex flex-col items-center justify-center p-6 text-center">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EAF4E4] text-[#245B35]">
                    <AppIcon name="leaf-outline" className="text-2xl" />
                  </div>
                  <p className="mt-3 text-sm font-bold text-[#1F2D24]">
                    Belum ada kebun terdaftar
                  </p>
                  <p className="mt-1 max-w-xs text-xs text-[#7C887D]">
                    Tambahkan data kebun pertama Anda untuk memantau blok, jadwal, dan cuaca secara spesifik.
                  </p>
                  <button
                    type="button"
                    onClick={() => navigate('/orchards')}
                    className="mt-4 inline-flex cursor-pointer items-center gap-1.5 rounded-2xl border-0 bg-[#245B35] px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-[#153D29]"
                  >
                    <AppIcon name="add-outline" className="text-base" />
                    <span>Tambah Kebun</span>
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                  {orchards.slice(0, 6).map((orchard) => (
                    <button
                      key={orchard.id}
                      type="button"
                      onClick={() => navigate(`/orchards/${orchard.id}`)}
                      className="tp-surface-card group flex cursor-pointer flex-col overflow-hidden p-0 text-left transition hover:-translate-y-0.5 hover:border-[#245B35]/35"
                    >
                      <div className="relative h-24 w-full overflow-hidden bg-[#153D29]">
                        <picture>
                          <source srcSet="/assets/plantation-hero.webp" type="image/webp" />
                          <img
                            src="/assets/plantation-hero.jpg"
                            alt={orchard.name}
                            loading="lazy"
                            decoding="async"
                            className="h-full w-full object-cover opacity-85 transition duration-300 group-hover:scale-105"
                          />
                        </picture>
                        <div className="absolute inset-0 bg-gradient-to-t from-[#153D29]/85 via-[#153D29]/25 to-transparent" />
                        <span className="absolute top-3 left-3 rounded-full bg-white/92 px-2.5 py-0.5 text-[10px] font-bold text-[#245B35]">
                          {CROP_LABELS[orchard.primaryCrop]}
                        </span>
                        <span className="absolute bottom-2.5 left-3 right-3 truncate text-sm font-extrabold text-white">
                          {orchard.name}
                        </span>
                      </div>
                      <div className="flex flex-1 flex-col justify-between gap-2.5 p-3.5">
                        <div className="flex items-center gap-1.5 text-xs text-[#7C887D]">
                          <AppIcon name="location-outline" className="shrink-0 text-[#245B35]" />
                          <span className="truncate">{orchard.location}</span>
                        </div>
                        <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#F6F8F3] px-3 py-2 text-[11px]">
                          <div>
                            <p className="text-[#7C887D]">Luas</p>
                            <p className="font-bold text-[#1F2D24]">
                              {orchard.totalAreaHa !== null ? `${orchard.totalAreaHa} ha` : '-'}
                            </p>
                          </div>
                          <div>
                            <p className="text-[#7C887D]">Blok</p>
                            <p className="font-bold text-[#1F2D24]">
                              {orchard._count?.blocks ?? 0} blok
                            </p>
                          </div>
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </section>

            {/* Grid Utama 2 Kolom */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              {/* Kolom Kiri */}
              <div className="space-y-4 lg:col-span-7">
                {/* Jadwal Pekerjaan Terdekat */}
                <section className="tp-surface-card p-5">
                  <div className="mb-3.5 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#EAF4E4] text-[#245B35]">
                        <AppIcon name="calendar-outline" className="text-base" />
                      </div>
                      <h2 className="text-base font-extrabold text-[#1F2D24]">
                        Jadwal Pekerjaan Terdekat
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate('/schedules')}
                      className="inline-flex cursor-pointer items-center gap-1 border-0 bg-transparent text-xs font-bold text-[#245B35] hover:underline"
                    >
                      Lihat Semua
                      <AppIcon name="arrow-forward-outline" />
                    </button>
                  </div>

                  {upcomingSchedules.length === 0 ? (
                    <EmptyStateBox
                      icon="calendar-outline"
                      title="Belum ada jadwal pekerjaan terdekat"
                      description="Susun atau tinjau draft rencana kerja melalui ruang asisten maupun menu Jadwal Kerja."
                    />
                  ) : (
                    <div className="space-y-2.5">
                      {upcomingSchedules.map((item) => {
                        const badge = getFriendlyScheduleBadge(item.status);
                        return (
                          <div
                            key={item.id}
                            className="flex flex-col justify-between gap-2 rounded-2xl border border-[#E5EBE2] bg-[#F6F8F3] p-3.5 sm:flex-row sm:items-center"
                          >
                            <div className="min-w-0">
                              <p className="truncate text-sm font-bold text-[#1F2D24]">
                                {item.title}
                              </p>
                              <p className="mt-0.5 text-xs text-[#7C887D]">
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
                </section>

                {/* Status Pekerjaan Perkebunan */}
                <section className="tp-surface-card p-5">
                  <div className="mb-3.5 flex items-center gap-2.5">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#EAF4E4] text-[#245B35]">
                      <AppIcon name="time-outline" className="text-base" />
                    </div>
                    <h2 className="text-base font-extrabold text-[#1F2D24]">
                      Status Pekerjaan Perkebunan
                    </h2>
                  </div>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <StatusSummaryTile label="Draft" value={inProgressCounts.draft} tone="amber" />
                    <StatusSummaryTile label="Menunggu" value={inProgressCounts.pending} tone="amber" />
                    <StatusSummaryTile label="Aktif" value={inProgressCounts.approved} tone="emerald" />
                    <StatusSummaryTile label="Selesai" value={inProgressCounts.completed} tone="slate" />
                  </div>
                </section>
              </div>

              {/* Kolom Kanan */}
              <div className="space-y-4 lg:col-span-5">
                {/* Ringkasan Stok Bahan */}
                <section className="tp-surface-card p-5">
                  <div className="mb-3.5 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#EAF4E4] text-[#245B35]">
                        <AppIcon name="cube-outline" className="text-base" />
                      </div>
                      <h2 className="text-base font-extrabold text-[#1F2D24]">
                        Ringkasan Stok Bahan
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate('/inventory')}
                      className="inline-flex cursor-pointer items-center gap-1 border-0 bg-transparent text-xs font-bold text-[#245B35] hover:underline"
                    >
                      Kelola
                      <AppIcon name="arrow-forward-outline" />
                    </button>
                  </div>

                  {!metrics || metrics.inventoryCount === 0 ? (
                    <EmptyStateBox
                      icon="cube-outline"
                      title="Belum ada data stok bahan"
                      description="Catat stok pupuk dan pestisida Anda untuk memantau ketersediaan bahan secara akurat."
                    />
                  ) : lowStockItems.length === 0 ? (
                    <div className="flex items-center gap-3 rounded-2xl border border-[#C6DFBA] bg-[#EAF4E4] p-3.5 text-sm text-[#153D29]">
                      <AppIcon name="checkmark-circle-outline" className="shrink-0 text-xl text-[#245B35]" />
                      <div>
                        <p className="font-bold">Seluruh stok dalam kondisi aman</p>
                        <p className="text-xs text-[#245B35]">
                          {metrics.inventoryCount} jenis bahan tersedia di atas batas minimum.
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {lowStockItems.slice(0, 4).map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center justify-between gap-2 rounded-2xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-bold text-[#1F2D24]">{item.productName}</p>
                            <p className="text-[#7C887D]">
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
                </section>

                {/* Deteksi Tanaman Terbaru (AI Insights Aktual) */}
                <section className="tp-surface-card p-5">
                  <div className="mb-3.5 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#EAF4E4] text-[#245B35]">
                        <AppIcon name="camera-outline" className="text-base" />
                      </div>
                      <h2 className="text-base font-extrabold text-[#1F2D24]">
                        Deteksi Tanaman Terbaru
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate('/ai-assistant')}
                      className="inline-flex cursor-pointer items-center gap-1 border-0 bg-transparent text-xs font-bold text-[#245B35] hover:underline"
                    >
                      Deteksi
                      <AppIcon name="arrow-forward-outline" />
                    </button>
                  </div>

                  {recentDetections.length === 0 ? (
                    <EmptyStateBox
                      icon="camera-outline"
                      title="Belum ada deteksi tanaman"
                      description="Unggah foto daun atau buah untuk mendapatkan indikasi visual awal tanaman."
                    />
                  ) : (
                    <div className="space-y-2.5">
                      {recentDetections.map((det) => (
                        <button
                          key={det.id}
                          type="button"
                          onClick={() => navigate('/ai-assistant')}
                          className="flex w-full cursor-pointer items-center gap-3 rounded-2xl border border-[#E5EBE2] bg-[#F6F8F3] p-2.5 text-left transition hover:border-[#245B35]/40 hover:bg-[#EAF4E4]/50"
                        >
                          {det.signedImageUrl ? (
                            <img
                              src={det.signedImageUrl}
                              alt="Foto deteksi tanaman"
                              loading="lazy"
                              decoding="async"
                              className="h-12 w-12 shrink-0 rounded-xl object-cover"
                            />
                          ) : (
                            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#EAF4E4] text-[#245B35]">
                              <AppIcon name="leaf-outline" className="text-xl" />
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-bold text-[#1F2D24]">
                              {det.suspectedIssue || 'Indikasi visual awal'}
                            </p>
                            <p className="truncate text-xs text-[#7C887D]">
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
                </section>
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
  <button
    type="button"
    onClick={onClick}
    className={`tp-surface-card flex h-full w-full flex-col justify-between p-4 text-left transition ${
      onClick
        ? 'cursor-pointer hover:-translate-y-0.5 hover:border-[#245B35]/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#245B35]/40'
        : ''
    }`}
  >
    <div className="flex items-center justify-between gap-2">
      <span className="text-xs font-bold text-[#7C887D]">{title}</span>
      <div
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
          accent === 'warning'
            ? 'bg-amber-50 text-amber-600'
            : 'bg-[#EAF4E4] text-[#245B35]'
        }`}
      >
        <AppIcon name={icon} className="text-base" />
      </div>
    </div>
    <div className="mt-3">
      <p className="text-2xl font-extrabold tracking-tight text-[#1F2D24] sm:text-3xl">
        {value}
      </p>
      <p className="mt-0.5 text-[11px] font-medium text-[#7C887D]">{subtitle}</p>
    </div>
  </button>
);

const StatusSummaryTile: React.FC<{
  label: string;
  value: number;
  tone: 'amber' | 'emerald' | 'slate';
}> = ({ label, value, tone }) => {
  const toneClasses =
    tone === 'emerald'
      ? 'border-[#C6DFBA] bg-[#EAF4E4] text-[#245B35]'
      : tone === 'amber'
        ? 'border-amber-200 bg-amber-50/80 text-amber-800'
        : 'border-[#E5EBE2] bg-[#F6F8F3] text-[#1F2D24]';

  return (
    <div className={`rounded-2xl border p-3.5 text-center ${toneClasses}`}>
      <p className="text-2xl font-extrabold leading-none">{value}</p>
      <p className="mt-1.5 text-[11px] font-bold">{label}</p>
    </div>
  );
};

const EmptyStateBox: React.FC<{
  icon: string;
  title: string;
  description: string;
}> = ({ icon, title, description }) => (
  <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#D3DFCE] bg-[#F6F8F3] px-4 py-6 text-center">
    <div className="mb-2 flex h-11 w-11 items-center justify-center rounded-2xl bg-white text-[#7C887D] shadow-xs">
      <AppIcon name={icon} className="text-xl" />
    </div>
    <p className="text-sm font-bold text-[#1F2D24]">{title}</p>
    <p className="mt-1 max-w-xs text-xs leading-relaxed text-[#7C887D]">{description}</p>
  </div>
);

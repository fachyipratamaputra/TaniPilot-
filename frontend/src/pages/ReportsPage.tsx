import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AppIcon } from '../components/common/AppIcon';
import { AgrowanaLogo } from '../components/common/AgrowanaLogo';
import { IonSpinner } from '@ionic/react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { MainLayout } from '../layouts/MainLayout';
import { apiClient } from '../services/api';
import type { AuditLog } from '../services/operationsApi';
import { printCurrentPage } from '../services/androidPrint';
import type {
  Block,
  CursorPage,
  Orchard,
  StockMovement,
  WorkRealizationRecord,
  WorkSchedule,
} from '../types';
import { collectCursorPages, type CursorCollection } from '../utils/cursorPagination';
import {
  CROP_LABELS,
  MOVEMENT_TYPE_LABELS,
  WORK_SCHEDULE_STATUS_LABELS,
  WORK_TYPE_LABELS,
} from '../utils/labels';
import '../styles/report-print.css';

const formatDate = (value: string | null | undefined) => {
  if (!value) return 'Belum tersedia';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleDateString('id-ID');
};

const formatDateTime = (value: string | null | undefined) => {
  if (!value) return 'Belum tersedia';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleString('id-ID');
};

const formatArea = (area: number | null | undefined) =>
  typeof area === 'number' && Number.isFinite(area) ? `${area} ha` : 'Belum tersedia';

function missingData(sourceName: string) {
  return <p className="text-sm text-[#7C887D]">{sourceName} belum tersedia.</p>;
}

async function settleRequest<T>(request: Promise<T>) {
  try {
    return { value: await request } as const;
  } catch (error) {
    return { error } as const;
  }
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Gagal memuat data.';
}

interface PageSourceStatus {
  source: string;
  pagesLoaded: number;
  itemCount: number;
  complete: boolean;
}

interface LoadError {
  source: string;
  message: string;
}

export const ReportsPage: React.FC = () => {
  const { accessToken, isDemo } = useAuth();
  const navigate = useNavigate();
  const [orchards, setOrchards] = useState<Orchard[]>([]);
  const [blocks, setBlocks] = useState<Block[]>([]);
  const [schedules, setSchedules] = useState<WorkSchedule[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [stockMovements, setStockMovements] = useState<StockMovement[]>([]);
  const [realizations, setRealizations] = useState<Record<string, WorkRealizationRecord | null>>({});
  const [loadErrors, setLoadErrors] = useState<LoadError[]>([]);
  const [pageSourceStatuses, setPageSourceStatuses] = useState<PageSourceStatus[]>([]);
  const [reportComplete, setReportComplete] = useState(false);
  const [loading, setLoading] = useState(true);
  const [printing, setPrinting] = useState(false);
  const [printError, setPrintError] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [appliedRange, setAppliedRange] = useState({ fromDate: '', toDate: '' });
  const [generatedAt, setGeneratedAt] = useState(() => new Date());

  const hasUnappliedRangeChange =
    fromDate !== appliedRange.fromDate || toDate !== appliedRange.toDate;

  const loadReport = useCallback(async (range: { fromDate: string; toDate: string }) => {
    if (!accessToken) {
      setOrchards([]);
      setBlocks([]);
      setSchedules([]);
      setAuditLogs([]);
      setStockMovements([]);
      setRealizations({});
      setLoading(false);
      setLoadErrors([{ source: 'Laporan', message: 'Sesi akun belum tersedia.' }]);
      setPageSourceStatuses([]);
      setReportComplete(false);
      return;
    }

    if (range.fromDate && range.toDate && range.fromDate > range.toDate) {
      setLoadErrors([{ source: 'Periode laporan', message: 'Tanggal awal tidak boleh melewati tanggal akhir.' }]);
      setReportComplete(false);
      setLoading(false);
      return;
    }

    setLoading(true);
    setLoadErrors([]);
    setPageSourceStatuses([]);
    setReportComplete(false);
    const errors: LoadError[] = [];
    setAppliedRange(range);

    const query = {
      fromDate: range.fromDate || undefined,
      toDate: range.toDate || undefined,
    };
    const loadPages = <T extends { id: string }>(
      load: (cursor?: string) => Promise<CursorPage<T>>,
    ): Promise<CursorCollection<T>> => collectCursorPages(load);

    const [
      orchardResult,
      blockResult,
      schedulePages,
      realizationPages,
      movementPages,
      auditPages,
    ] = await Promise.all([
      settleRequest(apiClient.getOrchards(accessToken)),
      settleRequest(apiClient.getBlocks(accessToken)),
      loadPages((cursor) => apiClient.getReportSchedulesPage(accessToken, { ...query, cursor })),
      loadPages((cursor) => apiClient.getReportRealizationsPage(accessToken, { ...query, cursor })),
      loadPages((cursor) => apiClient.getReportStockMovementsPage(accessToken, { ...query, cursor })),
      loadPages((cursor) => apiClient.getReportAuditLogsPage(accessToken, { ...query, cursor })),
    ]);

    const orchardData = 'value' in orchardResult ? orchardResult.value : null;
    const blockData = 'value' in blockResult ? blockResult.value : null;
    if ('error' in orchardResult) {
      errors.push({ source: 'Identitas kebun', message: errorMessage(orchardResult.error) });
    }
    if ('error' in blockResult) {
      errors.push({ source: 'Data blok', message: errorMessage(blockResult.error) });
    }

    const pageCollections = [
      ['Jadwal aktivitas', schedulePages],
      ['Realisasi kegiatan', realizationPages],
      ['Mutasi stok', movementPages],
      ['Audit aktivitas', auditPages],
    ] as const;
    for (const [source, collection] of pageCollections) {
      if (!collection.complete) {
        errors.push({
          source,
          message: `${collection.error ?? 'Belum semua halaman berhasil dimuat.'} (${collection.pagesLoaded} halaman, ${collection.items.length} data berhasil dimuat).`,
        });
      }
    }
    setOrchards(orchardData ?? []);
    setBlocks(blockData ?? []);
    setPageSourceStatuses(pageCollections.map(([source, collection]) => ({
      source,
      pagesLoaded: collection.pagesLoaded,
      itemCount: collection.items.length,
      complete: collection.complete,
    })));

    const schedulesById = new Map(schedulePages.items.map((schedule) => [schedule.id, schedule]));
    const realizationData: Record<string, WorkRealizationRecord | null> = {};
    for (const item of realizationPages.items) {
      realizationData[item.realization.workScheduleId] = item.realization;
      if (item.schedule) {
        schedulesById.set(item.schedule.id, item.schedule);
      } else {
        errors.push({
          source: `Realisasi ${item.realization.id}`,
          message: 'Jadwal terkait tidak tersedia; detail aktivitas pada laporan mungkin tidak lengkap.',
        });
      }
    }
    setSchedules([...schedulesById.values()].sort(
      (left, right) => new Date(right.scheduledAt).getTime() - new Date(left.scheduledAt).getTime(),
    ));
    setAuditLogs(auditPages.items);
    setStockMovements(movementPages.items);
    setRealizations(realizationData);
    setLoadErrors(errors);
    setReportComplete(errors.length === 0);
    setGeneratedAt(new Date());
    setLoading(false);
  }, [accessToken]);

  useEffect(() => {
    void loadReport({ fromDate: '', toDate: '' });
  }, [loadReport]);

  const visibleSchedules = schedules;
  const visibleLogs = auditLogs;
  const visibleMovements = stockMovements.filter(
    (movement) => movement.movementType === 'OUT_REALIZATION',
  );
  const nonRealizationMovementCount = stockMovements.length - visibleMovements.length;
  const aiRecommendations = visibleSchedules.filter(
    (schedule) => schedule.generatedByAi && schedule.recommendationReason,
  );
  const periodLabel =
    appliedRange.fromDate || appliedRange.toDate
      ? `${appliedRange.fromDate ? formatDate(appliedRange.fromDate) : 'Awal'} – ${appliedRange.toDate ? formatDate(appliedRange.toDate) : 'Sekarang'} (batas tanggal UTC)`
      : 'Semua data yang tersedia';

  const handlePrint = async () => {
    setPrinting(true);
    setPrintError('');
    try {
      await printCurrentPage('AGROWANA - Laporan Perkebunan');
    } catch (error) {
      setPrintError(
        error instanceof Error ? error.message : 'Fitur cetak tidak dapat dibuka. Silakan coba lagi.',
      );
    } finally {
      setPrinting(false);
    }
  };

  const blocksByOrchard = useMemo(() => {
    const grouped = new Map<string, Block[]>();
    for (const block of blocks) {
      const current = grouped.get(block.orchardId) ?? [];
      current.push(block);
      grouped.set(block.orchardId, current);
    }
    return grouped;
  }, [blocks]);

  return (
    <MainLayout title="Laporan Perkebunan">
      <div className="mx-auto max-w-5xl space-y-5">
        <div className="report-print-hide flex flex-wrap items-center justify-between gap-3">
          <div className="tp-no-scrollbar flex gap-2 overflow-x-auto">
            {[
              ['Jadwal', '/schedules', 'calendar-outline'],
              ['Persetujuan', '/approvals', 'checkmark-done-circle-outline'],
              ['Realisasi', '/realizations', 'clipboard-outline'],
              ['Laporan', '/reports', 'analytics-outline'],
            ].map(([label, path, icon]) => (
              <button
                key={path}
                type="button"
                aria-current={path === '/reports' ? 'page' : undefined}
                onClick={() => navigate(path)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-2xl border px-3.5 py-2 text-xs font-bold ${
                  path === '/reports'
                    ? 'border-[#245B35] bg-[#245B35] text-white'
                    : 'border-[#E5EBE2] bg-white text-[#7C887D]'
                }`}
              >
                <AppIcon name={icon} />
                {label}
              </button>
            ))}
          </div>
          <button
            type="button"
            disabled={loading || printing || !reportComplete}
            onClick={() => void handlePrint()}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#245B35] px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#1b482a] disabled:cursor-not-allowed disabled:opacity-60"
            title={!reportComplete ? 'Cetak aktif setelah semua halaman berhasil dimuat.' : undefined}
          >
            <AppIcon name="print-outline" />
            {printing ? 'Membuka dialog cetak…' : 'Cetak / Simpan PDF'}
          </button>
        </div>

        <div className="report-print-hide flex flex-wrap items-end gap-3 rounded-2xl border border-[#E5EBE2] bg-white p-4">
          <label className="grid gap-1 text-xs font-semibold text-[#59665B]">
            Dari tanggal
            <input
              type="date"
              value={fromDate}
              onChange={(event) => setFromDate(event.target.value)}
              className="rounded-lg border border-[#D9E2D5] px-3 py-2 text-sm text-[#1F2D24]"
            />
          </label>
          <label className="grid gap-1 text-xs font-semibold text-[#59665B]">
            Sampai tanggal
            <input
              type="date"
              value={toDate}
              min={fromDate || undefined}
              onChange={(event) => setToDate(event.target.value)}
              className="rounded-lg border border-[#D9E2D5] px-3 py-2 text-sm text-[#1F2D24]"
            />
          </label>
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadReport({ fromDate, toDate })}
            className="inline-flex items-center gap-2 rounded-lg border border-[#B8CBB0] px-3 py-2 text-sm font-bold text-[#245B35] disabled:opacity-60"
          >
            <AppIcon name="refresh-outline" />
            Terapkan periode
          </button>
          {hasUnappliedRangeChange && (
            <p className="w-full text-xs font-semibold text-amber-800">
              Rentang tanggal berubah. Klik &ldquo;Terapkan periode&rdquo; agar isi laporan dan PDF sesuai filter baru.
            </p>
          )}
        </div>

        {printError && (
          <p role="alert" className="report-print-hide rounded-xl bg-red-50 p-3 text-sm text-red-700">
            {printError}
          </p>
        )}

        {loading ? (
          <div className="report-print-hide flex flex-col items-center gap-2 py-12 text-sm text-[#7C887D]">
            <IonSpinner name="crescent" color="primary" />
            Memuat data laporan…
          </div>
        ) : (
          <main id="agrowana-report-print" className="space-y-5">
            <header className="tp-hero-card flex flex-wrap items-center gap-4 p-5">
              <AgrowanaLogo size="md" surface="light" />
              <div className="min-w-0 flex-1">
                <p className="text-[10px] font-extrabold tracking-[0.2em] text-[#DDEBD6] uppercase">
                  Laporan Perkebunan
                </p>
                <h1 className="mt-1 text-xl font-black text-white">AGROWANA</h1>
                <p className="mt-1 text-xs text-[#E7F2E2]">Periode: {periodLabel}</p>
                <p className="text-xs text-[#E7F2E2]">
                  Dibuat: {generatedAt.toLocaleString('id-ID')}
                </p>
                <p className="text-xs text-[#E7F2E2]">
                  Rentang berdasarkan tanggal jadwal, realisasi, audit, dan mutasi stok.
                </p>
                {isDemo && (
                  <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-amber-200 px-3 py-1 text-[11px] font-extrabold text-amber-950">
                    <AppIcon name="sparkles-outline" className="text-xs" />
                    <span>DATA DEMO — Laporan ini dibuat dari akun Mode Demo</span>
                  </p>
                )}
              </div>
            </header>

            <section
              role={reportComplete ? 'status' : 'alert'}
              className={`rounded-2xl border p-4 ${
                reportComplete
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                  : 'border-amber-300 bg-amber-50 text-amber-900'
              }`}
            >
              <h2 className="text-sm font-extrabold">
                {reportComplete ? 'Semua halaman laporan berhasil dimuat' : 'Laporan belum lengkap'}
              </h2>
              <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
                {pageSourceStatuses.map((status) => (
                  <li key={status.source} className={status.complete ? '' : 'font-bold'}>
                    {status.source}: {status.pagesLoaded} halaman, {status.itemCount} data
                    {status.complete ? '' : ' (belum lengkap)'}
                  </li>
                ))}
              </ul>
              {!reportComplete && (
                <div className="report-print-hide mt-2 flex flex-wrap items-center gap-3">
                  <p className="text-xs font-semibold">
                    Cetak / Simpan PDF dinonaktifkan sampai semua sumber laporan berhasil dimuat.
                  </p>
                  <button
                    type="button"
                    onClick={() => void loadReport(appliedRange)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400 bg-white px-3 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-100"
                  >
                    <AppIcon name="refresh-outline" />
                    Muat ulang laporan
                  </button>
                </div>
              )}
            </section>

            {loadErrors.length > 0 && (
              <section className="rounded-2xl border border-amber-300 bg-amber-50 p-4">
                <h2 className="text-sm font-extrabold text-amber-900">
                  {reportComplete ? 'Informasi laporan' : 'Sebagian data belum berhasil dimuat'}
                </h2>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-amber-900">
                  {loadErrors.map((error, index) => (
                    <li key={`${error.source}-${index}`}>
                      <strong>{error.source}:</strong> {error.message}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <section className="report-print-section tp-surface-card space-y-4 p-5">
              <div className="flex items-center gap-2">
                <AppIcon name="leaf-outline" className="text-xl text-[#245B35]" />
                <h2 className="text-base font-extrabold text-[#1F2D24]">Identitas kebun dan blok</h2>
              </div>
              {orchards.length === 0 ? (
                missingData('Identitas kebun')
              ) : (
                <div className="space-y-3">
                  {orchards.map((orchard) => {
                    const orchardBlocks = blocksByOrchard.get(orchard.id) ?? [];
                    return (
                      <article
                        key={orchard.id}
                        className="report-print-entry rounded-2xl border border-[#E5EBE2] bg-[#F8FAF6] p-4"
                      >
                        <div className="grid gap-2 sm:grid-cols-2">
                          <p className="text-sm text-[#1F2D24]">
                            <strong>Nama kebun:</strong> {orchard.name}
                          </p>
                          <p className="text-sm text-[#1F2D24]">
                            <strong>Komoditas utama:</strong>{' '}
                            {CROP_LABELS[orchard.primaryCrop] ?? 'Belum tersedia'}
                          </p>
                          <p className="text-sm text-[#1F2D24]">
                            <strong>Lokasi:</strong> {orchard.location || 'Belum tersedia'}
                          </p>
                          <p className="text-sm text-[#1F2D24]">
                            <strong>Luas kebun:</strong> {formatArea(orchard.totalAreaHa)}
                          </p>
                        </div>
                        <div className="mt-3 border-t border-[#E5EBE2] pt-3">
                          <h3 className="text-xs font-extrabold text-[#1F2D24]">
                            Blok ({orchardBlocks.length || orchard._count?.blocks || 0})
                          </h3>
                          {orchardBlocks.length > 0 ? (
                            <ul className="mt-2 grid gap-2 sm:grid-cols-2">
                              {orchardBlocks.map((block) => (
                                <li
                                  key={block.id}
                                  className="rounded-xl bg-white p-3 text-xs text-[#1F2D24]"
                                >
                                  <strong>{block.name}</strong> · {CROP_LABELS[block.cropType]} ·{' '}
                                  {formatArea(block.areaHa)}
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <p className="mt-1 text-xs text-[#7C887D]">
                              {blocks.length === 0
                                ? 'Data blok belum tersedia.'
                                : 'Belum ada blok pada kebun ini.'}
                            </p>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="report-print-section tp-surface-card space-y-3 p-5">
              <div className="flex items-center gap-2">
                <AppIcon name="water-outline" className="text-xl text-[#245B35]" />
                <h2 className="text-base font-extrabold text-[#1F2D24]">
                  Penyiraman dan pemupukan
                </h2>
              </div>
              <p className="text-sm text-[#59665B]">
                Pencatatan penyiraman belum tersedia sebagai jenis aktivitas terpisah pada data
                aplikasi.
              </p>
              {visibleSchedules.some((item) => item.workType === 'FERTILIZATION') ? (
                <ul className="space-y-2">
                  {visibleSchedules
                    .filter((item) => item.workType === 'FERTILIZATION')
                    .map((item) => (
                      <li
                        key={item.id}
                        className="report-print-entry rounded-xl bg-[#F6F8F3] p-3 text-sm text-[#1F2D24]"
                      >
                        <strong>{item.title}</strong> · {formatDate(item.scheduledAt)} ·{' '}
                        {WORK_SCHEDULE_STATUS_LABELS[item.status]} ·{' '}
                        {item.plannedQuantity ?? 'Jumlah belum tersedia'}{' '}
                        {item.plannedUnit ?? ''}
                      </li>
                    ))}
                </ul>
              ) : (
                missingData('Data kegiatan pemupukan')
              )}
            </section>

            <section className="report-print-section tp-surface-card space-y-3 p-5">
              <div className="flex items-center gap-2">
                <AppIcon name="calendar-outline" className="text-xl text-[#245B35]" />
                <h2 className="text-base font-extrabold text-[#1F2D24]">
                  Riwayat aktivitas dan hasil
                </h2>
              </div>
              {visibleSchedules.length === 0 ? (
                missingData('Riwayat aktivitas pada periode ini')
              ) : (
                <div className="space-y-3">
                  {visibleSchedules.map((schedule) => {
                    const realization = realizations[schedule.id];
                    const block = blocks.find((item) => item.id === schedule.blockId);
                    const orchard = orchards.find((item) => item.id === block?.orchardId);
                    return (
                      <article
                        key={schedule.id}
                        className="report-print-entry rounded-2xl border border-[#E5EBE2] p-4"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <h3 className="text-sm font-extrabold text-[#1F2D24]">
                            {schedule.title}
                          </h3>
                          <span className="rounded-full bg-[#EAF4E4] px-2.5 py-1 text-[10px] font-bold text-[#245B35]">
                            {WORK_SCHEDULE_STATUS_LABELS[schedule.status]}
                          </span>
                        </div>
                        <div className="mt-2 grid gap-1 text-xs text-[#59665B] sm:grid-cols-2">
                          <p>
                            <strong>Jenis:</strong> {WORK_TYPE_LABELS[schedule.workType]}
                          </p>
                          <p>
                            <strong>Tanggal:</strong>{' '}
                            {formatDate(realization?.actualDate ?? schedule.scheduledAt)}
                          </p>
                          <p>
                            <strong>Kebun / blok:</strong>{' '}
                            {orchard?.name ?? 'Kebun belum tersedia'} /{' '}
                            {block?.name ?? schedule.block?.name ?? 'Blok belum tersedia'}
                          </p>
                          <p>
                            <strong>Rencana:</strong> {schedule.plannedQuantity ?? 'Belum tersedia'}{' '}
                            {schedule.plannedUnit ?? ''}
                          </p>
                          {schedule.inventoryItem && (
                            <p>
                              <strong>Bahan:</strong> {schedule.inventoryItem.productName}
                            </p>
                          )}
                          {schedule.doseRule && (
                            <p>
                              <strong>Aturan dosis:</strong> {schedule.doseRule.productName},{' '}
                              {schedule.doseRule.doseAmount} {schedule.doseRule.doseUnit}
                            </p>
                          )}
                        </div>
                        {realization ? (
                          <div className="mt-3 rounded-xl bg-[#F6F8F3] p-3 text-xs text-[#1F2D24]">
                            <p>
                              <strong>Hasil / pemakaian aktual:</strong>{' '}
                              {realization.actualQuantityUsed}{' '}
                              {realization.quantityUnit ?? schedule.plannedUnit ?? ''}
                            </p>
                            <p className="mt-1">
                              <strong>Catatan:</strong>{' '}
                              {realization.observations || realization.notes || 'Belum tersedia.'}
                            </p>
                          </div>
                        ) : (
                          <p className="mt-3 text-xs text-[#7C887D]">
                            Hasil kegiatan atau catatan realisasi belum tersedia.
                          </p>
                        )}
                        {schedule.recommendationReason && (
                          <p className="mt-2 text-xs leading-relaxed text-[#59665B]">
                            <strong>Rekomendasi / alasan:</strong> {schedule.recommendationReason}
                          </p>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="report-print-section tp-surface-card space-y-3 p-5">
              <div className="flex items-center gap-2">
                <AppIcon name="sparkles-outline" className="text-xl text-[#245B35]" />
                <h2 className="text-base font-extrabold text-[#1F2D24]">Rekomendasi AI</h2>
              </div>
              {aiRecommendations.length > 0 ? (
                <ul className="space-y-2">
                  {aiRecommendations.map((schedule) => (
                    <li key={schedule.id} className="rounded-xl bg-[#F6F8F3] p-3 text-sm">
                      <p className="font-bold text-[#1F2D24]">{schedule.title}</p>
                      <p className="mt-1 text-xs leading-relaxed text-[#59665B]">
                        {schedule.recommendationReason}
                      </p>
                    </li>
                  ))}
                </ul>
              ) : (
                missingData('Rekomendasi AI pada periode ini')
              )}
            </section>

            <section className="report-print-section tp-surface-card space-y-3 p-5">
              <div className="flex items-center gap-2">
                <AppIcon name="cube-outline" className="text-xl text-[#245B35]" />
                <h2 className="text-base font-extrabold text-[#1F2D24]">Penggunaan stok</h2>
              </div>
              {nonRealizationMovementCount > 0 && (
                <p className="text-xs text-[#59665B]">
                  Menampilkan {visibleMovements.length} pemakaian realisasi dari {stockMovements.length} total mutasi stok pada periode ini ({nonRealizationMovementCount} mutasi barang masuk/penyesuaian tidak dicantumkan pada tabel pemakaian).
                </p>
              )}
              {visibleMovements.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#D9E2D5] text-[#59665B]">
                        <th className="py-2 pr-3">Tanggal</th>
                        <th className="py-2 pr-3">Bahan</th>
                        <th className="py-2 pr-3">Perubahan</th>
                        <th className="py-2">Saldo setelah</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleMovements.map((movement) => (
                        <tr key={movement.id} className="report-print-entry border-b border-[#E5EBE2]">
                          <td className="py-2 pr-3">{formatDate(movement.createdAt)}</td>
                          <td className="py-2 pr-3">
                            {movement.item?.productName ?? 'Nama bahan belum tersedia'}
                          </td>
                          <td className="py-2 pr-3">
                            {MOVEMENT_TYPE_LABELS[movement.movementType]} ·{' '}
                            {movement.quantityChange}{' '}
                            {movement.item?.unit ?? ''}
                          </td>
                          <td className="py-2">
                            {movement.balanceAfter} {movement.item?.unit ?? ''}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                missingData('Riwayat pemakaian stok')
              )}
            </section>

            <section className="report-print-section tp-surface-card space-y-3 p-5">
              <div className="flex items-center gap-2">
                <AppIcon name="document-text-outline" className="text-xl text-[#245B35]" />
                <h2 className="text-base font-extrabold text-[#1F2D24]">Riwayat pencatatan</h2>
              </div>
              {visibleLogs.length > 0 ? (
                <ul className="divide-y divide-[#E5EBE2]">
                  {visibleLogs.map((log) => (
                    <li
                      key={log.id}
                      className="report-print-entry flex flex-wrap justify-between gap-2 py-2 text-xs"
                    >
                      <span className="font-semibold text-[#1F2D24]">{log.action}</span>
                      <span className="text-[#7C887D]">
                        {log.actorType} · {formatDateTime(log.createdAt)}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                missingData('Riwayat pencatatan akun')
              )}
            </section>
          </main>
        )}
      </div>
    </MainLayout>
  );
};

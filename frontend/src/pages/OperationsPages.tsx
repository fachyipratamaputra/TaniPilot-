import React, { useCallback, useEffect, useState } from 'react';
import { AppIcon } from '../components/common/AppIcon';
import { IonBadge, IonButton, IonInput, IonSpinner, IonText, IonTextarea } from '@ionic/react';

import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { MainLayout } from '../layouts/MainLayout';
import { AuditLog, callApi, listSchedules } from '../services/operationsApi';
import type { WorkSchedule, WorkScheduleStatus } from '../types';

const STATUS_LABELS: Record<WorkScheduleStatus, string> = {
  DRAFT: 'Draf',
  PENDING_APPROVAL: 'Menunggu persetujuan',
  APPROVED: 'Disetujui',
  REJECTED: 'Ditolak',
  COMPLETED: 'Selesai',
  CANCELLED: 'Dibatalkan',
};

const STATUS_COLORS: Record<WorkScheduleStatus, string> = {
  DRAFT: 'medium',
  PENDING_APPROVAL: 'warning',
  APPROVED: 'success',
  REJECTED: 'danger',
  COMPLETED: 'primary',
  CANCELLED: 'dark',
};

const ACTIVITY_TABS = [
  { label: 'Jadwal', path: '/schedules', icon: 'calendar-outline' },
  { label: 'Persetujuan', path: '/approvals', icon: 'checkmark-done-circle-outline' },
  { label: 'Realisasi', path: '/realizations', icon: 'clipboard-outline' },
  { label: 'Laporan', path: '/reports', icon: 'analytics-outline' },
];

const formatDateTime = (value: string) => {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleString('id-ID');
};

function useSchedules() {
  const { accessToken } = useAuth();
  const [items, setItems] = useState<WorkSchedule[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    if (!accessToken) {
      setItems([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      setItems(await listSchedules(accessToken));
    } catch (e) {
      setError((e as Error).message || 'Gagal memuat jadwal pekerjaan.');
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    void load();
  }, [load]);

  const act = async (path: string, method: string, body?: unknown, successMessage?: string) => {
    if (!accessToken) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await callApi(accessToken, path, method, body);
      if (successMessage) {
        setNotice(successMessage);
      }
      await load();
    } catch (e) {
      setError((e as Error).message || 'Permintaan gagal diproses.');
    } finally {
      setBusy(false);
    }
  };

  return { items, loading, busy, error, notice, act, reload: load, accessToken };
}

type State = ReturnType<typeof useSchedules>;

const ActivitySubNav: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();

  return (
    <div
      role="tablist"
      aria-label="Navigasi Aktivitas Operasional"
      className="tp-no-scrollbar flex gap-2 overflow-x-auto pb-1"
    >
      {ACTIVITY_TABS.map((tab) => {
        const active = location.pathname === tab.path;
        return (
          <button
            key={tab.path}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => navigate(tab.path)}
            className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-2xl border px-3.5 py-2 text-xs font-bold transition ${
              active
                ? 'border-[#245B35] bg-[#245B35] text-white shadow-xs'
                : 'border-[#E5EBE2] bg-white text-[#7C887D] hover:text-[#1F2D24]'
            }`}
          >
            <AppIcon name={tab.icon} className="text-sm" />
            <span>{tab.label}</span>
          </button>
        );
      })}
    </div>
  );
};

const List: React.FC<{
  title: string;
  subtitle?: string;
  emptyMessage: string;
  state: State;
  show: WorkScheduleStatus[];
  actions?: (item: WorkSchedule) => React.ReactNode;
  children?: React.ReactNode;
}> = ({ title, subtitle, emptyMessage, state, show, actions, children }) => {
  const rows = state.items.filter((item) => show.includes(item.status));
  return (
    <MainLayout title={title}>
      <div className="mx-auto max-w-4xl space-y-4">
        <ActivitySubNav />

        <div className="tp-hero-card flex flex-wrap items-center justify-between gap-3 p-5">
          <div>
            <h1 className="text-xl font-extrabold text-white">{title}</h1>
            {subtitle && <p className="mt-1 text-xs leading-relaxed text-[#E7F2E2] sm:text-sm">{subtitle}</p>}
          </div>
          <IonButton
            color="tertiary"
            size="small"
            disabled={state.loading || state.busy}
            onClick={() => void state.reload()}
          >
            <AppIcon slot="start" name="refresh-outline" />
            Muat ulang
          </IonButton>
        </div>

        {state.error && (
          <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-700">
            <div className="flex min-w-0 flex-1 items-start gap-2">
              <AppIcon name="alert-circle-outline" className="mt-0.5 shrink-0 text-lg" />
              <IonText color="danger">{state.error}</IonText>
            </div>
            <IonButton
              size="small"
              color="danger"
              fill="outline"
              disabled={state.loading || state.busy}
              onClick={() => void state.reload()}
            >
              <AppIcon slot="start" name="refresh-outline" />
              Coba Lagi
            </IonButton>
          </div>
        )}

        {state.notice && (
          <div className="rounded-2xl border border-[#C6DFBA] bg-[#EAF4E4] p-3.5 text-sm font-medium text-[#153D29]">
            {state.notice}
          </div>
        )}

        {state.loading && (
          <div className="flex flex-col items-center justify-center gap-2 py-12 text-xs text-[#7C887D]">
            <IonSpinner name="crescent" color="primary" />
            <span>Memuat data aktivitas...</span>
          </div>
        )}

        {!state.loading && !state.error && rows.length === 0 && (
          <div className="tp-surface-card p-10 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EAF4E4] text-[#245B35]">
              <AppIcon name="calendar-outline" className="text-2xl" />
            </div>
            <p className="mt-3 text-sm font-bold text-[#1F2D24]">{emptyMessage}</p>
          </div>
        )}

        {!state.loading &&
          rows.map((item) => (
            <article key={item.id} className="tp-surface-card space-y-2.5 p-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <h2 className="text-base font-extrabold text-[#1F2D24]">{item.title}</h2>
                <IonBadge color={STATUS_COLORS[item.status]}>
                  {STATUS_LABELS[item.status]}
                </IonBadge>
              </div>
              <p className="text-xs font-medium text-[#7C887D]">
                {formatDateTime(item.scheduledAt)}
                {item.block?.name ? ` • ${item.block.name}` : ''}
              </p>
              {item.inventoryItem && (
                <div className="rounded-2xl bg-[#F6F8F3] px-3.5 py-2.5 text-xs text-[#1F2D24]">
                  Bahan: <span className="font-bold">{item.inventoryItem.productName}</span> •
                  Rencana <strong>{item.plannedQuantity ?? '-'}</strong>{' '}
                  {item.plannedUnit ?? item.inventoryItem.unit} • Stok{' '}
                  <strong>{item.inventoryItem.currentStock}</strong> {item.inventoryItem.unit}
                </div>
              )}
              {item.recommendationReason && (
                <p className="text-xs leading-relaxed text-[#1F2D24]">
                  <span className="font-bold text-[#7C887D]">Alasan: </span>
                  {item.recommendationReason}
                </p>
              )}
              {item.limitations && (
                <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  Keterbatasan: {item.limitations}
                </p>
              )}
              {item.doseRule && (
                <p className="text-xs text-[#7C887D]">
                  Aturan dosis: <strong className="text-[#1F2D24]">{item.doseRule.productName}</strong>,{' '}
                  {item.doseRule.doseAmount} {item.doseRule.doseUnit}
                </p>
              )}
              {actions && <div className="pt-2">{actions(item)}</div>}
            </article>
          ))}

        {children}
      </div>
    </MainLayout>
  );
};

export const SchedulesPage: React.FC = () => (
  <List
    title="Jadwal Pekerjaan"
    subtitle="Pantau seluruh jadwal dan draft pekerjaan kebun Anda."
    emptyMessage="Belum ada jadwal atau draft pekerjaan."
    state={useSchedules()}
    show={['DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'COMPLETED', 'CANCELLED']}
  />
);

export const ApprovalsPage: React.FC = () => {
  const state = useSchedules();
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [decisionNotes, setDecisionNotes] = useState<Record<string, string>>({});

  const submitDecision = (id: string, action: 'submit' | 'approve' | 'reject') => {
    const note = decisionNotes[id]?.trim();
    const body = action === 'submit' ? {} : note ? { notes: note } : {};
    const messages: Record<typeof action, string> = {
      submit: 'Rencana diajukan untuk persetujuan.',
      approve: 'Rencana disetujui. Stok belum dikurangi hingga realisasi dikonfirmasi.',
      reject: 'Rencana ditolak. Stok tidak berubah.',
    };
    return state.act(`/approvals/${id}/${action}`, 'POST', body, messages[action]);
  };

  return (
    <List
      title="Persetujuan Rencana"
      subtitle="Tinjau, revisi, ajukan, setujui, atau tolak rencana kerja. Persetujuan tidak mengurangi stok."
      emptyMessage="Tidak ada rencana yang menunggu tinjauan atau persetujuan."
      state={state}
      show={['DRAFT', 'PENDING_APPROVAL', 'APPROVED']}
      actions={(item) => (
        <div className="space-y-3 border-t border-[#E5EBE2] pt-3">
          {item.inventoryItem && (
            <div className="flex flex-wrap items-end gap-2">
              <IonInput
                type="number"
                fill="outline"
                label="Ubah jumlah rencana"
                labelPlacement="stacked"
                className="max-w-xs"
                value={quantities[item.id] ?? ''}
                onIonInput={(e) =>
                  setQuantities({ ...quantities, [item.id]: String(e.detail.value ?? '') })
                }
              />
              <IonButton
                fill="outline"
                size="small"
                disabled={state.busy || !(Number(quantities[item.id]) > 0)}
                onClick={() =>
                  void state.act(
                    `/approvals/${item.id}`,
                    'PATCH',
                    { plannedQuantity: Number(quantities[item.id]) },
                    'Perubahan rencana disimpan sebagai Draf. Ajukan kembali untuk persetujuan.',
                  )
                }
              >
                Simpan perubahan
              </IonButton>
            </div>
          )}

          {item.status === 'PENDING_APPROVAL' && (
            <IonTextarea
              fill="outline"
              label="Catatan keputusan (opsional)"
              labelPlacement="stacked"
              rows={2}
              value={decisionNotes[item.id] ?? ''}
              onIonInput={(e) =>
                setDecisionNotes({ ...decisionNotes, [item.id]: String(e.detail.value ?? '') })
              }
            />
          )}

          <div className="flex flex-wrap gap-2">
            {item.status === 'DRAFT' && (
              <IonButton size="small" disabled={state.busy} onClick={() => void submitDecision(item.id, 'submit')}>
                Ajukan
              </IonButton>
            )}
            {item.status === 'PENDING_APPROVAL' && (
              <>
                <IonButton
                  size="small"
                  color="success"
                  disabled={state.busy}
                  onClick={() => void submitDecision(item.id, 'approve')}
                >
                  Setujui
                </IonButton>
                <IonButton
                  size="small"
                  color="danger"
                  disabled={state.busy}
                  onClick={() => void submitDecision(item.id, 'reject')}
                >
                  Tolak
                </IonButton>
              </>
            )}
          </div>
        </div>
      )}
    />
  );
};

export const RealizationsPage: React.FC = () => {
  const state = useSchedules();
  const [used, setUsed] = useState<Record<string, string>>({});
  const [observations, setObservations] = useState<Record<string, string>>({});

  return (
    <List
      title="Realisasi Pekerjaan"
      subtitle="Konfirmasi pelaksanaan lapangan dan pemakaian aktual sebelum stok inventaris dikurangi."
      emptyMessage="Belum ada jadwal berstatus Disetujui yang siap direalisasikan."
      state={state}
      show={['APPROVED']}
      actions={(item) => {
        const value = used[item.id] ?? String(item.plannedQuantity ?? 0);
        const unit = item.inventoryItem?.unit ?? item.plannedUnit ?? undefined;
        const obs = observations[item.id]?.trim();
        return (
          <div className="space-y-3 border-t border-[#E5EBE2] pt-3">
            <IonInput
              type="number"
              fill="outline"
              label={`Pemakaian aktual${unit ? ` (${unit})` : ''}`}
              labelPlacement="stacked"
              className="max-w-xs"
              value={value}
              onIonInput={(e) => setUsed({ ...used, [item.id]: String(e.detail.value ?? '') })}
            />
            <IonTextarea
              fill="outline"
              label="Catatan pengamatan lapangan (opsional)"
              labelPlacement="stacked"
              rows={2}
              value={observations[item.id] ?? ''}
              onIonInput={(e) =>
                setObservations({ ...observations, [item.id]: String(e.detail.value ?? '') })
              }
            />
            <IonButton
              size="small"
              disabled={state.busy || value === '' || Number(value) < 0}
              onClick={() =>
                void state.act(
                  `/realizations/${item.id}`,
                  'POST',
                  {
                    idempotencyKey: `realisasi-${item.id}`,
                    actualDate: new Date().toISOString(),
                    actualQuantityUsed: Number(value),
                    ...(unit ? { quantityUnit: unit } : {}),
                    ...(obs ? { observations: obs } : {}),
                  },
                  'Realisasi berhasil dikonfirmasi dan stok diperbarui secara transaksional.',
                )
              }
            >
              Konfirmasi pelaksanaan
            </IonButton>
          </div>
        );
      }}
    />
  );
};

export const ReportsPage: React.FC = () => {
  const state = useSchedules();
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [logsLoading, setLogsLoading] = useState(true);
  const [logsError, setLogsError] = useState('');

  const loadLogs = useCallback(async () => {
    if (!state.accessToken) {
      setLogs([]);
      setLogsLoading(false);
      return;
    }
    setLogsLoading(true);
    setLogsError('');
    try {
      setLogs(await callApi<AuditLog[]>(state.accessToken, '/reports/audit-logs'));
    } catch (e) {
      setLogsError((e as Error).message || 'Gagal memuat riwayat aktivitas.');
      setLogs([]);
    } finally {
      setLogsLoading(false);
    }
  }, [state.accessToken]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  return (
    <List
      title="Laporan Perkebunan"
      subtitle="Rekap pekerjaan selesai dan riwayat audit aktivitas akun Anda."
      emptyMessage="Belum ada pekerjaan berstatus Selesai."
      state={state}
      show={['COMPLETED']}
    >
      <section className="tp-surface-card space-y-3 p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-extrabold text-[#1F2D24]">Riwayat aktivitas</h2>
          <IonButton
            fill="clear"
            size="small"
            disabled={logsLoading}
            onClick={() => void loadLogs()}
          >
            <AppIcon slot="start" name="refresh-outline" />
            Segarkan
          </IonButton>
        </div>

        {logsLoading && (
          <div className="flex justify-center py-4">
            <IonSpinner name="dots" color="primary" />
          </div>
        )}

        {!logsLoading && logsError && (
          <IonText color="danger" className="text-sm">
            {logsError}
          </IonText>
        )}

        {!logsLoading && !logsError && logs.length === 0 && (
          <p className="text-sm text-[#7C887D]">Belum ada catatan aktivitas.</p>
        )}

        {!logsLoading && !logsError && logs.length > 0 && (
          <div className="divide-y divide-[#E5EBE2]">
            {logs.map((log) => (
              <div
                key={log.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm"
              >
                <span className="font-semibold text-[#1F2D24]">{log.action}</span>
                <span className="text-xs text-[#7C887D]">
                  {log.actorType} • {formatDateTime(log.createdAt)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </List>
  );
};

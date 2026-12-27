import React, { useCallback, useEffect, useState } from 'react';
import {
  IonBadge,
  IonButton,
  IonCard,
  IonCardContent,
  IonIcon,
  IonInput,
  IonSpinner,
  IonText,
  IonTextarea,
} from '@ionic/react';
import { alertCircleOutline, refreshOutline } from 'ionicons/icons';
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
      <div className="mx-auto max-w-4xl space-y-4 pb-8">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-xl font-bold text-slate-800">{title}</h1>
            {subtitle && <p className="text-sm text-slate-500">{subtitle}</p>}
          </div>
          <IonButton
            fill="outline"
            size="small"
            disabled={state.loading || state.busy}
            onClick={() => void state.reload()}
          >
            <IonIcon slot="start" icon={refreshOutline} />
            Muat ulang
          </IonButton>
        </div>

        {state.error && (
          <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            <IonIcon icon={alertCircleOutline} className="mt-0.5 shrink-0 text-lg" />
            <IonText color="danger">{state.error}</IonText>
          </div>
        )}

        {state.notice && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
            {state.notice}
          </div>
        )}

        {state.loading && (
          <div className="flex items-center justify-center py-10">
            <IonSpinner name="crescent" />
          </div>
        )}

        {!state.loading && !state.error && rows.length === 0 && (
          <IonCard className="m-0 rounded-2xl border border-slate-200 shadow-none">
            <IonCardContent className="py-8 text-center text-sm text-slate-500">
              {emptyMessage}
            </IonCardContent>
          </IonCard>
        )}

        {!state.loading &&
          rows.map((item) => (
            <IonCard key={item.id} className="m-0 rounded-2xl border border-slate-200 shadow-sm">
              <IonCardContent className="space-y-2">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <h2 className="text-base font-semibold text-slate-800">{item.title}</h2>
                  <IonBadge color={STATUS_COLORS[item.status]}>
                    {STATUS_LABELS[item.status]}
                  </IonBadge>
                </div>
                <p className="text-xs text-slate-500">
                  {formatDateTime(item.scheduledAt)}
                  {item.block?.name ? ` · ${item.block.name}` : ''}
                </p>
                {item.inventoryItem && (
                  <p className="text-sm text-slate-700">
                    Bahan: <span className="font-medium">{item.inventoryItem.productName}</span> ·
                    Rencana {item.plannedQuantity ?? '-'} {item.plannedUnit ?? item.inventoryItem.unit}{' '}
                    · Stok {item.inventoryItem.currentStock} {item.inventoryItem.unit}
                  </p>
                )}
                {item.recommendationReason && (
                  <p className="text-sm text-slate-600">Alasan: {item.recommendationReason}</p>
                )}
                {item.limitations && (
                  <p className="text-xs text-amber-700">Keterbatasan: {item.limitations}</p>
                )}
                {item.doseRule && (
                  <p className="text-xs text-slate-500">
                    Aturan dosis: {item.doseRule.productName}, {item.doseRule.doseAmount}{' '}
                    {item.doseRule.doseUnit}
                  </p>
                )}
                {actions && <div className="pt-2">{actions(item)}</div>}
              </IonCardContent>
            </IonCard>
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
        <div className="space-y-2 border-t border-slate-100 pt-3">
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
          <div className="space-y-2 border-t border-slate-100 pt-3">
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
      <IonCard className="m-0 rounded-2xl border border-slate-200 shadow-sm">
        <IonCardContent className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-slate-800">Riwayat aktivitas</h2>
            <IonButton
              fill="clear"
              size="small"
              disabled={logsLoading}
              onClick={() => void loadLogs()}
            >
              <IonIcon slot="start" icon={refreshOutline} />
              Segarkan
            </IonButton>
          </div>

          {logsLoading && (
            <div className="flex justify-center py-4">
              <IonSpinner name="dots" />
            </div>
          )}

          {!logsLoading && logsError && (
            <IonText color="danger" className="text-sm">
              {logsError}
            </IonText>
          )}

          {!logsLoading && !logsError && logs.length === 0 && (
            <p className="text-sm text-slate-500">Belum ada catatan aktivitas.</p>
          )}

          {!logsLoading && !logsError && logs.length > 0 && (
            <div className="divide-y divide-slate-100">
              {logs.map((log) => (
                <div key={log.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                  <span className="font-medium text-slate-700">{log.action}</span>
                  <span className="text-xs text-slate-500">
                    {log.actorType} · {formatDateTime(log.createdAt)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </IonCardContent>
      </IonCard>
    </List>
  );
};

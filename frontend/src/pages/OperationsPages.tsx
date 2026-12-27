import React, { useCallback, useEffect, useState } from 'react';
import { IonButton, IonCard, IonCardContent, IonInput, IonSpinner, IonText } from '@ionic/react';
import { useAuth } from '../hooks/useAuth';
import { MainLayout } from '../layouts/MainLayout';
import { AuditLog, callApi, listSchedules } from '../services/operationsApi';
import type { WorkSchedule, WorkScheduleStatus } from '../types';

const STATUS: Record<string, string> = {
  DRAFT: 'Draf',
  PENDING_APPROVAL: 'Menunggu persetujuan',
  APPROVED: 'Disetujui',
  REJECTED: 'Ditolak',
  COMPLETED: 'Selesai',
  CANCELLED: 'Dibatalkan',
};
const date = (value: string) => new Date(value).toLocaleString('id-ID');

function useSchedules() {
  const { accessToken } = useAuth();
  const [items, setItems] = useState<WorkSchedule[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!accessToken) return;
    try {
      setItems(await listSchedules(accessToken));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [accessToken]);
  useEffect(() => void load(), [load]);

  const act = async (path: string, method: string, body?: unknown) => {
    if (!accessToken) return;
    setBusy(true);
    setError('');
    try {
      await callApi(accessToken, path, method, body);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return { items, loading, busy, error, act, accessToken };
}

type State = ReturnType<typeof useSchedules>;

const List: React.FC<{
  title: string;
  state: State;
  show: WorkScheduleStatus[];
  actions?: (item: WorkSchedule) => React.ReactNode;
  children?: React.ReactNode;
}> = ({ title, state, show, actions, children }) => {
  const rows = state.items.filter((item) => show.includes(item.status));
  return (
    <MainLayout title={title}>
      {state.error && <IonText color="danger">{state.error}</IonText>}
      {state.loading && <IonSpinner />}
      {!state.loading && rows.length === 0 && <p>Belum ada data.</p>}
      {rows.map((item) => (
        <IonCard key={item.id}>
          <IonCardContent>
            <h2>{item.title}</h2>
            <p>
              {STATUS[item.status]} · {date(item.scheduledAt)} · {item.block?.name}
            </p>
            {item.inventoryItem && (
              <p>
                Bahan: {item.inventoryItem.productName}, rencana {item.plannedQuantity ?? '-'}{' '}
                {item.plannedUnit}, stok {item.inventoryItem.currentStock} {item.inventoryItem.unit}
              </p>
            )}
            {item.recommendationReason && <p>Alasan: {item.recommendationReason}</p>}
            {item.limitations && <p>Keterbatasan: {item.limitations}</p>}
            {item.doseRule && (
              <p>
                Aturan dosis: {item.doseRule.productName}, {item.doseRule.doseAmount}{' '}
                {item.doseRule.doseUnit}
              </p>
            )}
            {actions?.(item)}
          </IonCardContent>
        </IonCard>
      ))}
      {children}
    </MainLayout>
  );
};

export const SchedulesPage: React.FC = () => (
  <List
    title="Jadwal Pekerjaan"
    state={useSchedules()}
    show={['DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'COMPLETED', 'CANCELLED']}
  />
);

export const ApprovalsPage: React.FC = () => {
  const state = useSchedules();
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const post = (id: string, action: string) => state.act(`/approvals/${id}/${action}`, 'POST', {});

  return (
    <List
      title="Persetujuan Rencana"
      state={state}
      show={['DRAFT', 'PENDING_APPROVAL', 'APPROVED']}
      actions={(item) => (
        <>
          {item.inventoryItem && (
            <>
              <IonInput
                type="number"
                label="Ubah jumlah"
                value={quantities[item.id] ?? ''}
                onIonInput={(e) =>
                  setQuantities({ ...quantities, [item.id]: String(e.detail.value ?? '') })
                }
              />
              <IonButton
                fill="outline"
                disabled={state.busy || !(Number(quantities[item.id]) > 0)}
                onClick={() =>
                  state.act(`/approvals/${item.id}`, 'PATCH', {
                    plannedQuantity: Number(quantities[item.id]),
                  })
                }
              >
                Simpan perubahan
              </IonButton>
            </>
          )}
          {item.status === 'DRAFT' && (
            <IonButton disabled={state.busy} onClick={() => post(item.id, 'submit')}>
              Ajukan
            </IonButton>
          )}
          {item.status === 'PENDING_APPROVAL' && (
            <>
              <IonButton disabled={state.busy} onClick={() => post(item.id, 'approve')}>
                Setujui
              </IonButton>
              <IonButton
                color="danger"
                disabled={state.busy}
                onClick={() => post(item.id, 'reject')}
              >
                Tolak
              </IonButton>
            </>
          )}
        </>
      )}
    />
  );
};

export const RealizationsPage: React.FC = () => {
  const state = useSchedules();
  const [used, setUsed] = useState<Record<string, string>>({});
  return (
    <List
      title="Realisasi Pekerjaan"
      state={state}
      show={['APPROVED']}
      actions={(item) => {
        const value = used[item.id] ?? String(item.plannedQuantity ?? 0);
        return (
          <>
            <IonInput
              type="number"
              label="Pemakaian aktual"
              value={value}
              onIonInput={(e) => setUsed({ ...used, [item.id]: String(e.detail.value ?? '') })}
            />
            <IonButton
              disabled={state.busy || value === '' || Number(value) < 0}
              onClick={() =>
                state.act(`/realizations/${item.id}`, 'POST', {
                  idempotencyKey: `realisasi-${item.id}`,
                  actualDate: new Date().toISOString(),
                  actualQuantityUsed: Number(value),
                })
              }
            >
              Konfirmasi pelaksanaan
            </IonButton>
          </>
        );
      }}
    />
  );
};

export const ReportsPage: React.FC = () => {
  const state = useSchedules();
  const [logs, setLogs] = useState<AuditLog[]>([]);
  useEffect(() => {
    if (!state.accessToken) return;
    callApi<AuditLog[]>(state.accessToken, '/reports/audit-logs')
      .then(setLogs)
      .catch(() => setLogs([]));
  }, [state.accessToken]);

  return (
    <List title="Laporan Perkebunan" state={state} show={['COMPLETED']}>
      <h2>Riwayat aktivitas</h2>
      {logs.map((log) => (
        <p key={log.id}>
          {date(log.createdAt)} · {log.action} · {log.actorType}
        </p>
      ))}
    </List>
  );
};

import type { WorkSchedule } from '../types';

const BASE = (
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim() ||
  'http://localhost:3000/api/v1'
).replace(/\/+$/, '');

export interface AuditLog {
  id: string;
  actorType: string;
  action: string;
  createdAt: string;
}

export async function callApi<T>(token: string, path: string, method = 'GET', body?: unknown) {
  const response = await fetch(`${BASE}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const message = (data as { message?: string | string[] } | null)?.message;
    throw new Error([message ?? 'Permintaan gagal.'].flat().join(', '));
  }
  return data as T;
}

export const listSchedules = (token: string) => callApi<WorkSchedule[]>(token, '/work-schedules');

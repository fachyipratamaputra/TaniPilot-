import type { WorkSchedule } from '../types';
import { API_BASE_URL, fetchApi, parseJsonSafely } from './apiBase';

export interface AuditLog {
  id: string;
  actorType: string;
  action: string;
  createdAt: string;
}

export async function callApi<T>(token: string, path: string, method = 'GET', body?: unknown) {
  const response = await fetchApi(`${API_BASE_URL}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) {
    const raw = await response.text().catch(() => '');
    let message = `Permintaan gagal (${response.status}).`;
    if (raw && !raw.trim().startsWith('<')) {
      try {
        const data = JSON.parse(raw) as { message?: string | string[] };
        if (Array.isArray(data.message)) {
          message = data.message.join(', ');
        } else if (typeof data.message === 'string' && data.message.trim()) {
          message = data.message;
        } else {
          message = raw;
        }
      } catch {
        message = raw;
      }
    }
    throw new Error(message);
  }
  return parseJsonSafely<T>(response);
}

export const listSchedules = (token: string) => callApi<WorkSchedule[]>(token, '/work-schedules');

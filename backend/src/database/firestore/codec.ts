import { createHash, randomUUID } from 'crypto';
import { Timestamp } from 'firebase-admin/firestore';

const JSON_STRING_KEY = '_jsonString';
const MAX_NATIVE_DEPTH = 15;

export const newId = (): string => randomUUID();

/** UUID di PostgreSQL tidak peka huruf besar/kecil, sedangkan ID dokumen Firestore peka. */
export const normalizeId = (id: string): string => id.trim().toLowerCase();

let lastNow = 0;
/** Waktu yang selalu naik dalam satu proses, agar urutan createdAt tidak seri. */
export function now(): Date {
  lastNow = Math.max(Date.now(), lastNow + 1);
  return new Date(lastNow);
}

const hash = (value: string): string => createHash('sha256').update(value).digest('hex');

export const uniqueKeys = {
  userEmail: (email: string) => `user_email_${hash(email)}`,
  realizationSchedule: (scheduleId: string) => `realization_schedule_${normalizeId(scheduleId)}`,
  realizationIdempotency: (key: string) => `realization_idempotency_${hash(key)}`,
  movementRealization: (realizationId: string) =>
    `movement_realization_${normalizeId(realizationId)}`,
};

function fitsNativeFirestore(value: unknown, depth: number, insideArray: boolean): boolean {
  if (depth > MAX_NATIVE_DEPTH) return false;
  if (Array.isArray(value)) {
    return !insideArray && value.every((v) => fitsNativeFirestore(v, depth + 1, true));
  }
  if (value && typeof value === 'object') {
    return Object.entries(value).every(
      ([key, v]) =>
        key !== '' &&
        key !== JSON_STRING_KEY &&
        !/^__.*__$/.test(key) &&
        fitsNativeFirestore(v, depth + 1, false),
    );
  }
  return true;
}

/**
 * Setara penyimpanan kolom jsonb: Date menjadi string ISO dan undefined dibuang.
 * Bentuk yang ditolak Firestore (array bersarang, nama field terlarang) disimpan sebagai string.
 */
export function encodeJson(value: unknown): unknown {
  if (value === undefined || value === null) return null;
  const plain = JSON.parse(JSON.stringify(value)) as unknown;
  return fitsNativeFirestore(plain, 0, false) ? plain : { [JSON_STRING_KEY]: JSON.stringify(plain) };
}

function decodeValue(value: unknown): unknown {
  if (value instanceof Timestamp) return value.toDate();
  if (value instanceof Date) return value;
  if (Array.isArray(value)) return value.map(decodeValue);
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    if (typeof record[JSON_STRING_KEY] === 'string') {
      return JSON.parse(record[JSON_STRING_KEY] as string);
    }
    return Object.fromEntries(Object.entries(record).map(([k, v]) => [k, decodeValue(v)]));
  }
  return value;
}

export function decodeDoc<T>(data: Record<string, unknown>): T {
  return decodeValue(data) as T;
}

/** Hanya sertakan field yang benar-benar dikirim (undefined = tidak diubah). */
export function definedOnly<T extends object>(patch: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(patch).filter(([, value]) => value !== undefined),
  ) as Partial<T>;
}

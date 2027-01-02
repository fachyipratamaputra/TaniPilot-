import { BadRequestException } from '@nestjs/common';

export const DEFAULT_REPORT_PAGE_SIZE = 50;
export const MAX_REPORT_PAGE_SIZE = 100;

export interface ReportPageQuery {
  fromDate?: Date;
  toDate?: Date;
  cursor?: string;
  limit: number;
}

export interface CursorPage<T> {
  items: T[];
  nextCursor: string | null;
  hasMore: boolean;
}

export function reportPageScope(
  ownerId: string,
  collection: string,
  order: string,
  query: ReportPageQuery,
): string {
  return [
    ownerId,
    collection,
    order,
    query.fromDate?.toISOString() ?? '',
    query.toDate?.toISOString() ?? '',
  ].join('|');
}

export function encodeReportCursor(id: string, scope: string): string {
  return Buffer.from(JSON.stringify({ id, scope }), 'utf8').toString('base64url');
}

export function decodeReportCursor(
  cursor: string,
): { id: string; scope: string } | null {
  try {
    const parsed: unknown = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null;
    }
    const value = parsed as { id?: unknown; scope?: unknown };
    if (
      typeof value.id !== 'string' ||
      value.id.length === 0 ||
      value.id !== value.id.trim() ||
      value.id.includes('/') ||
      typeof value.scope !== 'string'
    ) {
      return null;
    }
    return { id: value.id, scope: value.scope };
  } catch {
    return null;
  }
}

const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_DATETIME_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?(?:Z|[+-]\d{2}:\d{2})$/;

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  const probe = new Date(Date.UTC(year, month - 1, day));
  return (
    probe.getUTCFullYear() === year &&
    probe.getUTCMonth() === month - 1 &&
    probe.getUTCDate() === day
  );
}

function parseDate(value: string | undefined, field: string, isEnd: boolean): Date | undefined {
  if (value === undefined || value.trim() === '') return undefined;
  const raw = value.trim();
  const dateOnlyMatch = DATE_ONLY_PATTERN.exec(raw);
  if (dateOnlyMatch) {
    const year = Number(dateOnlyMatch[1]);
    const month = Number(dateOnlyMatch[2]);
    const day = Number(dateOnlyMatch[3]);
    if (!isValidCalendarDate(year, month, day)) {
      throw new BadRequestException(`${field} harus berupa tanggal ISO yang valid.`);
    }
    return new Date(
      Date.UTC(year, month - 1, day, isEnd ? 23 : 0, isEnd ? 59 : 0, isEnd ? 59 : 0, isEnd ? 999 : 0),
    );
  }

  const dateTimeMatch = ISO_DATETIME_PATTERN.exec(raw);
  if (!dateTimeMatch) {
    throw new BadRequestException(`${field} harus berupa tanggal ISO yang valid.`);
  }
  const year = Number(dateTimeMatch[1]);
  const month = Number(dateTimeMatch[2]);
  const day = Number(dateTimeMatch[3]);
  if (!isValidCalendarDate(year, month, day)) {
    throw new BadRequestException(`${field} harus berupa tanggal ISO yang valid.`);
  }

  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) {
    throw new BadRequestException(`${field} harus berupa tanggal ISO yang valid.`);
  }
  return parsed;
}

export function parseReportPageQuery(input: {
  fromDate?: string;
  toDate?: string;
  cursor?: string;
  limit?: string;
}): ReportPageQuery {
  const fromDate = parseDate(input.fromDate, 'fromDate', false);
  const toDate = parseDate(input.toDate, 'toDate', true);
  if (fromDate && toDate && fromDate > toDate) {
    throw new BadRequestException('fromDate tidak boleh lebih besar daripada toDate.');
  }

  const rawLimit = input.limit?.trim();
  if (rawLimit !== undefined && rawLimit !== '' && !/^\d+$/.test(rawLimit)) {
    throw new BadRequestException(`limit harus berupa bilangan bulat 1-${MAX_REPORT_PAGE_SIZE}.`);
  }
  const limit = rawLimit ? Number(rawLimit) : DEFAULT_REPORT_PAGE_SIZE;
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_REPORT_PAGE_SIZE) {
    throw new BadRequestException(`limit harus berupa bilangan bulat 1-${MAX_REPORT_PAGE_SIZE}.`);
  }

  const cursor = input.cursor?.trim() || undefined;
  if (cursor && (cursor.length > 512 || !/^[A-Za-z0-9_-]+$/.test(cursor))) {
    throw new BadRequestException('Cursor halaman tidak valid.');
  }

  return { fromDate, toDate, cursor, limit };
}

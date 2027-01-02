import { BadRequestException } from '@nestjs/common';
import {
  decodeReportCursor,
  encodeReportCursor,
  parseReportPageQuery,
  reportPageScope,
} from './report-pagination';

describe('report pagination helpers', () => {
  it('parses inclusive date-only ranges, ISO datetimes, and a bounded page size', () => {
    const query = parseReportPageQuery({
      fromDate: '2025-02-01',
      toDate: '2025-02-28',
      limit: '100',
    });

    expect(query.fromDate?.toISOString()).toBe('2025-02-01T00:00:00.000Z');
    expect(query.toDate?.toISOString()).toBe('2025-02-28T23:59:59.999Z');
    expect(query.limit).toBe(100);

    const dtQuery = parseReportPageQuery({
      fromDate: '2025-02-01T08:30:00Z',
      toDate: '2025-02-01T17:00:00+07:00',
    });
    expect(dtQuery.fromDate?.toISOString()).toBe('2025-02-01T08:30:00.000Z');
    expect(dtQuery.toDate?.toISOString()).toBe('2025-02-01T10:00:00.000Z');
  });

  it('rejects invalid date formats, calendar rollover dates, reversed ranges, and bad limits', () => {
    expect(() => parseReportPageQuery({ fromDate: '2025-03-01', toDate: '2025-02-01' }))
      .toThrow(BadRequestException);
    expect(() => parseReportPageQuery({ fromDate: '2025-02-31' })).toThrow(BadRequestException);
    expect(() => parseReportPageQuery({ toDate: '2025-02-31T00:00:00Z' }))
      .toThrow(BadRequestException);
    expect(() => parseReportPageQuery({ fromDate: 'not-a-date' })).toThrow(BadRequestException);
    expect(() => parseReportPageQuery({ fromDate: '1' })).toThrow(BadRequestException);
    expect(() => parseReportPageQuery({ limit: '0' })).toThrow(BadRequestException);
    expect(() => parseReportPageQuery({ limit: '101' })).toThrow(BadRequestException);
    expect(() => parseReportPageQuery({ limit: '1e1' })).toThrow(BadRequestException);
    expect(() => parseReportPageQuery({ limit: '1.5' })).toThrow(BadRequestException);
    expect(() => parseReportPageQuery({ limit: '-5' })).toThrow(BadRequestException);
    expect(() => parseReportPageQuery({ cursor: 'bad cursor!' })).toThrow(BadRequestException);
  });

  it('binds cursors to ownerId, collection, order, and filter period', () => {
    const query = parseReportPageQuery({ fromDate: '2025-01-01' });
    const scope = reportPageScope('owner-a', 'audit_logs', 'createdAt:desc', query);
    const cursor = decodeReportCursor(encodeReportCursor('log-id', scope));

    expect(cursor).toEqual({ id: 'log-id', scope });
    expect(cursor?.scope).not.toBe(
      reportPageScope('owner-b', 'audit_logs', 'createdAt:desc', query),
    );
    expect(cursor?.scope).not.toBe(
      reportPageScope(
        'owner-a',
        'audit_logs',
        'createdAt:desc',
        parseReportPageQuery({ fromDate: '2025-01-02' }),
      ),
    );
    expect(decodeReportCursor('not-a-cursor')).toBeNull();
    expect(
      decodeReportCursor(Buffer.from(JSON.stringify({ id: 'a/b', scope }), 'utf8').toString('base64url')),
    ).toBeNull();
    expect(
      decodeReportCursor(Buffer.from(JSON.stringify({ id: ' id ', scope }), 'utf8').toString('base64url')),
    ).toBeNull();
    expect(
      decodeReportCursor(Buffer.from('null', 'utf8').toString('base64url')),
    ).toBeNull();
  });
});

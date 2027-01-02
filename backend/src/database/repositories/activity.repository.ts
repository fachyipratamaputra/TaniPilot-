import { Injectable } from '@nestjs/common';
import type { Transaction } from 'firebase-admin/firestore';
import { COLLECTIONS } from '../firestore/collections';
import { encodeJson, newId, normalizeId, now } from '../firestore/codec';
import type { AuditLog, Block, Detection, Report } from '../firestore/entities';
import { FirestoreService } from '../firestore/firestore.service';
import {
  reportPageScope,
  type CursorPage,
  type ReportPageQuery,
} from '../../common/report-pagination';
import { BaseRepository } from './base.repository';
import { BLOCK_MESSAGES } from './farm.repository';

export type NewDetection = Omit<Detection, 'id' | 'ownerId' | 'createdAt'>;
export type NewReport = Omit<Report, 'id' | 'ownerId' | 'createdAt'>;
export const REPORT_MESSAGES = {
  notFound: 'Laporan tidak ditemukan.',
  forbidden: 'Anda tidak memiliki akses ke laporan ini.',
};

export interface NewAuditLog {
  actorType: string;
  action: string;
  entityType: string;
  entityId?: string | null;
  details?: unknown;
}

/** Deteksi, laporan, dan audit log. */
@Injectable()
export class ActivityRepository extends BaseRepository {
  constructor(firestore: FirestoreService) {
    super(firestore);
  }

  createDetection(ownerId: string, data: NewDetection): Promise<Detection> {
    return this.db.runTransaction(async (tx) => {
      const block = await this.getOwned<Block>(
        COLLECTIONS.blocks,
        ownerId,
        data.blockId,
        BLOCK_MESSAGES,
        tx,
      );
      const detection: Detection = {
        ...data,
        blockId: block.id,
        rawModelSummary: data.rawModelSummary ?? null,
        id: newId(),
        ownerId,
        createdAt: now(),
      };
      tx.create(this.ref(COLLECTIONS.detections, detection.id), {
        ...detection,
        rawModelSummary: encodeJson(detection.rawModelSummary),
      });
      return detection;
    });
  }

  /** Deteksi non-simulasi, terbaru dahulu. */
  listDetections(
    ownerId: string,
    options: { blockId?: string; since?: Date; limit: number },
  ): Promise<Detection[]> {
    let query = this.ownedBy(COLLECTIONS.detections, ownerId).where('isSimulation', '==', false);
    if (options.blockId) query = query.where('blockId', '==', normalizeId(options.blockId));
    if (options.since) query = query.where('createdAt', '>=', options.since);
    return this.list<Detection>(query.orderBy('createdAt', 'desc').limit(options.limit));
  }

  async createReport(ownerId: string, data: NewReport): Promise<Report> {
    this.requireOwnerId(ownerId);
    const report: Report = { ...data, id: newId(), ownerId, createdAt: now() };
    await this.ref(COLLECTIONS.reports, report.id).create({
      ...report,
      summaryData: encodeJson(report.summaryData),
    });
    return report;
  }

  getReport(ownerId: string, reportId: string): Promise<Report> {
    return this.getOwned<Report>(COLLECTIONS.reports, ownerId, reportId, REPORT_MESSAGES);
  }

  /** Terbaru dahulu. Diurutkan di memori agar tidak butuh index komposit (jumlah laporan kecil). */
  async listReports(ownerId: string): Promise<Report[]> {
    const reports = await this.list<Report>(this.ownedBy(COLLECTIONS.reports, ownerId));
    return reports.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  /** Tulis audit log; bila `tx` diberikan, ikut atomik dengan transaksi pemanggil. */
  async appendAuditLog(ownerId: string, entry: NewAuditLog, tx?: Transaction): Promise<AuditLog> {
    this.requireOwnerId(ownerId);
    const log: AuditLog = {
      id: newId(),
      ownerId,
      actorType: entry.actorType,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId ?? null,
      details: entry.details ?? null,
      createdAt: now(),
    };
    const ref = this.ref(COLLECTIONS.auditLogs, log.id);
    const data = { ...log, details: encodeJson(log.details) };
    if (tx) tx.create(ref, data);
    else await ref.create(data);
    return log;
  }

  listAuditLogs(ownerId: string, limit: number): Promise<AuditLog[]> {
    return this.list<AuditLog>(
      this.ownedBy(COLLECTIONS.auditLogs, ownerId).orderBy('createdAt', 'desc').limit(limit),
    );
  }

  listAuditLogsPage(ownerId: string, options: ReportPageQuery): Promise<CursorPage<AuditLog>> {
    let query = this.ownedBy(COLLECTIONS.auditLogs, ownerId);
    if (options.fromDate) query = query.where('createdAt', '>=', options.fromDate);
    if (options.toDate) query = query.where('createdAt', '<=', options.toDate);
    return this.listCursorPage(
      COLLECTIONS.auditLogs,
      query.orderBy('createdAt', 'desc'),
      ownerId,
      {
        ...options,
        cursorScope: reportPageScope(ownerId, COLLECTIONS.auditLogs, 'createdAt:desc', options),
      },
    );
  }

  listAuditLogsForEntity(ownerId: string, entityType: string, entityId: string): Promise<AuditLog[]> {
    return this.list<AuditLog>(
      this.ownedBy(COLLECTIONS.auditLogs, ownerId)
        .where('entityType', '==', entityType)
        .where('entityId', '==', entityId),
    );
  }

  /** Log deteksi foto standalone (tanpa blok), terbaru dahulu; diurutkan di memori agar tidak butuh index komposit. */
  async listStandaloneDetections(ownerId: string, limit: number): Promise<AuditLog[]> {
    const logs = await this.list<AuditLog>(
      this.ownedBy(COLLECTIONS.auditLogs, ownerId)
        .where('entityType', '==', 'StandaloneDetection')
        .where('action', '==', 'STANDALONE_PLANT_IMAGE_DETECTION'),
    );
    return logs
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, limit);
  }
}

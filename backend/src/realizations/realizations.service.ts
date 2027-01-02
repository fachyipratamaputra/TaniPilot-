import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import type { ReportPageQuery } from '../common/report-pagination';
import { WorkRepository } from '../database/repositories/work.repository';
import { ConfirmRealizationDto } from './dto/realization.dto';

@Injectable()
export class RealizationsService {
  constructor(private readonly work: WorkRepository) {}

  private validatePhotoStoragePath(ownerId: string, storagePath?: string): string | null {
    if (!storagePath?.trim()) {
      return null;
    }
    const normalized = storagePath.trim();
    if (
      normalized.startsWith('/') ||
      normalized.includes('..') ||
      normalized.includes('\\') ||
      !normalized.startsWith(`${ownerId}/`)
    ) {
      throw new ForbiddenException(
        'Path foto realisasi tidak valid atau bukan milik akun Anda.',
      );
    }
    return normalized;
  }

  /**
   * Mengonfirmasi realisasi pekerjaan APPROVED secara transaksional & idempoten.
   * Stok inventaris hanya berkurang pada proses ini.
   */
  async confirm(ownerId: string, dto: ConfirmRealizationDto) {
    const actualDate = new Date(dto.actualDate);
    if (Number.isNaN(actualDate.getTime())) {
      throw new BadRequestException('Tanggal realisasi tidak valid.');
    }

    const photoStoragePath = this.validatePhotoStoragePath(ownerId, dto.photoStoragePath);

    const result = await this.work.confirmRealization(ownerId, {
      workScheduleId: dto.workScheduleId,
      idempotencyKey: dto.idempotencyKey,
      actualDate,
      actualQuantityUsed: dto.actualQuantityUsed,
      quantityUnit: dto.quantityUnit?.trim() || null,
      observations: dto.observations?.trim() || null,
      notes: dto.notes?.trim() || null,
      photoStoragePath,
    });

    const workSchedule = await this.work.getSchedule(ownerId, dto.workScheduleId);
    return {
      ...result,
      workSchedule,
    };
  }

  getBySchedule(ownerId: string, workScheduleId: string) {
    return this.work.getRealization(ownerId, workScheduleId);
  }

  async listReportPage(ownerId: string, query: ReportPageQuery) {
    const page = await this.work.listRealizationsPage(ownerId, query);
    const schedules = await this.work.getSchedulesByIds(
      ownerId,
      page.items.map((realization) => realization.workScheduleId),
    );
    return {
      ...page,
      items: page.items.map((realization) => ({
        id: realization.id,
        realization,
        schedule: schedules.get(realization.workScheduleId) ?? null,
      })),
    };
  }
}

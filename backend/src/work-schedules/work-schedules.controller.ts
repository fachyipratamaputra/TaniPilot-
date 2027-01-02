import {
  Controller,
  Get,
  Param,
  ParseEnumPipe,
  ParseUUIDPipe,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { WorkScheduleStatus } from '../common/domain.enums';
import { CurrentUser } from '../common/current-user.decorator';
import { AuthenticatedUser, SupabaseAuthGuard } from '../common/supabase-auth.guard';
import { DoseRulesRepository } from '../database/repositories/dose-rules.repository';
import { FarmRepository } from '../database/repositories/farm.repository';
import { InventoryRepository } from '../database/repositories/inventory.repository';
import { WorkRepository } from '../database/repositories/work.repository';
import { parseReportPageQuery } from '../common/report-pagination';

@ApiTags('Work Schedules')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard)
@Controller('work-schedules')
export class WorkSchedulesController {
  constructor(
    private readonly work: WorkRepository,
    private readonly farm: FarmRepository,
    private readonly inventory: InventoryRepository,
    private readonly doseRules: DoseRulesRepository,
  ) {}

  @Get()
  @ApiQuery({ name: 'blockId', required: false, type: String })
  @ApiQuery({ name: 'status', required: false, enum: WorkScheduleStatus })
  @ApiOperation({
    summary:
      'Ambil daftar jadwal/draft rencana pekerjaan milik pengelola (aktivasi/approval dilakukan pada Tahap 4)',
  })
  async findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Query('blockId', new ParseUUIDPipe({ optional: true })) blockId?: string,
    @Query('status', new ParseEnumPipe(WorkScheduleStatus, { optional: true }))
    status?: WorkScheduleStatus,
  ) {
    if (blockId) {
      await this.farm.getBlock(user.id, blockId, {
        notFound: 'Blok kebun tidak ditemukan.',
        forbidden: 'Anda tidak memiliki akses ke blok kebun ini.',
      });
    }

    const schedules = await this.work.listSchedules(user.id, {
      blockId,
      status,
      orderBy: 'createdAt_desc',
      limit: 30,
    });
    return this.enrichSchedules(user.id, schedules);
  }

  @Get('report-page')
  @ApiQuery({ name: 'fromDate', required: false, type: String })
  @ApiQuery({ name: 'toDate', required: false, type: String })
  @ApiQuery({ name: 'cursor', required: false, type: String })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiOperation({
    summary: 'Ambil satu halaman jadwal aktual milik pengelola untuk laporan berbasis periode',
  })
  async reportPage(
    @CurrentUser() user: AuthenticatedUser,
    @Query('fromDate') fromDate?: string,
    @Query('toDate') toDate?: string,
    @Query('cursor') cursor?: string,
    @Query('limit') limit?: string,
  ) {
    const query = parseReportPageQuery({ fromDate, toDate, cursor, limit });
    const page = await this.work.listSchedulesPage(user.id, query);
    return {
      ...page,
      items: await this.enrichSchedules(user.id, page.items),
    };
  }

  private async enrichSchedules(ownerId: string, schedules: Awaited<ReturnType<WorkRepository['listSchedules']>>) {
    const [blocks, items, rules] = await Promise.all([
      this.farm.getBlocksByIds(ownerId, schedules.map((schedule) => schedule.blockId)),
      this.inventory.getItemsByIds(ownerId, schedules.map((schedule) => schedule.inventoryItemId)),
      this.doseRules.getRulesByIds(ownerId, schedules.map((schedule) => schedule.doseRuleId)),
    ]);

    return schedules.map((schedule) => {
      const block = blocks.get(schedule.blockId);
      const item = items.get(schedule.inventoryItemId ?? '');
      const rule = rules.get(schedule.doseRuleId ?? '');
      return {
        ...schedule,
        block: block ? { id: block.id, name: block.name, cropType: block.cropType } : null,
        inventoryItem: item
          ? {
              id: item.id,
              productName: item.productName,
              currentStock: item.currentStock,
              unit: item.unit,
            }
          : null,
        doseRule: rule
          ? {
              id: rule.id,
              productName: rule.productName,
              doseAmount: rule.doseAmount,
              doseUnit: rule.doseUnit,
              verificationStatus: rule.verificationStatus,
            }
          : null,
      };
    });
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Ambil detail satu jadwal/draft rencana pekerjaan milik pengelola beserta relasinya',
  })
  async findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    const schedule = await this.work.getSchedule(user.id, id);
    return (await this.enrichSchedules(user.id, [schedule]))[0];
  }
}

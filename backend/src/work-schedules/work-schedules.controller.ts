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
    const [blocks, items, rules] = await Promise.all([
      this.farm.getBlocksByIds(user.id, schedules.map((s) => s.blockId)),
      this.inventory.getItemsByIds(user.id, schedules.map((s) => s.inventoryItemId)),
      this.doseRules.getRulesByIds(user.id, schedules.map((s) => s.doseRuleId)),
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
    const [blocks, items, rules] = await Promise.all([
      this.farm.getBlocksByIds(user.id, [schedule.blockId]),
      this.inventory.getItemsByIds(user.id, [schedule.inventoryItemId]),
      this.doseRules.getRulesByIds(user.id, [schedule.doseRuleId]),
    ]);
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
  }
}

import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/current-user.decorator';
import { parseReportPageQuery } from '../common/report-pagination';
import { AuthenticatedUser, SupabaseAuthGuard } from '../common/supabase-auth.guard';
import { DoseRulesRepository } from '../database/repositories/dose-rules.repository';
import { FarmRepository } from '../database/repositories/farm.repository';
import { InventoryRepository } from '../database/repositories/inventory.repository';
import { ConfirmRealizationDto } from './dto/realization.dto';
import { CreateRealizationDto } from './realizations.dto';
import { RealizationsService } from './realizations.service';

@ApiTags('Realizations')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard)
@Controller('realizations')
export class RealizationsController {
  constructor(
    private readonly realizationsService: RealizationsService,
    private readonly farm: FarmRepository,
    private readonly inventory: InventoryRepository,
    private readonly doseRules: DoseRulesRepository,
  ) {}

  @Get('report-page')
  @ApiQuery({ name: 'fromDate', required: false, type: String })
  @ApiQuery({ name: 'toDate', required: false, type: String })
  @ApiQuery({ name: 'cursor', required: false, type: String })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiOperation({ summary: 'Ambil satu halaman realisasi aktual milik pengelola untuk laporan periode' })
  async listReportPage(
    @CurrentUser() user: AuthenticatedUser,
    @Query('fromDate') fromDate?: string,
    @Query('toDate') toDate?: string,
    @Query('cursor') cursor?: string,
    @Query('limit') limit?: string,
  ) {
    const page = await this.realizationsService.listReportPage(
      user.id,
      parseReportPageQuery({ fromDate, toDate, cursor, limit }),
    );
    const schedules = page.items
      .map((item) => item.schedule)
      .filter((schedule): schedule is NonNullable<typeof schedule> => schedule !== null);
    if (schedules.length === 0) {
      return page;
    }

    const [blocks, items, rules] = await Promise.all([
      this.farm.getBlocksByIds(user.id, schedules.map((schedule) => schedule.blockId)),
      this.inventory.getItemsByIds(user.id, schedules.map((schedule) => schedule.inventoryItemId)),
      this.doseRules.getRulesByIds(user.id, schedules.map((schedule) => schedule.doseRuleId)),
    ]);

    return {
      ...page,
      items: page.items.map((entry) => {
        if (!entry.schedule) return entry;
        const schedule = entry.schedule;
        const block = blocks.get(schedule.blockId);
        const item = items.get(schedule.inventoryItemId ?? '');
        const rule = rules.get(schedule.doseRuleId ?? '');
        return {
          ...entry,
          schedule: {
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
          },
        };
      }),
    };
  }

  @Post()
  @ApiOperation({
    summary:
      'Konfirmasi realisasi pekerjaan berstatus APPROVED dan kurangi stok aktual secara transaksional & idempoten',
  })
  confirm(@CurrentUser() user: AuthenticatedUser, @Body() dto: ConfirmRealizationDto) {
    return this.realizationsService.confirm(user.id, dto);
  }

  @Get('schedule/:workScheduleId')
  @ApiOperation({ summary: 'Ambil data realisasi untuk satu jadwal kerja milik pengelola' })
  getBySchedule(
    @CurrentUser() user: AuthenticatedUser,
    @Param('workScheduleId', new ParseUUIDPipe()) workScheduleId: string,
  ) {
    return this.realizationsService.getBySchedule(user.id, workScheduleId);
  }

  @Post(':scheduleId')
  @ApiOperation({
    summary:
      'Konfirmasi realisasi pekerjaan berdasarkan scheduleId melalui jalur validasi & transaksi RealizationsService',
  })
  confirmBySchedule(
    @CurrentUser() user: AuthenticatedUser,
    @Param('scheduleId', new ParseUUIDPipe()) id: string,
    @Body() body: CreateRealizationDto,
  ) {
    const mappedDto: ConfirmRealizationDto = {
      workScheduleId: id,
      idempotencyKey: body.idempotencyKey,
      actualDate:
        body.actualDate instanceof Date
          ? Number.isNaN(body.actualDate.getTime())
            ? 'Invalid Date'
            : body.actualDate.toISOString()
          : String(body.actualDate),
      actualQuantityUsed: body.actualQuantityUsed,
      quantityUnit: body.quantityUnit,
      observations: body.observations,
      notes: body.notes,
      photoStoragePath: body.photoStoragePath,
    };
    return this.realizationsService.confirm(user.id, mappedDto);
  }

  @Get(':scheduleId')
  @ApiOperation({ summary: 'Ambil data realisasi jadwal dalam format objek { realization }' })
  async find(
    @CurrentUser() user: AuthenticatedUser,
    @Param('scheduleId', new ParseUUIDPipe()) id: string,
  ) {
    return { realization: await this.realizationsService.getBySchedule(user.id, id) };
  }
}

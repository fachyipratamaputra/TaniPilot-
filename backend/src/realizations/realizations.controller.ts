import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/current-user.decorator';
import { AuthenticatedUser, SupabaseAuthGuard } from '../common/supabase-auth.guard';
import { ConfirmRealizationDto } from './dto/realization.dto';
import { CreateRealizationDto } from './realizations.dto';
import { RealizationsService } from './realizations.service';

@ApiTags('Realizations')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard)
@Controller('realizations')
export class RealizationsController {
  constructor(private readonly realizationsService: RealizationsService) {}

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

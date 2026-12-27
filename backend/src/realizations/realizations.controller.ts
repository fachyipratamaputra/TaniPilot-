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
}

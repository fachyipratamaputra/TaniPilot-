import { Body, Controller, Get, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/current-user.decorator';
import { AuthenticatedUser, SupabaseAuthGuard } from '../common/supabase-auth.guard';
import { WorkRepository } from '../database/repositories/work.repository';
import { CreateRealizationDto } from './realizations.dto';

@ApiTags('Realizations')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard)
@Controller('realizations')
export class RealizationsController {
  constructor(private readonly work: WorkRepository) {}

  @Post(':scheduleId')
  confirm(
    @CurrentUser() user: AuthenticatedUser,
    @Param('scheduleId', ParseUUIDPipe) id: string,
    @Body() body: CreateRealizationDto,
  ) {
    return this.work.confirmRealization(user.id, {
      ...body,
      workScheduleId: id,
    });
  }

  @Get(':scheduleId')
  async find(
    @CurrentUser() user: AuthenticatedUser,
    @Param('scheduleId', ParseUUIDPipe) id: string,
  ) {
    return { realization: await this.work.getRealization(user.id, id) };
  }
}

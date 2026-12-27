import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/current-user.decorator';
import { AuthenticatedUser, SupabaseAuthGuard } from '../common/supabase-auth.guard';
import { ApprovalsService } from './approvals.service';
import { CreateApprovalDto } from './dto/approval.dto';

@ApiTags('Approvals')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard)
@Controller('approvals')
export class ApprovalsController {
  constructor(private readonly approvalsService: ApprovalsService) {}

  @Post()
  @ApiOperation({
    summary:
      'Catat keputusan manusia (APPROVED/MODIFIED/REJECTED) untuk jadwal kerja milik pengelola (tidak mengurangi stok)',
  })
  recordDecision(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateApprovalDto) {
    return this.approvalsService.recordDecision(user.id, dto);
  }

  @Get('status')
  @ApiQuery({ name: 'workScheduleId', required: false, type: String })
  @ApiQuery({ name: 'blockId', required: false, type: String })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiOperation({ summary: 'Ambil ringkasan status persetujuan jadwal kerja milik pengelola' })
  getStatus(
    @CurrentUser() user: AuthenticatedUser,
    @Query('workScheduleId', new ParseUUIDPipe({ optional: true })) workScheduleId?: string,
    @Query('blockId', new ParseUUIDPipe({ optional: true })) blockId?: string,
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
  ) {
    return this.approvalsService.getApprovalStatusForAi({
      ownerId: user.id,
      workScheduleId,
      blockId,
      limit,
    });
  }

  @Get('schedule/:workScheduleId')
  @ApiOperation({ summary: 'Ambil riwayat keputusan persetujuan untuk satu jadwal kerja milik pengelola' })
  listBySchedule(
    @CurrentUser() user: AuthenticatedUser,
    @Param('workScheduleId', new ParseUUIDPipe()) workScheduleId: string,
  ) {
    return this.approvalsService.listBySchedule(user.id, workScheduleId);
  }
}

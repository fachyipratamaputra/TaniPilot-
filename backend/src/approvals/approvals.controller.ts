import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/current-user.decorator';
import { AuthenticatedUser, SupabaseAuthGuard } from '../common/supabase-auth.guard';
import { WorkRepository } from '../database/repositories/work.repository';
import { ApprovalWorkflowRepository } from './approval-workflow.repository';
import { DecisionDto, EditPlanDto } from './approvals.dto';
import { ApprovalsService } from './approvals.service';
import { CreateApprovalDto } from './dto/approval.dto';

@ApiTags('Approvals')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard)
@Controller('approvals')
export class ApprovalsController {
  constructor(
    private readonly approvalsService: ApprovalsService,
    private readonly work: WorkRepository,
    private readonly workflow: ApprovalWorkflowRepository,
  ) {}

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

  @Get(':scheduleId')
  @ApiOperation({ summary: 'Ambil detail jadwal dan riwayat keputusan persetujuan' })
  async status(
    @CurrentUser() user: AuthenticatedUser,
    @Param('scheduleId', new ParseUUIDPipe()) id: string,
  ) {
    const schedule = await this.work.getSchedule(user.id, id);
    return { schedule, history: await this.work.listApprovals(user.id, id) };
  }

  @Post(':scheduleId/submit')
  @HttpCode(200)
  @ApiOperation({ summary: 'Ajukan rencana DRAFT ke status PENDING_APPROVAL' })
  submit(
    @CurrentUser() user: AuthenticatedUser,
    @Param('scheduleId', new ParseUUIDPipe()) id: string,
  ) {
    return this.workflow.submitForApproval(user.id, id);
  }

  @Post(':scheduleId/approve')
  @HttpCode(200)
  @ApiOperation({ summary: 'Setujui rencana berstatus PENDING_APPROVAL (tidak mengurangi stok)' })
  approve(
    @CurrentUser() user: AuthenticatedUser,
    @Param('scheduleId', new ParseUUIDPipe()) id: string,
    @Body() body: DecisionDto,
  ) {
    return this.workflow.decide(user.id, id, 'APPROVED', body?.notes);
  }

  @Post(':scheduleId/reject')
  @HttpCode(200)
  @ApiOperation({ summary: 'Tolak rencana berstatus PENDING_APPROVAL (tidak mengurangi stok)' })
  reject(
    @CurrentUser() user: AuthenticatedUser,
    @Param('scheduleId', new ParseUUIDPipe()) id: string,
    @Body() body: DecisionDto,
  ) {
    return this.workflow.decide(user.id, id, 'REJECTED', body?.notes);
  }

  @Patch(':scheduleId')
  @ApiOperation({ summary: 'Ubah isi rencana dan kembalikan status ke DRAFT untuk diajukan ulang' })
  edit(
    @CurrentUser() user: AuthenticatedUser,
    @Param('scheduleId', new ParseUUIDPipe()) id: string,
    @Body() body: EditPlanDto,
  ) {
    return this.workflow.editPlan(user.id, id, body);
  }
}

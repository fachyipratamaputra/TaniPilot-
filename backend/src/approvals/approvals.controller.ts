import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/current-user.decorator';
import { AuthenticatedUser, SupabaseAuthGuard } from '../common/supabase-auth.guard';
import { WorkRepository } from '../database/repositories/work.repository';
import { ApprovalWorkflowRepository } from './approval-workflow.repository';
import { DecisionDto, EditPlanDto } from './approvals.dto';

@ApiTags('Approvals')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard)
@Controller('approvals')
export class ApprovalsController {
  constructor(
    private readonly work: WorkRepository,
    private readonly workflow: ApprovalWorkflowRepository,
  ) {}

  @Get(':scheduleId')
  async status(
    @CurrentUser() user: AuthenticatedUser,
    @Param('scheduleId', ParseUUIDPipe) id: string,
  ) {
    const schedule = await this.work.getSchedule(user.id, id);
    return { schedule, history: await this.work.listApprovals(user.id, id) };
  }

  @Post(':scheduleId/submit')
  @HttpCode(200)
  submit(@CurrentUser() user: AuthenticatedUser, @Param('scheduleId', ParseUUIDPipe) id: string) {
    return this.workflow.submitForApproval(user.id, id);
  }

  @Post(':scheduleId/approve')
  @HttpCode(200)
  approve(
    @CurrentUser() user: AuthenticatedUser,
    @Param('scheduleId', ParseUUIDPipe) id: string,
    @Body() body: DecisionDto,
  ) {
    return this.workflow.decide(user.id, id, 'APPROVED', body.notes);
  }

  @Post(':scheduleId/reject')
  @HttpCode(200)
  reject(
    @CurrentUser() user: AuthenticatedUser,
    @Param('scheduleId', ParseUUIDPipe) id: string,
    @Body() body: DecisionDto,
  ) {
    return this.workflow.decide(user.id, id, 'REJECTED', body.notes);
  }

  @Patch(':scheduleId')
  edit(
    @CurrentUser() user: AuthenticatedUser,
    @Param('scheduleId', ParseUUIDPipe) id: string,
    @Body() body: EditPlanDto,
  ) {
    return this.workflow.editPlan(user.id, id, body);
  }
}

import { Global, Module } from '@nestjs/common';
import { ApprovalWorkflowRepository } from './approval-workflow.repository';
import { ApprovalsController } from './approvals.controller';
import { ApprovalsService } from './approvals.service';

@Global()
@Module({
  controllers: [ApprovalsController],
  providers: [ApprovalsService, ApprovalWorkflowRepository],
  exports: [ApprovalsService, ApprovalWorkflowRepository],
})
export class ApprovalsModule {}

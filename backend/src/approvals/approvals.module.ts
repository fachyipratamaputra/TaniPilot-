import { Global, Module } from '@nestjs/common';
import { ApprovalWorkflowRepository } from './approval-workflow.repository';
import { ApprovalsController } from './approvals.controller';

@Global()
@Module({
  controllers: [ApprovalsController],
  providers: [ApprovalWorkflowRepository],
  exports: [ApprovalWorkflowRepository],
})
export class ApprovalsModule {}

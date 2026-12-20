import { Module } from '@nestjs/common';
import { DoseRulesController } from './dose-rules.controller';
import { DoseRulesService } from './dose-rules.service';

@Module({
  controllers: [DoseRulesController],
  providers: [DoseRulesService],
  exports: [DoseRulesService],
})
export class DoseRulesModule {}

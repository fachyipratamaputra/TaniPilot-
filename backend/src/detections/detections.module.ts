import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module';
import { DetectionsController } from './detections.controller';

@Module({
  imports: [AiModule],
  controllers: [DetectionsController],
})
export class DetectionsModule {}

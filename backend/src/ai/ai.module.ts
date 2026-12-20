import { Module } from '@nestjs/common';
import { WeatherModule } from '../weather/weather.module';
import { AiConfigService } from './ai.config';
import { AiController } from './ai.controller';
import { AiErrorHandler } from './ai-error.handler';
import { AgentOrchestratorService } from './agent-orchestrator.service';
import { FunctionCallingService } from './function-calling.service';
import { GeminiChatService } from './gemini-chat.service';
import { GeminiProvider } from './gemini.provider';
import { GeminiService } from './gemini.service';
import { ImageAnalysisService } from './image-analysis.service';

@Module({
  imports: [WeatherModule],
  controllers: [AiController],
  providers: [
    AiConfigService,
    AiErrorHandler,
    GeminiProvider,
    GeminiService,
    FunctionCallingService,
    AgentOrchestratorService,
    GeminiChatService,
    ImageAnalysisService,
  ],
  exports: [ImageAnalysisService, GeminiService],
})
export class AiModule {}

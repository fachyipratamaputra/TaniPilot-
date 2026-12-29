import { Module } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { ApprovalsModule } from '../approvals/approvals.module';
import { ApprovalsService } from '../approvals/approvals.service';
import { BlocksModule } from '../blocks/blocks.module';
import { DoseRulesModule } from '../dose-rules/dose-rules.module';
import { InventoryModule } from '../inventory/inventory.module';
import { KnowledgeBaseModule } from '../knowledge-base/knowledge-base.module';
import { OrchardsModule } from '../orchards/orchards.module';
import { WeatherModule } from '../weather/weather.module';
import { AgentOrchestratorService } from './agent-orchestrator.service';
import { AiConfigService } from './ai.config';
import { AiController } from './ai.controller';
import { AiErrorHandler } from './ai-error.handler';
import { CONVERSATION_PERSISTENCE_PORT } from './contracts/conversation-persistence.port';
import {
  AGRICULTURAL_IMAGE_SEARCH_PORT,
  AGRICULTURAL_KNOWLEDGE_PORT,
  PLANT_IMAGE_ANALYSIS_PORT,
  PlantImageAnalysisPort,
  YOSEF_TOOLS_PORT,
  YosefToolsPort,
} from './contracts/external-modules.contracts';
import { AgriculturalImageSearchService } from './knowledge/agricultural-image-search.service';
import { AgriculturalKnowledgeService } from './knowledge/agricultural-knowledge.service';
import { ConversationMemoryService } from './conversation-memory.service';
import { FarmToolsService } from './farm-tools.service';
import { FunctionCallingService } from './function-calling.service';
import { GeminiChatService } from './gemini-chat.service';
import { GeminiProvider } from './gemini.provider';
import { GeminiService } from './gemini.service';
import { ImageAnalysisService } from './image-analysis.service';
import { FirestoreConversationPersistenceAdapter } from './persistence/firestore-conversation-persistence.adapter';
import { TaskPlannerService } from './task-planner.service';
import { AiDataToolsService } from './tools/ai-data-tools.service';
import { ToolRegistryService } from './tools/tool-registry.service';

@Module({
  imports: [
    WeatherModule,
    KnowledgeBaseModule,
    ApprovalsModule,
    OrchardsModule,
    BlocksModule,
    InventoryModule,
    DoseRulesModule,
  ],
  controllers: [AiController],
  providers: [
    FarmToolsService,
    AiConfigService,
    AiErrorHandler,
    GeminiProvider,
    GeminiService,
    FunctionCallingService,
    AiDataToolsService,
    {
      /**
       * Integrasi bertahap modul Yosef: hanya get_approval_status (read-only).
       * Tool lain tetap dijembatani ke FunctionCallingService hingga adapter penuh tersedia.
       */
      provide: YOSEF_TOOLS_PORT,
      useFactory: (approvalsService: ApprovalsService): YosefToolsPort => ({
        getApprovalStatus: (input) => approvalsService.getApprovalStatusForAi(input),
      }),
      inject: [ApprovalsService],
    },
    ToolRegistryService,
    TaskPlannerService,
    ConversationMemoryService,
    AgriculturalKnowledgeService,
    {
      /**
       * Adapter Knowledge Base Pertanian sementara untuk kontrak Arya.
       * Ganti useExisting dengan modul vector/RAG Arya setelah siap.
       */
      provide: AGRICULTURAL_KNOWLEDGE_PORT,
      useExisting: AgriculturalKnowledgeService,
    },
    AgriculturalImageSearchService,
    {
      provide: AGRICULTURAL_IMAGE_SEARCH_PORT,
      useExisting: AgriculturalImageSearchService,
    },
    FirestoreConversationPersistenceAdapter,
    {
      /**
       * Integrasi Cloud Firestore (Bella):
       * Menggunakan FirestoreConversationPersistenceAdapter yang mendelegasikan
       * seluruh operasi ke ConversationsRepository (ai_conversations & ai_messages).
       */
      provide: CONVERSATION_PERSISTENCE_PORT,
      useExisting: FirestoreConversationPersistenceAdapter,
    },
    AgentOrchestratorService,
    GeminiChatService,
    ImageAnalysisService,
    {
      /**
       * Binding PLANT_IMAGE_ANALYSIS_PORT ke ImageAnalysisService yang sudah ada
       * (tanpa duplikasi alur upload/analisis foto).
       */
      provide: PLANT_IMAGE_ANALYSIS_PORT,
      useFactory: (moduleRef: ModuleRef): PlantImageAnalysisPort => ({
        analyzePlantImage: (input) =>
          moduleRef
            .get(ImageAnalysisService, { strict: false })
            .analyzeOwnedPlantImageForTool(input),
      }),
      inject: [ModuleRef],
    },
  ],
  exports: [
    ImageAnalysisService,
    GeminiService,
    ToolRegistryService,
    AiDataToolsService,
    AgentOrchestratorService,
    AgriculturalKnowledgeService,
    AgriculturalImageSearchService,
    CONVERSATION_PERSISTENCE_PORT,
    AGRICULTURAL_KNOWLEDGE_PORT,
    AGRICULTURAL_IMAGE_SEARCH_PORT,
    PLANT_IMAGE_ANALYSIS_PORT,
  ],
})
export class AiModule {}

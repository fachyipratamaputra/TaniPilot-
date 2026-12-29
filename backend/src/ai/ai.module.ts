import { BadRequestException, Logger, Module } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { ApprovalWorkflowRepository } from '../approvals/approval-workflow.repository';
import { ApprovalsModule } from '../approvals/approvals.module';
import { ApprovalsService } from '../approvals/approvals.service';
import { BlocksModule } from '../blocks/blocks.module';
import { ActivityRepository } from '../database/repositories/activity.repository';
import { WorkRepository } from '../database/repositories/work.repository';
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
import {
  DraftRevisionLockManager,
  executeGuardedDraftRevision,
} from './tools/draft-revision-guard';
import { ToolRegistryService } from './tools/tool-registry.service';

const draftRevisionLockManager = new DraftRevisionLockManager();
const aiModuleLogger = new Logger('AiModule');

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
       * Integrasi modul Yosef:
       * - get_approval_status (read-only)
       * - submit_for_approval (DRAFT -> PENDING_APPROVAL, idempoten, tidak pernah menyetujui)
       * - update_draft_work_plan (memperbarui draft yang masih DRAFT/PENDING_APPROVAL -> DRAFT via ApprovalWorkflowRepository.editPlan)
       * Tool lain tetap dijembatani ke FunctionCallingService hingga adapter penuh tersedia.
       */
      provide: YOSEF_TOOLS_PORT,
      useFactory: (
        approvalsService: ApprovalsService,
        workflow: ApprovalWorkflowRepository,
        work: WorkRepository,
        activity: ActivityRepository,
      ): YosefToolsPort => ({
        getApprovalStatus: (input) => approvalsService.getApprovalStatusForAi(input),
        submitForApproval: async (input) => {
          const schedule = await workflow.submitForApproval(
            input.ownerId,
            input.scheduleId,
            'AI_AGENT',
          );
          return {
            scheduleId: schedule.id,
            title: schedule.title,
            status: schedule.status,
            notice:
              schedule.status === 'PENDING_APPROVAL'
                ? `Draft "${schedule.title}" telah diajukan untuk ditinjau pengelola (status: PENDING_APPROVAL). AI tidak dapat menyetujui rencana ini.`
                : `Status rencana saat ini: ${schedule.status}.`,
          };
        },
        updateDraftWorkPlan: async (input) =>
          executeGuardedDraftRevision(
            {
              getSchedule: (ownerId, scheduleId) => work.getSchedule(ownerId, scheduleId),
              editPlan: (ownerId, scheduleId, changes, options) =>
                workflow.editPlan(ownerId, scheduleId, changes, options),
              usesAtomicEditPlan: true,
              appendAuditLog: (ownerId, entry) => activity.appendAuditLog(ownerId, entry),
              lockManager: draftRevisionLockManager,
              logger: aiModuleLogger,
            },
            input,
            (raw) => {
              const parsedDate = new Date(raw);
              if (Number.isNaN(parsedDate.getTime())) {
                throw new BadRequestException(
                  'Parameter scheduledAt wajib berupa tanggal ISO 8601 yang valid.',
                );
              }
              return parsedDate;
            },
          ),
      }),
      inject: [ApprovalsService, ApprovalWorkflowRepository, WorkRepository, ActivityRepository],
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

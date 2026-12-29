import { ForbiddenException, Inject, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { AgentOrchestratorService } from './agent-orchestrator.service';
import {
  CONVERSATION_PERSISTENCE_PORT,
  ConversationContextState,
  ConversationPersistencePort,
  MutatedDataRecordSummary,
  PendingActionConfirmation,
} from './contracts/conversation-persistence.port';
import {
  AttachedContextInput,
  ConversationMemoryService,
  UserCorrectionInput,
} from './conversation-memory.service';
import {
  sanitizePersistedToolExecution,
  toPublicToolExecutionEvidence,
} from './tools/tool-evidence.sanitizer';
import { ToolRegistryService } from './tools/tool-registry.service';

export interface SendChatMessageInput {
  conversationId?: string;
  message: string;
  contextRef?: AttachedContextInput;
  correction?: UserCorrectionInput;
  confirmPendingAction?: boolean;
  cancelPendingAction?: boolean;
}

const AFFIRMATIVE_CONFIRM_PATTERN =
  /^(?:ya|iya|ok|oke|setuju|konfirmasi|ya\s*,?\s*(?:konfirmasi|setuju|lanjutkan|jalankan)|lanjutkan|jalankan)(?:[.!])?$/i;

/**
 * Service manajemen percakapan AI.
 *
 * BEBAS ketergantungan langsung pada PrismaService/Firestore:
 * Seluruh operasi penyimpanan melalui CONVERSATION_PERSISTENCE_PORT sehingga
 * mudah dihubungkan dengan Firestore adapter milik Bella.
 */
@Injectable()
export class GeminiChatService {
  constructor(
    @Inject(CONVERSATION_PERSISTENCE_PORT)
    private readonly persistence: ConversationPersistencePort,
    private readonly memoryService: ConversationMemoryService,
    private readonly orchestrator: AgentOrchestratorService,
    @Optional() private readonly toolRegistry?: ToolRegistryService,
  ) {}

  private validateStoragePathOwnership(ownerId: string, storagePath: string): void {
    const normalized = storagePath.trim();
    if (
      !normalized ||
      normalized.startsWith('/') ||
      normalized.includes('..') ||
      normalized.includes('\\') ||
      !normalized.startsWith(`${ownerId}/`)
    ) {
      throw new ForbiddenException(
        'Referensi path penyimpanan foto tidak valid atau bukan milik akun Anda.',
      );
    }
  }

  private async validateAndNormalizeContextRef(
    ownerId: string,
    contextRef?: AttachedContextInput,
  ): Promise<AttachedContextInput | undefined> {
    if (!contextRef) {
      return undefined;
    }

    const sanitized: AttachedContextInput = { ...contextRef };

    if (sanitized.storagePath) {
      this.validateStoragePathOwnership(ownerId, sanitized.storagePath);
    }

    if (!this.toolRegistry) {
      return sanitized;
    }

    if (sanitized.orchardId) {
      const orchardRes = await this.toolRegistry.executeTool(ownerId, 'get_orchard_data', {
        orchardId: sanitized.orchardId,
      });
      if (!orchardRes.ok) {
        throw new ForbiddenException('Referensi kebun tidak ditemukan atau bukan milik akun Anda.');
      }
      const orchardData = orchardRes.data as { orchard?: { name?: string } } | undefined;
      if (orchardData?.orchard?.name) {
        sanitized.orchardName = orchardData.orchard.name;
      }
    }

    if (sanitized.blockId) {
      const blockRes = await this.toolRegistry.executeTool(ownerId, 'get_block_data', {
        blockId: sanitized.blockId,
      });
      if (!blockRes.ok) {
        throw new ForbiddenException('Referensi blok tidak ditemukan atau bukan milik akun Anda.');
      }
      const blockData = blockRes.data as
        | { block?: { name?: string; orchard?: { id?: string; name?: string } } }
        | undefined;
      if (blockData?.block?.name) {
        sanitized.blockName = blockData.block.name;
      }
      if (blockData?.block?.orchard?.id) {
        if (sanitized.orchardId && sanitized.orchardId !== blockData.block.orchard.id) {
          throw new ForbiddenException('Referensi blok tidak sesuai dengan kebun yang dipilih.');
        }
        sanitized.orchardId = blockData.block.orchard.id;
        if (blockData.block.orchard.name) {
          sanitized.orchardName = blockData.block.orchard.name;
        }
      }
    }

    if (sanitized.detectionId) {
      const detRes = await this.toolRegistry.executeTool(ownerId, 'get_recent_detections', {
        ...(sanitized.blockId ? { blockId: sanitized.blockId } : {}),
        limit: 20,
      });
      if (!detRes.ok) {
        throw new ForbiddenException('Referensi deteksi tidak dapat diverifikasi untuk akun Anda.');
      }
      const detList = (detRes.data as { detections?: Array<{ id?: string; blockId?: string; storagePath?: string }> } | undefined)?.detections ?? [];
      const matched = detList.find((d) => d.id === sanitized.detectionId);
      if (!matched) {
        throw new ForbiddenException(
          'Referensi deteksi foto tidak ditemukan atau bukan milik akun Anda.',
        );
      }
      if (matched.storagePath) {
        this.validateStoragePathOwnership(ownerId, matched.storagePath);
        sanitized.storagePath = matched.storagePath;
      }
      if (!sanitized.blockId && matched.blockId) {
        sanitized.blockId = matched.blockId;
      }
    }

    return sanitized;
  }

  async listConversations(ownerId: string) {
    return this.persistence.listConversations(ownerId, 30);
  }

  async createConversation(ownerId: string, title?: string, initialContext?: ConversationContextState) {
    const cleanTitle = title?.trim() || 'Percakapan TaniPilot AI';
    return this.persistence.createConversation({
      ownerId,
      title: cleanTitle.slice(0, 150),
      initialContext,
    });
  }

  async getConversationOwned(ownerId: string, id: string) {
    const conversation = await this.persistence.getConversationById(id);
    if (!conversation) {
      throw new NotFoundException('Percakapan AI tidak ditemukan.');
    }
    if (conversation.ownerId !== ownerId) {
      throw new ForbiddenException('Anda tidak memiliki akses ke percakapan ini.');
    }
    return {
      ...conversation,
      messages: conversation.messages.map((message) => {
        const meta = message.metadata as Record<string, unknown> | null | undefined;
        if (!meta || !Array.isArray(meta.toolExecutions)) {
          return message;
        }
        const safeExecs = meta.toolExecutions
          .map((exec) => sanitizePersistedToolExecution(exec))
          .filter((exec): exec is NonNullable<typeof exec> => exec !== null);
        return {
          ...message,
          metadata: {
            ...meta,
            toolExecutions: safeExecs,
          },
        };
      }),
    };
  }

  async renameConversation(ownerId: string, id: string, title: string) {
    await this.getConversationOwned(ownerId, id);
    return this.persistence.updateConversationTitle(ownerId, id, title);
  }

  async deleteConversation(ownerId: string, id: string) {
    await this.getConversationOwned(ownerId, id);
    const deleted = await this.persistence.deleteConversation(ownerId, id);
    return { deleted, id };
  }

  async sendMessage(ownerId: string, payload: SendChatMessageInput) {
    this.orchestrator.enforceRateLimit(ownerId);

    const cleanMessage = payload.message.trim();
    const existingConversation = payload.conversationId
      ? await this.getConversationOwned(ownerId, payload.conversationId)
      : null;

    const priorMessages = (existingConversation?.messages ?? [])
      .filter((m) => m.role === 'USER' || m.role === 'ASSISTANT')
      .slice(-16)
      .map((m) => ({ role: m.role, content: m.content }));

    const verifiedContextRef = await this.validateAndNormalizeContextRef(
      ownerId,
      payload.contextRef,
    );

    const mergedContext = this.memoryService.applyIncomingContext(
      existingConversation?.context ?? null,
      verifiedContextRef,
      payload.correction,
    );

    // Penanganan deterministik server-side untuk konfirmasi/pembatalan tindakan sensitif
    // (mis. adjust_inventory_stock) tanpa bergantung pada LLM.
    const existingPending = mergedContext.pendingConfirmation ?? null;
    if (existingPending && this.toolRegistry && existingConversation) {
      if (payload.cancelPendingAction) {
        const userMessage = await this.persistence.appendMessage({
          conversationId: existingConversation.id,
          ownerId,
          role: 'USER',
          content: cleanMessage,
        });
        const clearedContext: ConversationContextState = {
          ...mergedContext,
          pendingConfirmation: null,
          updatedAt: new Date().toISOString(),
        };
        const replyText = `Tindakan "${existingPending.label}" telah dibatalkan. Tidak ada perubahan stok atau data yang dijalankan.`;
        const assistantMessage = await this.persistence.appendMessage({
          conversationId: existingConversation.id,
          ownerId,
          role: 'ASSISTANT',
          content: replyText,
          metadata: {
            progressSteps: ['Membatalkan tindakan tertunda'],
            mutatedRecords: [],
            pendingConfirmation: null,
            humanApprovalRequired: false,
          },
        });
        await this.persistence.saveConversationContext(
          ownerId,
          existingConversation.id,
          clearedContext,
        );
        await this.persistence.touchConversation(existingConversation.id);
        return {
          conversationId: existingConversation.id,
          title: existingConversation.title,
          model: 'server-hitl',
          userMessage,
          assistantMessage,
          toolExecutions: [],
          createdDrafts: [],
          mutatedRecords: [] as MutatedDataRecordSummary[],
          pendingConfirmation: null as PendingActionConfirmation | null,
          context: clearedContext,
          sourcesUsed: [],
          dataGaps: [],
          progressSteps: ['Membatalkan tindakan tertunda'],
          clarificationQuestions: [],
          humanApprovalRequired: false,
        };
      }

      const isExplicitConfirm =
        payload.confirmPendingAction === true || AFFIRMATIVE_CONFIRM_PATTERN.test(cleanMessage);
      if (isExplicitConfirm) {
        const userMessage = await this.persistence.appendMessage({
          conversationId: existingConversation.id,
          ownerId,
          role: 'USER',
          content: cleanMessage,
        });
        const execResult = await this.toolRegistry.runWithTurnContext(
          {
            ownerId,
            requestId: `confirm-${existingPending.id}`,
            confirmPendingAction: true,
          },
          () =>
            this.toolRegistry!.executeTool(
              ownerId,
              existingPending.toolName,
              existingPending.args,
            ),
        );

        const mutatedRecords: MutatedDataRecordSummary[] = [];
        if (
          execResult.ok &&
          execResult.data &&
          typeof execResult.data === 'object' &&
          'mutatedRecord' in execResult.data
        ) {
          const rec = (execResult.data as { mutatedRecord?: MutatedDataRecordSummary })
            .mutatedRecord;
          if (rec?.id) mutatedRecords.push(rec);
        }

        const notice =
          execResult.ok &&
          execResult.data &&
          typeof execResult.data === 'object' &&
          typeof (execResult.data as { notice?: unknown }).notice === 'string'
            ? (execResult.data as { notice: string }).notice
            : execResult.ok
              ? `Tindakan "${existingPending.label}" berhasil dijalankan.`
              : `Tindakan "${existingPending.label}" gagal dijalankan: ${execResult.error ?? 'Kesalahan tidak diketahui.'}`;

        const clearedContext: ConversationContextState = {
          ...mergedContext,
          pendingConfirmation: null,
          updatedAt: new Date().toISOString(),
        };

        const safeExecResult = toPublicToolExecutionEvidence(execResult);
        await this.persistence.appendMessage({
          conversationId: existingConversation.id,
          ownerId,
          role: 'TOOL',
          content: `Menjalankan konfirmasi ${existingPending.label}`,
          metadata: { toolExecutions: [safeExecResult] },
        });
        const assistantMessage = await this.persistence.appendMessage({
          conversationId: existingConversation.id,
          ownerId,
          role: 'ASSISTANT',
          content: notice,
          metadata: {
            toolExecutions: [safeExecResult],
            mutatedRecords,
            pendingConfirmation: null,
            progressSteps: ['Memverifikasi konfirmasi pengguna', existingPending.label],
            dataGaps: execResult.ok ? [] : [execResult.error ?? 'Eksekusi gagal.'],
            humanApprovalRequired: false,
          },
        });
        await this.persistence.saveConversationContext(
          ownerId,
          existingConversation.id,
          clearedContext,
        );
        await this.persistence.touchConversation(existingConversation.id);
        return {
          conversationId: existingConversation.id,
          title: existingConversation.title,
          model: 'server-hitl',
          userMessage,
          assistantMessage,
          toolExecutions: [safeExecResult],
          createdDrafts: [],
          mutatedRecords,
          pendingConfirmation: null as PendingActionConfirmation | null,
          context: clearedContext,
          sourcesUsed: execResult.ok
            ? [
                {
                  toolName: execResult.toolName,
                  label: execResult.sourceLabel,
                  status: 'USED' as const,
                  ownerModule: execResult.ownerModule,
                },
              ]
            : [],
          dataGaps: execResult.ok ? [] : [execResult.error ?? 'Eksekusi gagal.'],
          progressSteps: ['Memverifikasi konfirmasi pengguna', existingPending.label],
          clarificationQuestions: [],
          humanApprovalRequired: false,
        };
      }
    }

    // Jalankan orchestrator SEBELUM menyimpan pesan/percakapan baru agar kegagalan
    // sementara (mis. Gemini 503/429) tidak meninggalkan pesan duplikat atau percakapan kosong.
    const agentResult = await this.orchestrator.runChatTurn({
      ownerId,
      history: priorMessages,
      userMessage: cleanMessage,
      context: mergedContext,
      hasAttachedPhoto: Boolean(
        verifiedContextRef?.detectionId || verifiedContextRef?.storagePath,
      ),
      correctionNote: payload.correction?.note,
      confirmPendingAction: false,
    });

    const conversation =
      existingConversation ??
      (await this.createConversation(
        ownerId,
        cleanMessage.length > 60 ? `${cleanMessage.slice(0, 57)}...` : cleanMessage,
      ));

    const userMessage = await this.persistence.appendMessage({
      conversationId: conversation.id,
      ownerId,
      role: 'USER',
      content: cleanMessage,
      metadata:
        verifiedContextRef || payload.correction
          ? {
              ...(verifiedContextRef ? { contextRef: verifiedContextRef } : {}),
              ...(payload.correction ? { correction: payload.correction } : {}),
            }
          : null,
    });

    const updatedContext = this.memoryService.applyTurnResults(
      mergedContext,
      agentResult.toolExecutions,
      agentResult.replyText,
      agentResult.clarificationQuestions,
    );

    // Tampilkan kartu activeAnalysis hanya jika analisis baru dilakukan atau memang relevan dengan giliran ini
    const hasFreshAnalysis =
      Boolean(verifiedContextRef?.analysisSummary) ||
      agentResult.toolExecutions.some(
        (exec) =>
          exec.ok &&
          (exec.toolName === 'analyze_plant_image' ||
            (exec.toolName === 'get_recent_detections' &&
              Array.isArray((exec.data as { detections?: unknown[] } | undefined)?.detections) &&
              ((exec.data as { detections?: unknown[] }).detections?.length ?? 0) > 0)),
      );
    const isAnalysisRelevantIntent =
      agentResult.plan?.intent === 'PLANT_HEALTH_ASSESSMENT' ||
      agentResult.plan?.intent === 'ACTION_RECOMMENDATION';
    const messageActiveAnalysis =
      updatedContext.lastAnalysisResult && (hasFreshAnalysis || isAnalysisRelevantIntent)
        ? updatedContext.lastAnalysisResult
        : null;

    const publicToolExecutions = agentResult.toolExecutions.map((exec) =>
      toPublicToolExecutionEvidence(exec),
    );

    if (publicToolExecutions.length > 0) {
      await this.persistence.appendMessage({
        conversationId: conversation.id,
        ownerId,
        role: 'TOOL',
        content: `Menjalankan ${publicToolExecutions.length} pemeriksaan data`,
        metadata: {
          traceId: agentResult.traceId,
          toolExecutions: publicToolExecutions,
        },
      });
    }

    const assistantPlanSummary = agentResult.plan
      ? {
          traceId: agentResult.plan.traceId,
          intent: agentResult.plan.intent,
          complexity: agentResult.plan.complexity,
          knownContext: agentResult.plan.knownContext,
          informationNeeds: agentResult.plan.informationNeeds,
          steps: agentResult.plan.steps.map((s) => ({
            id: s.id,
            label: s.label,
            reason: s.reason,
            suggestedTools: s.suggestedTools,
            required: s.required,
          })),
          requiresHumanApprovalNotice: agentResult.plan.requiresHumanApprovalNotice,
        }
      : null;

    const assistantMessage = await this.persistence.appendMessage({
      conversationId: conversation.id,
      ownerId,
      role: 'ASSISTANT',
      content: agentResult.replyText,
      metadata: {
        traceId: agentResult.traceId,
        model: agentResult.model,
        modelsUsed: agentResult.modelsUsed ?? [agentResult.model],
        iterationsUsed: agentResult.iterationsUsed,
        totalToolCalls: agentResult.totalToolCalls ?? agentResult.toolExecutions.length,
        plan: assistantPlanSummary,
        progressSteps: agentResult.progressSteps,
        sourcesUsed: agentResult.sourcesUsed,
        dataGaps: agentResult.dataGaps,
        clarificationQuestions: agentResult.clarificationQuestions,
        humanApprovalRequired: agentResult.humanApprovalRequired,
        createdDrafts: agentResult.createdDrafts,
        updatedDrafts: agentResult.updatedDrafts ?? [],
        submittedDrafts: agentResult.submittedDrafts ?? [],
        mutatedRecords: agentResult.mutatedRecords,
        referenceImages: agentResult.referenceImages,
        pendingConfirmation: agentResult.pendingConfirmation ?? null,
        toolExecutions: publicToolExecutions,
        activeAnalysis: messageActiveAnalysis,
      },
    });

    await this.persistence.saveConversationContext(ownerId, conversation.id, updatedContext);
    await this.persistence.touchConversation(conversation.id);
    return {
      conversationId: conversation.id,
      title: conversation.title,
      model: agentResult.model,
      modelsUsed: agentResult.modelsUsed ?? [agentResult.model],
      iterationsUsed: agentResult.iterationsUsed,
      totalToolCalls: agentResult.totalToolCalls ?? publicToolExecutions.length,
      traceId: agentResult.traceId,
      plan: assistantPlanSummary,
      userMessage,
      assistantMessage,
      toolExecutions: publicToolExecutions,
      createdDrafts: agentResult.createdDrafts,
      updatedDrafts: agentResult.updatedDrafts ?? [],
      submittedDrafts: agentResult.submittedDrafts ?? [],
      mutatedRecords: agentResult.mutatedRecords,
      referenceImages: agentResult.referenceImages,
      pendingConfirmation: agentResult.pendingConfirmation ?? null,
      context: updatedContext,
      sourcesUsed: agentResult.sourcesUsed,
      dataGaps: agentResult.dataGaps,
      progressSteps: agentResult.progressSteps,
      clarificationQuestions: agentResult.clarificationQuestions,
      humanApprovalRequired: agentResult.humanApprovalRequired,
    };
  }
}

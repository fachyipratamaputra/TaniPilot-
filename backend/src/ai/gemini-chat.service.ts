import { Injectable } from '@nestjs/common';
import { MessageRole } from '../common/domain.enums';
import { ConversationsRepository } from '../database/repositories/conversations.repository';
import { AgentOrchestratorService } from './agent-orchestrator.service';

@Injectable()
export class GeminiChatService {
  constructor(
    private readonly conversations: ConversationsRepository,
    private readonly orchestrator: AgentOrchestratorService,
  ) {}

  async listConversations(ownerId: string) {
    const conversations = await this.conversations.listConversations(ownerId, 30);

    return Promise.all(
      conversations.map(async (c) => {
        const { messageCount, lastMessage } = await this.conversations.getMessageSummary(
          ownerId,
          c.id,
        );
        return {
          id: c.id,
          ownerId: c.ownerId,
          title: c.title,
          createdAt: c.createdAt,
          updatedAt: c.updatedAt,
          messageCount,
          lastMessage: lastMessage
            ? {
                id: lastMessage.id,
                role: lastMessage.role,
                content: lastMessage.content,
                createdAt: lastMessage.createdAt,
              }
            : null,
        };
      }),
    );
  }

  async createConversation(ownerId: string, title?: string) {
    const cleanTitle = title?.trim() || 'Percakapan TaniPilot AI';
    return this.conversations.createConversation(ownerId, cleanTitle.slice(0, 150));
  }

  async getConversationOwned(ownerId: string, id: string) {
    const conversation = await this.conversations.getConversation(ownerId, id);
    const messages = await this.conversations.listMessages(ownerId, conversation.id);
    return { ...conversation, messages };
  }

  async sendMessage(
    ownerId: string,
    payload: { conversationId?: string; message: string },
  ) {
    this.orchestrator.enforceRateLimit(ownerId);

    const cleanMessage = payload.message.trim();
    const conversation = payload.conversationId
      ? await this.getConversationOwned(ownerId, payload.conversationId)
      : await this.createConversation(
          ownerId,
          cleanMessage.length > 60 ? `${cleanMessage.slice(0, 57)}...` : cleanMessage,
        );

    const priorMessages =
      'messages' in conversation && Array.isArray(conversation.messages)
        ? conversation.messages
            .filter((m) => m.role === MessageRole.USER || m.role === MessageRole.ASSISTANT)
            .slice(-16)
            .map((m) => ({ role: m.role, content: m.content }))
        : [];

    const userMessage = await this.conversations.appendMessage(ownerId, conversation.id, {
      role: MessageRole.USER,
      content: cleanMessage,
    });

    const agentResult = await this.orchestrator.runChatTurn({
      ownerId,
      history: priorMessages,
      userMessage: cleanMessage,
    });

    if (agentResult.toolExecutions.length > 0) {
      await this.conversations.appendMessage(ownerId, conversation.id, {
        role: MessageRole.TOOL,
        content: `Menjalankan ${agentResult.toolExecutions.length} tool: ${agentResult.toolExecutions
          .map((t) => `${t.toolName}(${t.ok ? 'ok' : 'error'})`)
          .join(', ')}`,
        metadata: { toolExecutions: agentResult.toolExecutions },
      });
    }

    const assistantMessage = await this.conversations.appendMessage(ownerId, conversation.id, {
      role: MessageRole.ASSISTANT,
      content: agentResult.replyText,
      metadata: {
        model: agentResult.model,
        iterationsUsed: agentResult.iterationsUsed,
        toolExecutions: agentResult.toolExecutions,
        createdDrafts: agentResult.createdDrafts,
      },
    });

    return {
      conversationId: conversation.id,
      title: conversation.title,
      model: agentResult.model,
      userMessage,
      assistantMessage,
      toolExecutions: agentResult.toolExecutions,
      createdDrafts: agentResult.createdDrafts,
    };
  }
}

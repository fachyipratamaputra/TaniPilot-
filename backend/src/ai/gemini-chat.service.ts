import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { MessageRole, Prisma } from '../generated/prisma/client';
import { PrismaService } from '../database/prisma.service';
import { AgentOrchestratorService } from './agent-orchestrator.service';

@Injectable()
export class GeminiChatService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly orchestrator: AgentOrchestratorService,
  ) {}

  async listConversations(ownerId: string) {
    const conversations = await this.prisma.aIConversation.findMany({
      where: { ownerId },
      include: {
        _count: { select: { messages: true } },
        messages: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { id: true, role: true, content: true, createdAt: true },
        },
      },
      orderBy: { updatedAt: 'desc' },
      take: 30,
    });

    return conversations.map((c) => ({
      id: c.id,
      ownerId: c.ownerId,
      title: c.title,
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
      messageCount: c._count.messages,
      lastMessage: c.messages[0] ?? null,
    }));
  }

  async createConversation(ownerId: string, title?: string) {
    const cleanTitle = title?.trim() || 'Percakapan TaniPilot AI';
    return this.prisma.aIConversation.create({
      data: {
        ownerId,
        title: cleanTitle.slice(0, 150),
      },
    });
  }

  async getConversationOwned(ownerId: string, id: string) {
    const conversation = await this.prisma.aIConversation.findUnique({
      where: { id },
      include: {
        messages: {
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    if (!conversation) {
      throw new NotFoundException('Percakapan AI tidak ditemukan.');
    }
    if (conversation.ownerId !== ownerId) {
      throw new ForbiddenException('Anda tidak memiliki akses ke percakapan ini.');
    }

    return conversation;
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

    const userMessage = await this.prisma.aIMessage.create({
      data: {
        conversationId: conversation.id,
        role: MessageRole.USER,
        content: cleanMessage,
      },
    });

    const agentResult = await this.orchestrator.runChatTurn({
      ownerId,
      history: priorMessages,
      userMessage: cleanMessage,
    });

    if (agentResult.toolExecutions.length > 0) {
      await this.prisma.aIMessage.create({
        data: {
          conversationId: conversation.id,
          role: MessageRole.TOOL,
          content: `Menjalankan ${agentResult.toolExecutions.length} tool: ${agentResult.toolExecutions
            .map((t) => `${t.toolName}(${t.ok ? 'ok' : 'error'})`)
            .join(', ')}`,
          metadata: {
            toolExecutions: agentResult.toolExecutions,
          } as unknown as Prisma.InputJsonValue,
        },
      });
    }

    const assistantMessage = await this.prisma.aIMessage.create({
      data: {
        conversationId: conversation.id,
        role: MessageRole.ASSISTANT,
        content: agentResult.replyText,
        metadata: {
          model: agentResult.model,
          iterationsUsed: agentResult.iterationsUsed,
          toolExecutions: agentResult.toolExecutions,
          createdDrafts: agentResult.createdDrafts,
        } as unknown as Prisma.InputJsonValue,
      },
    });

    await this.prisma.aIConversation.update({
      where: { id: conversation.id },
      data: { updatedAt: new Date() },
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

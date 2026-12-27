import { Injectable } from '@nestjs/common';
import { MessageRole } from '../../common/domain.enums';
import { ConversationsRepository } from '../../database/repositories/conversations.repository';
import {
  AppendMessageInput,
  ConversationContextState,
  ConversationMessageRecord,
  ConversationMessageRole,
  ConversationPersistencePort,
  ConversationRecord,
  ConversationSummaryRecord,
  CreateConversationInput,
} from '../contracts/conversation-persistence.port';

const CONTEXT_SNAPSHOT_MARKER = '__TANIPILOT_CONTEXT_SNAPSHOT__';

/**
 * Adapter Persistence Percakapan AI berbasis Firebase Cloud Firestore.
 *
 * Memakai ConversationsRepository milik Bella sehingga seluruh struktur koleksi
 * (`ai_conversations` dan `ai_messages`), isolasi ownerId, encoding JSON, serta
 * pembatas ukuran dokumen Firestore (fitMetadata/fitContent) tetap terjaga.
 */
@Injectable()
export class FirestoreConversationPersistenceAdapter implements ConversationPersistencePort {
  constructor(private readonly conversations: ConversationsRepository) {}

  async listConversations(ownerId: string, limit = 30): Promise<ConversationSummaryRecord[]> {
    const items = await this.conversations.listConversations(ownerId, limit);

    return Promise.all(
      items.map(async (conversation) => {
        const allMessages = await this.conversations.listMessages(ownerId, conversation.id);
        const visibleMessages = allMessages.filter(
          (msg) => !(msg.role === MessageRole.SYSTEM && msg.content === CONTEXT_SNAPSHOT_MARKER),
        );
        const latest = visibleMessages[visibleMessages.length - 1] ?? null;

        return {
          id: conversation.id,
          ownerId: conversation.ownerId,
          title: conversation.title,
          createdAt: conversation.createdAt,
          updatedAt: conversation.updatedAt,
          messageCount: visibleMessages.length,
          lastMessage: latest
            ? {
                id: latest.id,
                role: latest.role as ConversationMessageRole,
                content: latest.content,
                createdAt: latest.createdAt,
              }
            : null,
        };
      }),
    );
  }

  async createConversation(input: CreateConversationInput): Promise<ConversationRecord> {
    const cleanTitle = input.title.trim().slice(0, 150) || 'Percakapan TaniPilot AI';
    const created = await this.conversations.createConversation(input.ownerId, cleanTitle);

    if (input.initialContext) {
      await this.saveConversationContext(input.ownerId, created.id, input.initialContext);
    }

    return {
      id: created.id,
      ownerId: created.ownerId,
      title: created.title,
      createdAt: created.createdAt,
      updatedAt: created.updatedAt,
      context: input.initialContext ?? null,
      messages: [],
    };
  }

  async getConversationById(id: string): Promise<ConversationRecord | null> {
    const conversation = await this.conversations.findConversationById(id);
    if (!conversation) {
      return null;
    }

    const rawMessages = await this.conversations.listMessages(
      conversation.ownerId,
      conversation.id,
    );

    let latestContext: ConversationContextState | null = null;
    const visibleMessages: ConversationMessageRecord[] = [];

    for (const msg of rawMessages) {
      if (msg.role === MessageRole.SYSTEM && msg.content === CONTEXT_SNAPSHOT_MARKER) {
        const meta = msg.metadata as { context?: ConversationContextState } | null;
        if (meta?.context) {
          latestContext = meta.context;
        }
        continue;
      }

      visibleMessages.push({
        id: msg.id,
        conversationId: msg.conversationId,
        role: msg.role as ConversationMessageRole,
        content: msg.content,
        metadata: (msg.metadata as Record<string, unknown> | null) ?? null,
        createdAt: msg.createdAt,
      });
    }

    return {
      id: conversation.id,
      ownerId: conversation.ownerId,
      title: conversation.title,
      createdAt: conversation.createdAt,
      updatedAt: conversation.updatedAt,
      context: latestContext,
      messages: visibleMessages,
    };
  }

  async appendMessage(input: AppendMessageInput): Promise<ConversationMessageRecord> {
    const created = await this.conversations.appendMessage(
      input.ownerId,
      input.conversationId,
      {
        role: input.role as MessageRole,
        content: input.content,
        metadata: input.metadata ?? null,
      },
    );

    return {
      id: created.id,
      conversationId: created.conversationId,
      role: created.role as ConversationMessageRole,
      content: created.content,
      metadata: (created.metadata as Record<string, unknown> | null) ?? null,
      createdAt: created.createdAt,
    };
  }

  async updateConversationTitle(
    ownerId: string,
    conversationId: string,
    title: string,
  ): Promise<ConversationSummaryRecord> {
    const updated = await this.conversations.updateTitle(ownerId, conversationId, title);
    const allMessages = await this.conversations.listMessages(ownerId, updated.id);
    const visibleMessages = allMessages.filter(
      (msg) => !(msg.role === MessageRole.SYSTEM && msg.content === CONTEXT_SNAPSHOT_MARKER),
    );
    const latest = visibleMessages[visibleMessages.length - 1] ?? null;

    return {
      id: updated.id,
      ownerId: updated.ownerId,
      title: updated.title,
      createdAt: updated.createdAt,
      updatedAt: updated.updatedAt,
      messageCount: visibleMessages.length,
      lastMessage: latest
        ? {
            id: latest.id,
            role: latest.role as ConversationMessageRole,
            content: latest.content,
            createdAt: latest.createdAt,
          }
        : null,
    };
  }

  async saveConversationContext(
    ownerId: string,
    conversationId: string,
    context: ConversationContextState,
  ): Promise<void> {
    await this.conversations.upsertSystemMessageByMarker(
      ownerId,
      conversationId,
      CONTEXT_SNAPSHOT_MARKER,
      { context },
    );
  }

  async deleteConversation(ownerId: string, conversationId: string): Promise<boolean> {
    return this.conversations.deleteConversation(ownerId, conversationId);
  }

  async touchConversation(conversationId: string): Promise<void> {
    await this.conversations.touchConversation(conversationId);
  }
}

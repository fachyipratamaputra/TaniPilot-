import { Injectable } from '@nestjs/common';
import type { MessageRole } from '../../common/domain.enums';
import { COLLECTIONS } from '../firestore/collections';
import { encodeJson, newId, normalizeId, now } from '../firestore/codec';
import type { AiConversation, AiMessage } from '../firestore/entities';
import { FirestoreService } from '../firestore/firestore.service';
import { BaseRepository } from './base.repository';

export const CONVERSATION_MESSAGES = {
  notFound: 'Percakapan AI tidak ditemukan.',
  forbidden: 'Anda tidak memiliki akses ke percakapan ini.',
};

/** Batas dokumen Firestore 1 MiB; sisakan ruang untuk field lain. */
const MAX_METADATA_BYTES = 700_000;
const MAX_CONTENT_BYTES = 200_000;

/**
 * jsonb tidak punya batas 1 MiB. Bila metadata terlalu besar, isi hasil tool dibuang dari salinan
 * yang disimpan (respons request yang sedang berjalan tidak berubah).
 */
export function fitMetadata(metadata: unknown): unknown {
  const size = (value: unknown) => Buffer.byteLength(JSON.stringify(value ?? null));
  if (size(metadata) <= MAX_METADATA_BYTES) return metadata;
  const record = metadata as { toolExecutions?: Array<Record<string, unknown>> };
  const trimmed = {
    ...record,
    truncated: true,
    toolExecutions: record.toolExecutions?.map((t) => ({
      toolName: t.toolName,
      ok: t.ok,
      data: { truncated: true },
    })),
    createdDrafts: [],
  };
  return size(trimmed) <= MAX_METADATA_BYTES ? trimmed : { truncated: true };
}

function fitContent(content: string): string {
  const bytes = Buffer.from(content);
  return bytes.length <= MAX_CONTENT_BYTES
    ? content
    : `${bytes.subarray(0, MAX_CONTENT_BYTES).toString('utf8')}\n[dipotong]`;
}

@Injectable()
export class ConversationsRepository extends BaseRepository {
  constructor(firestore: FirestoreService) {
    super(firestore);
  }

  getConversation(ownerId: string, id: string): Promise<AiConversation> {
    return this.getOwned<AiConversation>(
      COLLECTIONS.aiConversations,
      ownerId,
      id,
      CONVERSATION_MESSAGES,
    );
  }

  /** Ambil percakapan tanpa validasi kepemilikan (digunakan oleh port adapter; service wajib memvalidasi ownerId). */
  findConversationById(id: string): Promise<AiConversation | null> {
    return this.findById<AiConversation>(COLLECTIONS.aiConversations, id);
  }

  listConversations(ownerId: string, limit: number): Promise<AiConversation[]> {
    return this.list<AiConversation>(
      this.ownedBy(COLLECTIONS.aiConversations, ownerId).orderBy('updatedAt', 'desc').limit(limit),
    );
  }

  private messagesOf(conversationId: string) {
    return this.col(COLLECTIONS.aiMessages).where(
      'conversationId',
      '==',
      normalizeId(conversationId),
    );
  }

  /** Riwayat pesan urut dari yang terlama. */
  async listMessages(ownerId: string, conversationId: string): Promise<AiMessage[]> {
    await this.getConversation(ownerId, conversationId);
    return this.list<AiMessage>(this.messagesOf(conversationId).orderBy('createdAt', 'asc'));
  }

  async getMessageSummary(ownerId: string, conversationId: string) {
    await this.getConversation(ownerId, conversationId);
    const [messageCount, latest] = await Promise.all([
      this.count(this.messagesOf(conversationId)),
      this.list<AiMessage>(this.messagesOf(conversationId).orderBy('createdAt', 'desc').limit(1)),
    ]);
    return { messageCount, lastMessage: latest[0] ?? null };
  }

  async createConversation(ownerId: string, title: string): Promise<AiConversation> {
    this.requireOwnerId(ownerId);
    const timestamp = now();
    const conversation: AiConversation = {
      id: newId(),
      ownerId,
      title,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    await this.ref(COLLECTIONS.aiConversations, conversation.id).create(conversation);
    return conversation;
  }

  /** Tambah pesan dan perbarui updatedAt percakapan secara atomik. */
  appendMessage(
    ownerId: string,
    conversationId: string,
    input: { role: MessageRole; content: string; metadata?: unknown },
  ): Promise<AiMessage> {
    return this.db.runTransaction(async (tx) => {
      const conversation = await this.getOwned<AiConversation>(
        COLLECTIONS.aiConversations,
        ownerId,
        conversationId,
        CONVERSATION_MESSAGES,
        tx,
      );
      const message: AiMessage = {
        id: newId(),
        conversationId: conversation.id,
        role: input.role,
        content: fitContent(input.content),
        metadata: input.metadata ?? null,
        createdAt: now(),
      };
      tx.create(this.ref(COLLECTIONS.aiMessages, message.id), {
        ...message,
        metadata: encodeJson(fitMetadata(message.metadata)),
      });
      tx.update(this.ref(COLLECTIONS.aiConversations, conversation.id), {
        updatedAt: message.createdAt,
      });
      return message;
    });
  }

  /** Perbarui judul percakapan milik ownerId secara atomik. */
  updateTitle(ownerId: string, conversationId: string, title: string): Promise<AiConversation> {
    return this.db.runTransaction(async (tx) => {
      const conversation = await this.getOwned<AiConversation>(
        COLLECTIONS.aiConversations,
        ownerId,
        conversationId,
        CONVERSATION_MESSAGES,
        tx,
      );
      const cleanTitle = title.trim().slice(0, 150) || 'Percakapan TaniPilot AI';
      const updatedAt = now();
      tx.update(this.ref(COLLECTIONS.aiConversations, conversation.id), {
        title: cleanTitle,
        updatedAt,
      });
      return { ...conversation, title: cleanTitle, updatedAt };
    });
  }

  /** Perbarui timestamp updatedAt percakapan. */
  async touchConversation(conversationId: string): Promise<void> {
    await this.ref(COLLECTIONS.aiConversations, conversationId).update({
      updatedAt: now(),
    });
  }

  /**
   * Simpan atau perbarui pesan SYSTEM khusus (mis. snapshot konteks percakapan)
   * tanpa membuat index komposit tambahan atau menimpa riwayat chat pengguna.
   */
  async upsertSystemMessageByMarker(
    ownerId: string,
    conversationId: string,
    marker: string,
    metadata: unknown,
  ): Promise<void> {
    await this.db.runTransaction(async (tx) => {
      const conversation = await this.getOwned<AiConversation>(
        COLLECTIONS.aiConversations,
        ownerId,
        conversationId,
        CONVERSATION_MESSAGES,
        tx,
      );
      const allMessages = await this.list<AiMessage>(this.messagesOf(conversation.id), tx);
      const existingSnapshot = allMessages
        .filter((m) => m.role === 'SYSTEM' && m.content === marker)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];

      const encodedMetadata = encodeJson(fitMetadata(metadata));
      if (existingSnapshot) {
        tx.update(this.ref(COLLECTIONS.aiMessages, existingSnapshot.id), {
          metadata: encodedMetadata,
        });
        return;
      }

      const snapshot: AiMessage = {
        id: newId(),
        conversationId: conversation.id,
        role: 'SYSTEM',
        content: marker,
        metadata: metadata ?? null,
        createdAt: now(),
      };
      tx.create(this.ref(COLLECTIONS.aiMessages, snapshot.id), {
        ...snapshot,
        metadata: encodedMetadata,
      });
    });
  }

  /** Hapus percakapan beserta seluruh pesannya milik ownerId (batch aman untuk percakapan panjang). */
  async deleteConversation(ownerId: string, conversationId: string): Promise<boolean> {
    const conversation = await this.getConversation(ownerId, conversationId);
    const messagesSnap = await this.messagesOf(conversation.id).get();
    const refsToDelete = [
      ...messagesSnap.docs.map((doc) => doc.ref),
      this.ref(COLLECTIONS.aiConversations, conversation.id),
    ];

    const CHUNK_SIZE = 400;
    for (let i = 0; i < refsToDelete.length; i += CHUNK_SIZE) {
      const batch = this.db.batch();
      for (const ref of refsToDelete.slice(i, i + CHUNK_SIZE)) {
        batch.delete(ref);
      }
      await batch.commit();
    }
    return true;
  }
}

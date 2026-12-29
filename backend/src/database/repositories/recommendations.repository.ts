import { createHash } from 'crypto';
import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { FieldValue } from 'firebase-admin/firestore';
import { COLLECTIONS } from '../firestore/collections';
import { encodeJson, normalizeId } from '../firestore/codec';
import type {
  Block,
  Orchard,
  RecommendationContent,
  RecommendationContext,
  RecommendationFeedback,
  RecommendationSession,
} from '../firestore/entities';
import { FirestoreService } from '../firestore/firestore.service';
import { ActivityRepository } from './activity.repository';
import { BaseRepository } from './base.repository';
import { BLOCK_MESSAGES, ORCHARD_MESSAGES } from './farm.repository';

export const RECOMMENDATION_MESSAGES = {
  notFound: 'Riwayat rekomendasi tidak ditemukan.',
  forbidden: 'Anda tidak memiliki akses ke riwayat rekomendasi ini.',
};

const MAX_TEXT = 4000;

export interface NewRecommendation {
  /** Dibuat sekali per permintaan dan dipakai lagi saat retry. */
  requestId: string;
  orchardId: string;
  blockId?: string | null;
  context?: Partial<RecommendationContext>;
  recommendation: Partial<RecommendationContent>;
  isSimulation?: boolean;
}

export interface FeedbackInput {
  feedbackId: string;
  type: RecommendationFeedback['type'];
  note?: string | null;
}

export type Reassess = (session: RecommendationSession) => Promise<Partial<RecommendationContent>>;

export interface RecommendationResult {
  session: RecommendationSession;
  /** true = kiriman ulang; tidak ada yang ditulis. */
  replayed: boolean;
}

function requireKey(value: string, name: string): string {
  const key = value?.trim();
  if (!key || key.length > 200) throw new BadRequestException(`${name} wajib diisi.`);
  return key;
}

function toContent(input: Partial<RecommendationContent>): RecommendationContent {
  const text = (value: string | null | undefined) => value?.trim().slice(0, MAX_TEXT) || null;
  const summary = text(input?.summary);
  if (!summary) throw new BadRequestException('Ringkasan rekomendasi wajib diisi.');
  return {
    summary,
    irrigation: text(input.irrigation),
    fertilization: text(input.fertilization),
    disease: text(input.disease),
  };
}

/**
 * Riwayat rekomendasi: awal -> konfirmasi/koreksi -> akhir, dalam satu dokumen.
 * `ownerId` selalu dari sesi login. Rekomendasi awal tidak pernah diubah setelah disimpan.
 */
@Injectable()
export class RecommendationsRepository extends BaseRepository {
  constructor(
    firestore: FirestoreService,
    private readonly activity: ActivityRepository,
  ) {
    super(firestore);
  }

  get(ownerId: string, id: string): Promise<RecommendationSession> {
    return this.getOwned<RecommendationSession>(
      COLLECTIONS.recommendationSessions,
      ownerId,
      id,
      RECOMMENDATION_MESSAGES,
    );
  }

  /** Terbaru dahulu. */
  async listSessions(ownerId: string, orchardId?: string): Promise<RecommendationSession[]> {
    let query = this.ownedBy(COLLECTIONS.recommendationSessions, ownerId);
    if (orchardId) query = query.where('orchardId', '==', normalizeId(orchardId));
    const sessions = await this.list<RecommendationSession>(query);
    return sessions.sort((a, b) => b.initialAt.getTime() - a.initialAt.getTime());
  }

  async start(ownerId: string, input: NewRecommendation): Promise<RecommendationResult> {
    this.requireOwnerId(ownerId);
    const requestId = requireKey(input.requestId, 'requestId');
    const initialRecommendation = toContent(input.recommendation);
    // ID diturunkan dari pemilik + requestId: retry mengenai dokumen yang sama,
    // dan requestId yang sama milik pengguna lain tidak bertabrakan.
    const id = createHash('sha256').update(`${ownerId}\n${requestId}`).digest('hex');
    const ref = this.ref(COLLECTIONS.recommendationSessions, id);

    const replayed = await this.db.runTransaction(async (tx) => {
      const existing = await this.findById<RecommendationSession>(
        COLLECTIONS.recommendationSessions,
        id,
        tx,
      );
      const orchard = await this.getOwned<Orchard>(
        COLLECTIONS.orchards,
        ownerId,
        input.orchardId,
        ORCHARD_MESSAGES,
        tx,
      );
      let blockId: string | null = null;
      if (input.blockId) {
        const block = await this.getOwned<Block>(
          COLLECTIONS.blocks,
          ownerId,
          input.blockId,
          BLOCK_MESSAGES,
          tx,
        );
        if (block.orchardId !== orchard.id) {
          throw new BadRequestException('Blok tidak berada di kebun tersebut.');
        }
        blockId = block.id;
      }
      if (existing) {
        if (existing.orchardId !== orchard.id || existing.blockId !== blockId) {
          throw new ConflictException('requestId sudah dipakai untuk kebun atau blok lain.');
        }
        return true;
      }
      const context = input.context ?? {};
      // Sumber dan waktu cuaca diambil dari objek WeatherService bila tidak diisi terpisah.
      const weather = (context.weather ?? {}) as { source?: string; fetchedAt?: string };
      const weatherSource = context.weatherSource ?? weather.source ?? null;
      const weatherFetchedAt = context.weatherFetchedAt ?? weather.fetchedAt ?? null;
      if (context.weather && (!weatherSource || !weatherFetchedAt)) {
        throw new BadRequestException('Data cuaca wajib menyertakan sumber dan waktu pengambilan.');
      }
      const isSimulation = input.isSimulation ?? false;
      tx.create(ref, {
        id,
        ownerId,
        orchardId: orchard.id,
        blockId,
        requestId,
        status: 'WAITING_FEEDBACK',
        context: {
          weather: encodeJson(context.weather),
          weatherSource,
          weatherFetchedAt,
          symptoms: context.symptoms ?? [],
          referenceIds: context.referenceIds ?? [],
          careRuleIds: context.careRuleIds ?? [],
          diseasePrediction: encodeJson(context.diseasePrediction),
        },
        initialRecommendation,
        initialAt: FieldValue.serverTimestamp(),
        feedback: null,
        feedbackAt: null,
        finalRecommendation: null,
        finalizedAt: null,
        lastReassessFailedAt: null,
        isSimulation,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      await this.activity.appendAuditLog(
        ownerId,
        {
          actorType: 'AI_AGENT',
          action: 'CREATE_RECOMMENDATION',
          entityType: 'RecommendationSession',
          entityId: id,
          details: {
            status: 'WAITING_FEEDBACK',
            orchardId: orchard.id,
            blockId,
            weatherSource,
            careRuleCount: (context.careRuleIds ?? []).length,
            referenceCount: (context.referenceIds ?? []).length,
            symptomCount: (context.symptoms ?? []).length,
            isSimulation,
          },
        },
        tx,
      );
      return false;
    });
    return { session: await this.get(ownerId, id), replayed };
  }

  /** Satu masukan per sesi. Kiriman ulang yang sama diabaikan; yang berbeda ditolak. */
  async submitFeedback(
    ownerId: string,
    id: string,
    input: FeedbackInput,
  ): Promise<RecommendationResult> {
    const feedbackId = requireKey(input.feedbackId, 'feedbackId');
    if (input.type !== 'CONFIRM' && input.type !== 'CORRECTION') {
      throw new BadRequestException('type harus CONFIRM atau CORRECTION.');
    }
    const note = input.note?.trim().slice(0, MAX_TEXT) || null;
    if (input.type === 'CORRECTION' && !note) {
      throw new BadRequestException('Koreksi wajib menyertakan catatan kondisi lapangan.');
    }

    const replayed = await this.db.runTransaction(async (tx) => {
      const session = await this.getOwned<RecommendationSession>(
        COLLECTIONS.recommendationSessions,
        ownerId,
        id,
        RECOMMENDATION_MESSAGES,
        tx,
      );
      if (session.feedback) {
        const same =
          session.feedback.feedbackId === feedbackId &&
          session.feedback.type === input.type &&
          session.feedback.note === note;
        if (same) return true;
        throw new ConflictException('Sesi ini sudah menerima masukan lain.');
      }
      tx.update(this.ref(COLLECTIONS.recommendationSessions, id), {
        status: 'FEEDBACK_RECEIVED',
        feedback: { feedbackId, type: input.type, note },
        feedbackAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      await this.activity.appendAuditLog(
        ownerId,
        {
          actorType: 'USER',
          action: 'SUBMIT_RECOMMENDATION_FEEDBACK',
          entityType: 'RecommendationSession',
          entityId: id,
          details: {
            previousStatus: session.status,
            status: 'FEEDBACK_RECEIVED',
            feedbackType: input.type,
            hasNote: Boolean(note),
          },
        },
        tx,
      );
      return false;
    });
    return { session: await this.get(ownerId, id), replayed };
  }

  /**
   * Jalankan penilaian ulang agent, lalu simpan hasil akhir hanya bila berhasil.
   * Bila gagal, rekomendasi awal dan masukan tetap ada dan boleh dicoba lagi.
   */
  async reassessAndFinalize(
    ownerId: string,
    id: string,
    assess: Reassess,
  ): Promise<RecommendationResult> {
    const session = await this.get(ownerId, id);
    if (session.status === 'COMPLETED') return { session, replayed: true };
    if (session.status !== 'FEEDBACK_RECEIVED') {
      throw new ConflictException('Menunggu konfirmasi atau koreksi pengguna.');
    }
    const ref = this.ref(COLLECTIONS.recommendationSessions, id);

    let finalRecommendation: RecommendationContent;
    try {
      finalRecommendation = toContent(await assess(session));
    } catch (error) {
      await this.db.runTransaction(async (tx) => {
        const current = (await tx.get(ref)).data();
        if (current?.status !== 'FEEDBACK_RECEIVED') return;
        tx.update(ref, {
          lastReassessFailedAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
      });
      throw error;
    }

    // Permintaan paralel: yang selesai lebih dulu menang, hasil akhir tidak ditimpa.
    const replayed = await this.db.runTransaction(async (tx) => {
      if ((await tx.get(ref)).data()?.status === 'COMPLETED') return true;
      tx.update(ref, {
        status: 'COMPLETED',
        finalRecommendation,
        finalizedAt: FieldValue.serverTimestamp(),
        lastReassessFailedAt: null,
        updatedAt: FieldValue.serverTimestamp(),
      });
      await this.activity.appendAuditLog(
        ownerId,
        {
          actorType: 'AI_AGENT',
          action: 'FINALIZE_RECOMMENDATION',
          entityType: 'RecommendationSession',
          entityId: id,
          details: {
            previousStatus: 'FEEDBACK_RECEIVED',
            status: 'COMPLETED',
            feedbackType: session.feedback?.type ?? null,
            isSimulation: session.isSimulation,
          },
        },
        tx,
      );
      return false;
    });
    return { session: await this.get(ownerId, id), replayed };
  }
}

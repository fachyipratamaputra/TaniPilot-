import type { Transaction } from 'firebase-admin/firestore';
import { COLLECTIONS } from '../firestore/collections';
import type { FirestoreService } from '../firestore/firestore.service';
import type { ActivityRepository } from './activity.repository';
import { RecommendationsRepository } from './recommendations.repository';

const OWNER_ID = '11111111-1111-4111-8111-111111111111';
const ORCHARD_ID = '22222222-2222-4222-8222-222222222222';
const BLOCK_ID = '33333333-3333-4333-8333-333333333333';

function createInMemoryFirestore() {
  const store = new Map<string, Map<string, Record<string, unknown>>>();

  const ensureCol = (name: string) => {
    let col = store.get(name);
    if (!col) {
      col = new Map<string, Record<string, unknown>>();
      store.set(name, col);
    }
    return col;
  };

  const makeDocRef = (colName: string, id: string) => ({
    __col: colName,
    __id: id,
    id,
    get: async () => {
      const data = ensureCol(colName).get(id);
      return { exists: Boolean(data), id, data: () => (data ? { ...data } : undefined) };
    },
  });

  const db = {
    collection: (name: string) => ({
      doc: (id: string) => makeDocRef(name, id),
    }),
    runTransaction: async <T>(fn: (tx: Transaction) => Promise<T>): Promise<T> => {
      const stagedOps: Array<() => void> = [];
      const tx = {
        get: async (ref: { __col: string; __id: string; id: string }) => {
          const data = ensureCol(ref.__col).get(ref.__id);
          return { exists: Boolean(data), id: ref.id, data: () => (data ? { ...data } : undefined) };
        },
        create: (ref: { __col: string; __id: string }, data: Record<string, unknown>) => {
          stagedOps.push(() => {
            ensureCol(ref.__col).set(ref.__id, {
              ...data,
              createdAt: data.createdAt instanceof Date ? data.createdAt : new Date(),
              updatedAt: data.updatedAt instanceof Date ? data.updatedAt : new Date(),
              initialAt: data.initialAt instanceof Date ? data.initialAt : new Date(),
              feedbackAt: data.feedbackAt ? new Date() : null,
              finalizedAt: data.finalizedAt ? new Date() : null,
            });
          });
        },
        update: (ref: { __col: string; __id: string }, patch: Record<string, unknown>) => {
          stagedOps.push(() => {
            const col = ensureCol(ref.__col);
            const current = col.get(ref.__id) ?? {};
            col.set(ref.__id, {
              ...current,
              ...patch,
              updatedAt: new Date(),
              ...(patch.feedbackAt ? { feedbackAt: new Date() } : {}),
              ...(patch.finalizedAt ? { finalizedAt: new Date() } : {}),
            });
          });
        },
      } as unknown as Transaction;

      const result = await fn(tx);
      // Commit atomic only if callback succeeded (including appendAuditLog)
      for (const op of stagedOps) {
        op();
      }
      return result;
    },
  };

  ensureCol(COLLECTIONS.orchards).set(ORCHARD_ID, {
    id: ORCHARD_ID,
    ownerId: OWNER_ID,
    name: 'Kebun Jeruk Uji',
    primaryCrop: 'CITRUS',
  });
  ensureCol(COLLECTIONS.blocks).set(BLOCK_ID, {
    id: BLOCK_ID,
    ownerId: OWNER_ID,
    orchardId: ORCHARD_ID,
    name: 'Blok A1',
    cropType: 'CITRUS',
  });

  return {
    firestore: { db } as unknown as FirestoreService,
    getDoc: (col: string, id: string) => ensureCol(col).get(id),
    countCol: (col: string) => ensureCol(col).size,
  };
}

describe('RecommendationsRepository audit logging', () => {
  const baseInput = {
    requestId: 'req-audit-1',
    orchardId: ORCHARD_ID,
    blockId: BLOCK_ID,
    isSimulation: true,
    context: {
      weather: { source: 'open-meteo', fetchedAt: '2026-12-29T00:00:00.000Z' },
      symptoms: ['bercak daun rahasia'],
      referenceIds: ['ref-1'],
      careRuleIds: ['rule-1'],
    },
    recommendation: {
      summary: 'Tunda penyiraman sambil cek kelembapan tanah.',
      irrigation: 'Tunda penyiraman.',
    },
  };

  it('writes CREATE_RECOMMENDATION, SUBMIT_RECOMMENDATION_FEEDBACK, and FINALIZE_RECOMMENDATION without duplicates or raw sensitive notes', async () => {
    const { firestore } = createInMemoryFirestore();
    const appendAuditLog = jest.fn(async () => ({ id: 'audit-id' }));
    const activity = { appendAuditLog } as unknown as ActivityRepository;
    const repo = new RecommendationsRepository(firestore, activity);

    // 1. Recommendation created
    const created = await repo.start(OWNER_ID, baseInput);
    expect(created.replayed).toBe(false);
    expect(appendAuditLog).toHaveBeenCalledTimes(1);
    expect(appendAuditLog).toHaveBeenNthCalledWith(
      1,
      OWNER_ID,
      expect.objectContaining({
        actorType: 'AI_AGENT',
        action: 'CREATE_RECOMMENDATION',
        entityType: 'RecommendationSession',
        entityId: created.session.id,
        details: expect.objectContaining({
          status: 'WAITING_FEEDBACK',
          orchardId: ORCHARD_ID,
          blockId: BLOCK_ID,
          weatherSource: 'open-meteo',
          careRuleCount: 1,
          referenceCount: 1,
          symptomCount: 1,
          isSimulation: true,
        }),
      }),
      expect.anything(),
    );

    // Replay start must NOT emit duplicate audit log
    const createdReplay = await repo.start(OWNER_ID, baseInput);
    expect(createdReplay.replayed).toBe(true);
    expect(appendAuditLog).toHaveBeenCalledTimes(1);

    // 2. Recommendation feedback recorded (must NOT store raw sensitive note in audit details)
    const secretNote = 'Tanah kering, token=AIzaSyMustNotAppearInAudit';
    const fb = await repo.submitFeedback(OWNER_ID, created.session.id, {
      feedbackId: 'fb-1',
      type: 'CORRECTION',
      note: secretNote,
    });
    expect(fb.replayed).toBe(false);
    expect(appendAuditLog).toHaveBeenCalledTimes(2);
    expect(appendAuditLog).toHaveBeenNthCalledWith(
      2,
      OWNER_ID,
      expect.objectContaining({
        actorType: 'USER',
        action: 'SUBMIT_RECOMMENDATION_FEEDBACK',
        entityType: 'RecommendationSession',
        entityId: created.session.id,
        details: {
          previousStatus: 'WAITING_FEEDBACK',
          status: 'FEEDBACK_RECEIVED',
          feedbackType: 'CORRECTION',
          hasNote: true,
        },
      }),
      expect.anything(),
    );
    expect(JSON.stringify(appendAuditLog.mock.calls)).not.toContain('AIzaSyMustNotAppearInAudit');

    // Replay feedback must NOT emit duplicate audit log
    const fbReplay = await repo.submitFeedback(OWNER_ID, created.session.id, {
      feedbackId: 'fb-1',
      type: 'CORRECTION',
      note: secretNote,
    });
    expect(fbReplay.replayed).toBe(true);
    expect(appendAuditLog).toHaveBeenCalledTimes(2);

    // 3. Reassessment failure must NOT write FINALIZE_RECOMMENDATION
    await expect(
      repo.reassessAndFinalize(OWNER_ID, created.session.id, async () => {
        throw new Error('assess failed');
      }),
    ).rejects.toThrow('assess failed');
    expect(appendAuditLog).toHaveBeenCalledTimes(2);

    // 4. Recommendation finalized
    const finalized = await repo.reassessAndFinalize(OWNER_ID, created.session.id, async () => ({
      summary: 'Siram ringan setelah cek zona akar.',
      irrigation: 'Siram secukupnya.',
    }));
    expect(finalized.replayed).toBe(false);
    expect(appendAuditLog).toHaveBeenCalledTimes(3);
    expect(appendAuditLog).toHaveBeenNthCalledWith(
      3,
      OWNER_ID,
      expect.objectContaining({
        actorType: 'AI_AGENT',
        action: 'FINALIZE_RECOMMENDATION',
        entityType: 'RecommendationSession',
        entityId: created.session.id,
        details: {
          previousStatus: 'FEEDBACK_RECEIVED',
          status: 'COMPLETED',
          feedbackType: 'CORRECTION',
          isSimulation: true,
        },
      }),
      expect.anything(),
    );

    // Replay finalize must NOT emit duplicate audit log
    const finalizedReplay = await repo.reassessAndFinalize(
      OWNER_ID,
      created.session.id,
      async () => ({ summary: 'Should not run' }),
    );
    expect(finalizedReplay.replayed).toBe(true);
    expect(appendAuditLog).toHaveBeenCalledTimes(3);
  });

  it('aborts transaction atomically when appendAuditLog fails during create, feedback, or finalize', async () => {
    const { firestore, countCol, getDoc } = createInMemoryFirestore();
    const appendAuditLog = jest.fn(async () => {
      throw new Error('audit store unavailable');
    });
    const repo = new RecommendationsRepository(
      firestore,
      { appendAuditLog } as unknown as ActivityRepository,
    );

    // Create fails atomically -> no recommendation saved
    await expect(repo.start(OWNER_ID, baseInput)).rejects.toThrow('audit store unavailable');
    expect(countCol(COLLECTIONS.recommendationSessions)).toBe(0);

    // Allow create to succeed, then fail feedback atomically
    appendAuditLog.mockResolvedValueOnce({ id: 'audit-create' } as never);
    const created = await repo.start(OWNER_ID, baseInput);
    expect(countCol(COLLECTIONS.recommendationSessions)).toBe(1);

    await expect(
      repo.submitFeedback(OWNER_ID, created.session.id, {
        feedbackId: 'fb-fail',
        type: 'CORRECTION',
        note: 'Kering',
      }),
    ).rejects.toThrow('audit store unavailable');
    expect(getDoc(COLLECTIONS.recommendationSessions, created.session.id)?.status).toBe(
      'WAITING_FEEDBACK',
    );
    expect(getDoc(COLLECTIONS.recommendationSessions, created.session.id)?.feedback).toBeNull();

    // Allow feedback to succeed, then fail finalize atomically
    appendAuditLog.mockResolvedValueOnce({ id: 'audit-fb' } as never);
    await repo.submitFeedback(OWNER_ID, created.session.id, {
      feedbackId: 'fb-ok',
      type: 'CONFIRM',
      note: 'Sesuai',
    });
    expect(getDoc(COLLECTIONS.recommendationSessions, created.session.id)?.status).toBe(
      'FEEDBACK_RECEIVED',
    );

    await expect(
      repo.reassessAndFinalize(OWNER_ID, created.session.id, async () => ({
        summary: 'Akhir',
      })),
    ).rejects.toThrow('audit store unavailable');
    expect(getDoc(COLLECTIONS.recommendationSessions, created.session.id)?.status).toBe(
      'FEEDBACK_RECEIVED',
    );
    expect(
      getDoc(COLLECTIONS.recommendationSessions, created.session.id)?.finalRecommendation,
    ).toBeNull();
  });
});

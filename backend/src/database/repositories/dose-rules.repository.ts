import { Injectable } from '@nestjs/common';
import { CropType, VerificationStatus } from '../../common/domain.enums';
import { COLLECTIONS } from '../firestore/collections';
import { definedOnly, newId, normalizeId, now } from '../firestore/codec';
import type { DoseRule, WorkSchedule } from '../firestore/entities';
import { FirestoreService } from '../firestore/firestore.service';
import { BaseRepository } from './base.repository';

export const DOSE_RULE_MESSAGES = {
  notFound: 'Aturan dosis tidak ditemukan.',
  forbidden: 'Anda tidak memiliki akses ke aturan dosis ini.',
};

export type NewDoseRule = Omit<DoseRule, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>;

@Injectable()
export class DoseRulesRepository extends BaseRepository {
  constructor(firestore: FirestoreService) {
    super(firestore);
  }

  getRule(ownerId: string, id: string, messages = DOSE_RULE_MESSAGES): Promise<DoseRule> {
    return this.getOwned<DoseRule>(COLLECTIONS.doseRules, ownerId, id, messages);
  }

  /** verifiedOnly = status VERIFIED dan bukan simulasi. Tanpa urutan. */
  async listRules(
    ownerId: string,
    filter: { targetCrop?: CropType; verifiedOnly?: boolean } = {},
  ): Promise<DoseRule[]> {
    const rules = await this.list<DoseRule>(this.ownedBy(COLLECTIONS.doseRules, ownerId));
    return rules.filter(
      (r) =>
        (!filter.targetCrop || r.targetCrop === filter.targetCrop) &&
        (!filter.verifiedOnly ||
          (r.verificationStatus === VerificationStatus.VERIFIED && !r.isSimulation)),
    );
  }

  getRulesByIds(ownerId: string, ids: Array<string | null>) {
    return this.getManyOwned<DoseRule>(COLLECTIONS.doseRules, ownerId, ids);
  }

  async createRule(ownerId: string, data: NewDoseRule): Promise<DoseRule> {
    this.requireOwnerId(ownerId);
    const timestamp = now();
    const rule: DoseRule = {
      ...data,
      id: newId(),
      ownerId,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    await this.ref(COLLECTIONS.doseRules, rule.id).create(rule);
    return rule;
  }

  /** `build` dijalankan di dalam transaksi agar validasi status memakai data terbaru. */
  updateRule(
    ownerId: string,
    id: string,
    build: (existing: DoseRule) => Partial<NewDoseRule>,
  ): Promise<DoseRule> {
    return this.db.runTransaction(async (tx) => {
      const existing = await this.getOwned<DoseRule>(
        COLLECTIONS.doseRules,
        ownerId,
        id,
        DOSE_RULE_MESSAGES,
        tx,
      );
      const changes = { ...definedOnly(build(existing)), updatedAt: now() };
      tx.update(this.ref(COLLECTIONS.doseRules, id), changes);
      return { ...existing, ...changes };
    });
  }

  /** Jadwal yang merujuk aturan ini di-set null (ON DELETE SET NULL). */
  async deleteRule(ownerId: string, id: string): Promise<void> {
    await this.db.runTransaction(async (tx) => {
      await this.getOwned<DoseRule>(COLLECTIONS.doseRules, ownerId, id, DOSE_RULE_MESSAGES, tx);
      const schedules = await this.list<WorkSchedule>(
        this.ownedBy(COLLECTIONS.workSchedules, ownerId).where('doseRuleId', '==', normalizeId(id)),
        tx,
      );
      for (const schedule of schedules) {
        tx.update(this.ref(COLLECTIONS.workSchedules, schedule.id), { doseRuleId: null });
      }
      tx.delete(this.ref(COLLECTIONS.doseRules, id));
    });
  }
}

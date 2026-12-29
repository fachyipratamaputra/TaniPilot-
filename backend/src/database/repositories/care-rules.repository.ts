import { Injectable } from '@nestjs/common';
import type { CropType } from '../../common/domain.enums';
import { COLLECTIONS } from '../firestore/collections';
import type { CareRule, CareRuleType, GrowthPhase, WeatherCondition } from '../firestore/entities';
import { FirestoreService } from '../firestore/firestore.service';
import { BaseRepository } from './base.repository';

export interface CareRuleFilter {
  type?: CareRuleType;
  cropType?: CropType;
  weatherCondition?: WeatherCondition;
  growthPhase?: GrowthPhase;
}

@Injectable()
export class CareRulesRepository extends BaseRepository {
  constructor(firestore: FirestoreService) {
    super(firestore);
  }

  /** Aturan milik pengguna yang cocok dengan konteks. Filter kosong = tidak membatasi. */
  async listRules(ownerId: string, filter: CareRuleFilter = {}): Promise<CareRule[]> {
    const rules = await this.list<CareRule>(this.ownedBy(COLLECTIONS.careRules, ownerId));
    return rules.filter(
      (rule) =>
        (!filter.type || rule.type === filter.type) &&
        (!filter.cropType || rule.cropType === filter.cropType) &&
        (!filter.weatherCondition || rule.weatherCondition === filter.weatherCondition) &&
        (!filter.growthPhase || rule.growthPhase === filter.growthPhase),
    );
  }
}

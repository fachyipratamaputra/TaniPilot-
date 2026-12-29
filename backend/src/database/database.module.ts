import { Global, Module } from '@nestjs/common';
import { FirestoreService } from './firestore/firestore.service';
import { ActivityRepository } from './repositories/activity.repository';
import { CareRulesRepository } from './repositories/care-rules.repository';
import { RecommendationsRepository } from './repositories/recommendations.repository';
import { ConversationsRepository } from './repositories/conversations.repository';
import { DoseRulesRepository } from './repositories/dose-rules.repository';
import { FarmRepository } from './repositories/farm.repository';
import { InventoryRepository } from './repositories/inventory.repository';
import { TaniPilotDataService } from './repositories/tanipilot-data.service';
import { UsersRepository } from './repositories/users.repository';
import { WorkRepository } from './repositories/work.repository';

const PROVIDERS = [
  FirestoreService,
  UsersRepository,
  FarmRepository,
  InventoryRepository,
  DoseRulesRepository,
  ActivityRepository,
  ConversationsRepository,
  WorkRepository,
  CareRulesRepository,
  RecommendationsRepository,
  TaniPilotDataService,
];

@Global()
@Module({
  providers: PROVIDERS,
  exports: PROVIDERS,
})
export class DatabaseModule {}

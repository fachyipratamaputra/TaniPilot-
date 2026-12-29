import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AiModule } from './ai/ai.module';
import { AppController } from './app.controller';
import { ApprovalsModule } from './approvals/approvals.module';
import { AuthModule } from './auth/auth.module';
import { BlocksModule } from './blocks/blocks.module';
import { CommonModule } from './common/common.module';
import { DatabaseModule } from './database/database.module';
import { DetectionsModule } from './detections/detections.module';
import { DoseRulesModule } from './dose-rules/dose-rules.module';
import { InventoryModule } from './inventory/inventory.module';
import { KnowledgeBaseModule } from './knowledge-base/knowledge-base.module';
import { OrchardsModule } from './orchards/orchards.module';
import { RealizationsModule } from './realizations/realizations.module';
import { RecommendationsModule } from './recommendations/recommendations.module';
import { ReportsModule } from './reports/reports.module';
import { UsersModule } from './users/users.module';
import { WeatherModule } from './weather/weather.module';
import { WorkSchedulesModule } from './work-schedules/work-schedules.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '../.env'],
    }),
    DatabaseModule,
    CommonModule,
    AuthModule,
    UsersModule,
    OrchardsModule,
    BlocksModule,
    InventoryModule,
    KnowledgeBaseModule,
    DoseRulesModule,
    DetectionsModule,
    WeatherModule,
    WorkSchedulesModule,
    ApprovalsModule,
    RealizationsModule,
    RecommendationsModule,
    ReportsModule,
    AiModule,
  ],
  controllers: [AppController],
})
export class AppModule {}

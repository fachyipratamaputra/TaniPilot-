import { Injectable } from '@nestjs/common';
import type { CropType, InventoryCategory, MessageRole } from '../../common/domain.enums';
import { ActivityRepository, NewAuditLog, NewReport } from './activity.repository';
import { CareRuleFilter, CareRulesRepository } from './care-rules.repository';
import {
  FeedbackInput,
  NewRecommendation,
  Reassess,
  RecommendationsRepository,
} from './recommendations.repository';
import { ConversationsRepository } from './conversations.repository';
import { DoseRulesRepository } from './dose-rules.repository';
import { FarmRepository } from './farm.repository';
import { InventoryRepository } from './inventory.repository';
import { NewApproval, NewDraft, RealizationInput, WorkRepository } from './work.repository';

/**
 * Kontrak data tunggal untuk fitur Yosef (approval, realisasi, backend tools) dan Putra (AI).
 * Aturan: `ownerId` SELALU id dari sesi Supabase terverifikasi (@CurrentUser().id), tidak pernah
 * dari body/query/argumen model AI. Dokumentasi lengkap: docs/FIRESTORE.md.
 */
@Injectable()
export class TaniPilotDataService {
  constructor(
    private readonly farm: FarmRepository,
    private readonly inventory: InventoryRepository,
    private readonly doseRules: DoseRulesRepository,
    private readonly work: WorkRepository,
    private readonly activity: ActivityRepository,
    private readonly conversations: ConversationsRepository,
    private readonly careRules: CareRulesRepository,
    private readonly recommendations: RecommendationsRepository,
  ) {}

  // Kebun & blok
  listOrchards(ownerId: string) {
    return this.farm.listOrchards(ownerId);
  }
  getOrchard(ownerId: string, orchardId: string) {
    return this.farm.getOrchard(ownerId, orchardId);
  }
  listBlocks(ownerId: string, orchardId?: string) {
    return this.farm.listBlocks(ownerId, orchardId);
  }
  getBlock(ownerId: string, blockId: string) {
    return this.farm.getBlock(ownerId, blockId);
  }

  // Inventaris & aturan dosis
  listInventory(ownerId: string, category?: InventoryCategory) {
    return this.inventory.listItems(ownerId, category);
  }
  getInventoryItem(ownerId: string, itemId: string) {
    return this.inventory.getItem(ownerId, itemId);
  }
  listDoseRules(ownerId: string, filter?: { targetCrop?: CropType; verifiedOnly?: boolean }) {
    return this.doseRules.listRules(ownerId, filter);
  }
  getDoseRule(ownerId: string, ruleId: string) {
    return this.doseRules.getRule(ownerId, ruleId);
  }

  // Aturan pengairan & pemupukan
  listCareRules(ownerId: string, filter?: CareRuleFilter) {
    return this.careRules.listRules(ownerId, filter);
  }

  // Riwayat rekomendasi human-in-the-loop
  startRecommendation(ownerId: string, input: NewRecommendation) {
    return this.recommendations.start(ownerId, input);
  }
  submitRecommendationFeedback(ownerId: string, sessionId: string, input: FeedbackInput) {
    return this.recommendations.submitFeedback(ownerId, sessionId, input);
  }
  reassessRecommendation(ownerId: string, sessionId: string, assess: Reassess) {
    return this.recommendations.reassessAndFinalize(ownerId, sessionId, assess);
  }
  getRecommendation(ownerId: string, sessionId: string) {
    return this.recommendations.get(ownerId, sessionId);
  }
  listRecommendations(ownerId: string, orchardId?: string) {
    return this.recommendations.listSessions(ownerId, orchardId);
  }

  // Draft, approval, realisasi
  saveDraft(ownerId: string, draft: NewDraft, actorType?: string) {
    return this.work.saveDraft(ownerId, draft, actorType);
  }
  getWorkSchedule(ownerId: string, scheduleId: string) {
    return this.work.getSchedule(ownerId, scheduleId);
  }
  saveApproval(ownerId: string, approval: NewApproval) {
    return this.work.saveApproval(ownerId, approval);
  }
  listApprovals(ownerId: string, scheduleId: string) {
    return this.work.listApprovals(ownerId, scheduleId);
  }
  confirmRealization(ownerId: string, input: RealizationInput) {
    return this.work.confirmRealization(ownerId, input);
  }
  getRealization(ownerId: string, scheduleId: string) {
    return this.work.getRealization(ownerId, scheduleId);
  }

  // Laporan
  saveReport(ownerId: string, report: NewReport) {
    return this.activity.createReport(ownerId, report);
  }
  getReport(ownerId: string, reportId: string) {
    return this.activity.getReport(ownerId, reportId);
  }
  listReports(ownerId: string) {
    return this.activity.listReports(ownerId);
  }

  // Audit log
  appendAuditLog(ownerId: string, entry: NewAuditLog) {
    return this.activity.appendAuditLog(ownerId, entry);
  }
  listAuditLogs(ownerId: string, limit = 20) {
    return this.activity.listAuditLogs(ownerId, limit);
  }

  // Riwayat percakapan
  createConversation(ownerId: string, title: string) {
    return this.conversations.createConversation(ownerId, title);
  }
  listConversations(ownerId: string, limit = 30) {
    return this.conversations.listConversations(ownerId, limit);
  }
  listMessages(ownerId: string, conversationId: string) {
    return this.conversations.listMessages(ownerId, conversationId);
  }
  appendMessage(
    ownerId: string,
    conversationId: string,
    message: { role: MessageRole; content: string; metadata?: unknown },
  ) {
    return this.conversations.appendMessage(ownerId, conversationId, message);
  }
}

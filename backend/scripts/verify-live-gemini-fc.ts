import * as dotenv from 'dotenv';
import * as path from 'path';
import { randomUUID } from 'crypto';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module';
import { AiConfigService } from '../src/ai/ai.config';
import { GeminiChatService } from '../src/ai/gemini-chat.service';
import { GeminiService } from '../src/ai/gemini.service';
import { redactSensitiveText } from '../src/ai/tools/tool-evidence.sanitizer';
import { ToolRegistryService } from '../src/ai/tools/tool-registry.service';
import { SupabaseService } from '../src/common/supabase.service';
import { ActivityRepository } from '../src/database/repositories/activity.repository';
import { CareRulesRepository } from '../src/database/repositories/care-rules.repository';
import { FarmRepository } from '../src/database/repositories/farm.repository';
import { FirestoreService } from '../src/database/firestore/firestore.service';
import { InventoryRepository } from '../src/database/repositories/inventory.repository';
import { WorkRepository } from '../src/database/repositories/work.repository';
import { seedCareRules } from './demo-data';

// 1. Wajib Firestore Emulator agar tidak pernah menyentuh data produksi.
if (!process.env.FIRESTORE_EMULATOR_HOST?.trim()) {
  console.error('ABORT: FIRESTORE_EMULATOR_HOST wajib diset (gunakan firebase emulators:exec).');
  process.exit(2);
}

// 2. Muat hanya GEMINI_* dan WEATHER_PROVIDER dari backend/.env lokal tanpa mencetak nilainya.
const envParsed = dotenv.config({ path: path.resolve(__dirname, '../.env') }).parsed ?? {};
const geminiApiKey = envParsed.GEMINI_API_KEY?.trim() || process.env.GEMINI_API_KEY?.trim() || '';
const geminiModel = envParsed.GEMINI_MODEL?.trim() || process.env.GEMINI_MODEL?.trim() || '';
const geminiFallbacks =
  envParsed.GEMINI_FALLBACK_MODELS?.trim() || process.env.GEMINI_FALLBACK_MODELS?.trim() || '';

// 3. Kosongkan seluruh kredensial cloud lain agar terisolasi 100%.
for (const key of [
  'GOOGLE_APPLICATION_CREDENTIALS',
  'FIREBASE_SERVICE_ACCOUNT_JSON',
  'FIREBASE_CLIENT_EMAIL',
  'FIREBASE_PRIVATE_KEY',
  'DATABASE_URL',
  'DIRECT_URL',
  'SUPABASE_URL',
  'SUPABASE_PUBLISHABLE_KEY',
  'SUPABASE_SECRET_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
  'SUPABASE_ANON_KEY',
]) {
  process.env[key] = '';
}
process.env.FIREBASE_PROJECT_ID = 'demo-tanipilot';
process.env.WEATHER_PROVIDER = 'open-meteo';
process.env.GEMINI_API_KEY = geminiApiKey;
if (geminiModel) process.env.GEMINI_MODEL = geminiModel;
if (geminiFallbacks) process.env.GEMINI_FALLBACK_MODELS = geminiFallbacks;

if (!geminiApiKey) {
  console.error('ABORT: GEMINI_API_KEY tidak tersedia di backend/.env.');
  process.exit(2);
}

async function clearEmulator() {
  const host = process.env.FIRESTORE_EMULATOR_HOST!;
  const res = await fetch(
    `http://${host}/emulator/v1/projects/demo-tanipilot/databases/(default)/documents`,
    { method: 'DELETE' },
  );
  if (!res.ok) {
    throw new Error(`Gagal membersihkan emulator: HTTP ${res.status}`);
  }
}

function summarizeTurn(
  label: string,
  result: Awaited<ReturnType<GeminiChatService['sendMessage']>>,
  elapsedMs: number,
) {
  return {
    label,
    elapsedMs,
    model: result.model,
    modelsUsed: result.modelsUsed ?? [result.model],
    iterationsUsed: result.iterationsUsed ?? null,
    totalToolCalls: result.totalToolCalls ?? result.toolExecutions.length,
    toolExecutions: result.toolExecutions.map((t) => ({
      toolName: t.toolName,
      ok: t.ok,
      status: t.status,
      durationMs: t.durationMs,
      sourceLabel: t.sourceLabel,
      resultSummary: redactSensitiveText(t.resultSummary ?? '', 260),
      ...(t.error ? { error: redactSensitiveText(t.error, 200) } : {}),
    })),
    createdDrafts: (result.createdDrafts ?? []).map((d) => {
      const rec = d as { id?: string; title?: string; status?: string };
      return { id: rec.id, title: rec.title, status: rec.status };
    }),
    updatedDrafts: (result.updatedDrafts ?? []).map((d) => {
      const rec = d as { id?: string; title?: string; status?: string };
      return { id: rec.id, title: rec.title, status: rec.status };
    }),
    submittedDrafts: (result.submittedDrafts ?? []).map((d) => {
      const rec = d as { scheduleId?: string; status?: string };
      return { scheduleId: rec.scheduleId, status: rec.status };
    }),
    humanApprovalRequired: result.humanApprovalRequired,
    replyPreview: redactSensitiveText(result.assistantMessage?.content ?? '', 500),
  };
}

async function main() {
  await clearEmulator();

  const supabaseStub = {
    getStatus: () => ({
      configured: false,
      hasServiceRole: false,
      storageBucket: 'plant-detections',
    }),
    isStorageConfigured: () => false,
    verifyAccessToken: async () => null,
    uploadPrivateObject: async () => {
      throw new Error('Storage dinonaktifkan pada pengujian Tahap 6.2.');
    },
    deletePrivateObject: async () => undefined,
    createSignedUrl: async () => null,
  };

  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  })
    .overrideProvider(SupabaseService)
    .useValue(supabaseStub)
    .compile();

  const app = moduleRef.createNestApplication();
  await app.init();

  const report: Record<string, unknown> = {
    emulatorProject: 'demo-tanipilot',
    emulatorHost: process.env.FIRESTORE_EMULATOR_HOST,
    weatherProvider: process.env.WEATHER_PROVIDER,
    apiKeyConfigured: true,
    apiKeyValue: '[REDACTED]',
    checks: {},
    turns: [],
  };

  try {
    const aiConfig = app.get(AiConfigService);
    const geminiService = app.get(GeminiService);
    const chatService = app.get(GeminiChatService);
    const toolRegistry = app.get(ToolRegistryService);
    const farm = app.get(FarmRepository);
    const firestore = app.get(FirestoreService);
    const careRulesRepo = app.get(CareRulesRepository);
    const inventory = app.get(InventoryRepository);
    const work = app.get(WorkRepository);
    const activity = app.get(ActivityRepository);

    report.configuredModel = aiConfig.getModel();
    report.fallbackModels = aiConfig.getFallbackModels();
    report.functionCallingMode = 'AUTO';

    // --- 1. LIVE GEMINI API PROBE ---
    const probeStart = Date.now();
    try {
      const probe = await geminiService.generateChatTurnWithMeta({
        systemInstruction: 'Jawab singkat: OK',
        contents: [{ role: 'user', parts: [{ text: 'Balas dengan satu kata: OK' }] }],
        functionDeclarations: [],
      });
      report.liveGeminiProbe = {
        ok: true,
        modelUsed: probe.model,
        elapsedMs: Date.now() - probeStart,
        replyPreview: redactSensitiveText(probe.response.text ?? '', 60),
      };
    } catch (error) {
      const msg = redactSensitiveText(error instanceof Error ? error.message : String(error), 300);
      report.liveGeminiProbe = {
        ok: false,
        elapsedMs: Date.now() - probeStart,
        error: msg,
      };
      console.log(JSON.stringify(report, null, 2));
      process.exitCode = 1;
      return;
    }

    // --- 2. SEED DATA SINTETIS DI FIRESTORE EMULATOR ---
    const ownerId = randomUUID();
    const orchard = await farm.createOrchard(ownerId, {
      name: 'Kebun Jeruk Demo Live',
      location: 'Batu, Malang',
      latitude: -7.8671,
      longitude: 112.5239,
      totalAreaHa: 2.5,
      primaryCrop: 'CITRUS',
      conditionNotes: 'Kebun uji Tahap 6.2 (Firestore Emulator)',
      isSimulation: false,
    });
    const block = await farm.createBlock(ownerId, {
      orchardId: orchard.id,
      name: 'Blok Jeruk Keprok A1',
      areaHa: 1.2,
      cropType: 'CITRUS',
      plantCount: 240,
      plantAgeMonths: 36,
      plantedAt: null,
      latitude: null,
      longitude: null,
      conditionNotes: null,
      isSimulation: false,
    });
    const item = await inventory.createItem(ownerId, {
      productName: 'Pupuk NPK 16-16-16',
      category: 'FERTILIZER',
      activeIngredient: null,
      currentStock: 80,
      unit: 'kg',
      minimumStock: 15,
      notes: 'Stok uji emulator',
      isSimulation: false,
    });
    const seededCareRules = await seedCareRules(firestore.db, ownerId);
    const citrusIrrigationRules = await careRulesRepo.listRules(ownerId, {
      cropType: 'CITRUS',
      type: 'IRRIGATION',
    });
    report.seeded = {
      orchardId: orchard.id,
      blockId: block.id,
      inventoryItemId: item.id,
      initialStock: 80,
      careRulesCreated: seededCareRules.created,
      citrusIrrigationRuleCount: citrusIrrigationRules.length,
      careRulesAreSimulation: citrusIrrigationRules.every((r) => r.isSimulation === true),
    };

    const turns: unknown[] = [];

    // --- 3. TURN 1: Skenario Demonstrasi Utama (tanpa mock Gemini) ---
    const t1Start = Date.now();
    const turn1 = await chatService.sendMessage(ownerId, {
      message: 'Periksa kondisi kebun saya dan buat rekomendasi penyiraman.',
      contextRef: { orchardId: orchard.id, blockId: block.id },
    });
    turns.push(summarizeTurn('turn1_initial_irrigation_check', turn1, Date.now() - t1Start));

    let draftId =
      (turn1.createdDrafts?.[0] as { id?: string } | undefined)?.id ?? null;

    // --- 4. TURN 2: Berikan kondisi tanah aktual & minta draft jika Turn 1 meminta klarifikasi ---
    const t2Start = Date.now();
    const turn2Message = draftId
      ? 'Koreksi: kondisi tanah saat ini kering dan belum disiram hari ini. Tolong revisi draft yang sama agar dijadwalkan sore ini jam 16:00 WIB dengan alasan tanah kering. Jangan buat draft baru.'
      : 'Kondisi tanah saat ini kering dan belum disiram hari ini. Tolong simpan 1 draft rencana penyiraman untuk Blok Jeruk Keprok A1 sore ini jam 16:00 WIB.';
    const turn2 = await chatService.sendMessage(ownerId, {
      conversationId: turn1.conversationId,
      message: turn2Message,
      correction: { note: 'Kondisi tanah saat ini kering dan belum disiram hari ini.' },
    });
    turns.push(
      summarizeTurn(
        draftId ? 'turn2_revise_same_draft' : 'turn2_create_draft_after_soil_info',
        turn2,
        Date.now() - t2Start,
      ),
    );

    if (!draftId) {
      draftId = (turn2.createdDrafts?.[0] as { id?: string } | undefined)?.id ?? null;
    }

    // Jika draft baru dibuat di Turn 2, jalankan Turn 3 untuk menguji revisi draft yang sama.
    let turnRefForSubmit: Awaited<ReturnType<GeminiChatService['sendMessage']>> = turn2;
    if (draftId && (turn1.createdDrafts?.length ?? 0) === 0) {
      const t3Start = Date.now();
      const turn3 = await chatService.sendMessage(ownerId, {
        conversationId: turn1.conversationId,
        message: `Tolong revisi draft ${draftId} (ubah judul menambahkan "Tanah Kering") karena cuaca panas. Jangan buat draft baru.`,
        correction: { note: 'Perbarui judul draft yang sama, jangan duplikat.' },
      });
      turns.push(summarizeTurn('turn3_revise_same_draft', turn3, Date.now() - t3Start));
      turnRefForSubmit = turn3;
    }

    // --- 5. TURN SUBMIT_FOR_APPROVAL (HANYA DRAFT -> PENDING_APPROVAL) ---
    if (draftId) {
      const tSubStart = Date.now();
      const turnSubmit = await chatService.sendMessage(ownerId, {
        conversationId: turn1.conversationId,
        message: `Ajukan draft rencana kerja ${draftId} untuk persetujuan pengelola kebun.`,
      });
      turns.push(
        summarizeTurn('turn_submit_for_approval', turnSubmit, Date.now() - tSubStart),
      );
      void turnRefForSubmit;
    }

    report.turns = turns;

    // --- 6. VERIFIKASI LANGSUNG DI FIRESTORE EMULATOR ---
    const allSchedules = await work.listSchedules(ownerId, {
      blockId: block.id,
      orderBy: 'createdAt_desc',
      limit: 20,
    });
    const stockAfter = (await inventory.getItem(ownerId, item.id)).currentStock;
    const blockedApprove = await toolRegistry.executeTool(ownerId, 'approve_work_plan', {
      scheduleId: draftId ?? randomUUID(),
    });
    const auditLogs = draftId
      ? await activity.listAuditLogsForEntity(ownerId, 'WorkSchedule', draftId)
      : [];

    report.checks = {
      draftCountInEmulator: allSchedules.length,
      careRulesCountInEmulator: (await careRulesRepo.listRules(ownerId)).length,
      citrusIrrigationRuleCount: citrusIrrigationRules.length,
      schedules: allSchedules.map((s) => ({
        id: s.id,
        title: s.title,
        status: s.status,
        generatedByAi: s.generatedByAi,
      })),
      stockBefore: 80,
      stockAfter,
      stockUnchanged: stockAfter === 80,
      selfApproveBlocked: blockedApprove.ok === false && blockedApprove.status === 'BLOCKED',
      auditActions: auditLogs.map((l) => ({
        action: l.action,
        actorType: l.actorType,
      })),
    };

    console.log(JSON.stringify(report, null, 2));
  } catch (error) {
    report.fatalError = redactSensitiveText(
      error instanceof Error ? error.message : String(error),
      400,
    );
    console.log(JSON.stringify(report, null, 2));
    process.exitCode = 1;
  } finally {
    await app.close();
  }
}

void main();

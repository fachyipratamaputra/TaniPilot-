/**
 * Menjalankan setiap bentuk query repository terhadap Firestore. HANYA MEMBACA (memakai pemilik
 * acak sehingga hasilnya kosong). Query yang butuh index dan belum siap dilaporkan GAGAL.
 *   npm run firebase:check-queries
 */
import 'dotenv/config';
import { randomUUID } from 'crypto';
import { FirestoreService } from '../src/database/firestore/firestore.service';
import { ActivityRepository } from '../src/database/repositories/activity.repository';
import { ConversationsRepository } from '../src/database/repositories/conversations.repository';
import { DoseRulesRepository } from '../src/database/repositories/dose-rules.repository';
import { FarmRepository } from '../src/database/repositories/farm.repository';
import { InventoryRepository } from '../src/database/repositories/inventory.repository';
import { WorkRepository } from '../src/database/repositories/work.repository';

async function main() {
  const firestore = new FirestoreService();
  const activity = new ActivityRepository(firestore);
  const conversations = new ConversationsRepository(firestore);
  const doseRules = new DoseRulesRepository(firestore);
  const farm = new FarmRepository(firestore);
  const inventory = new InventoryRepository(firestore);
  const work = new WorkRepository(firestore, activity);
  const owner = randomUUID();
  const other = randomUUID();
  const since = new Date(Date.now() - 86_400_000);
  const messages = () => firestore.db.collection('ai_messages').where('conversationId', '==', other);

  const queries: Record<string, () => Promise<unknown>> = {
    'kebun: daftar': () => farm.listOrchards(owner),
    'kebun: hitung': () => farm.countOrchards(owner),
    'blok: per kebun': () => farm.listBlocks(owner, other),
    'blok: hitung': () => farm.countBlocks(owner),
    'stok: daftar': () => inventory.listItems(owner),
    'dosis: daftar': () => doseRules.listRules(owner),
    'mutasi: terbaru': () => inventory.listMovements(owner, { limit: 100 }),
    'mutasi: per item': () => inventory.listMovements(owner, { itemId: other, limit: 50 }),
    'mutasi: sejak tanggal': () => inventory.listMovementsSince(owner, since, 20),
    'deteksi: terbaru': () => activity.listDetections(owner, { limit: 30 }),
    'deteksi: per blok': () => activity.listDetections(owner, { blockId: other, limit: 30 }),
    'deteksi: sejak tanggal': () => activity.listDetections(owner, { since, limit: 20 }),
    'laporan: daftar': () => activity.listReports(owner),
    'audit: terbaru': () => activity.listAuditLogs(owner, 5),
    'audit: per entitas': () => activity.listAuditLogsForEntity(owner, 'WorkSchedule', other),
    'percakapan: daftar': () => conversations.listConversations(owner, 30),
    'pesan: terlama dahulu': () => messages().orderBy('createdAt', 'asc').get(),
    'pesan: terakhir': () => messages().orderBy('createdAt', 'desc').limit(1).get(),
    'pesan: hitung': () => messages().count().get(),
    'jadwal: hitung per status': () => work.countSchedules(owner, ['DRAFT', 'PENDING_APPROVAL']),
  };
  for (const orderBy of ['createdAt_desc', 'scheduledAt_asc'] as const) {
    for (const blockId of [undefined, other]) {
      for (const status of [undefined, 'DRAFT' as const]) {
        const label = `jadwal: ${orderBy}${blockId ? ' +blok' : ''}${status ? ' +status' : ''}`;
        queries[label] = () =>
          work.listSchedules(owner, { blockId, status, orderBy, limit: 30 });
      }
    }
  }

  let failed = 0;
  for (const [name, run] of Object.entries(queries)) {
    try {
      await run();
      console.log(`OK     ${name}`);
    } catch (error) {
      failed += 1;
      const { code, message } = error as { code?: number; message: string };
      console.log(`GAGAL  ${name}: ${code === 9 ? 'butuh index (belum ada/belum siap)' : message}`);
    }
  }
  console.log(`${Object.keys(queries).length - failed} OK, ${failed} gagal`);
  if (failed) process.exitCode = 1;
  await firestore.db.terminate();
}

void main();

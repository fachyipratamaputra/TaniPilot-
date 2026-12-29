/** Data contoh untuk demo. Hanya berjalan di emulator: npx ts-node scripts/seed-demo.ts <USER_ID> */
process.env.FIRESTORE_EMULATOR_HOST ||= '127.0.0.1:8080';
process.env.FIREBASE_PROJECT_ID = 'demo-tanipilot';

import { FirestoreService } from '../src/database/firestore/firestore.service';
import { seedDemoData } from './demo-data';

async function main() {
  const owner = process.argv[2];
  if (!owner) throw new Error('Isi USER_ID Supabase: npx ts-node scripts/seed-demo.ts <USER_ID>');
  if (!/^(127\.0\.0\.1|localhost):/.test(process.env.FIRESTORE_EMULATOR_HOST!)) {
    throw new Error('Seed hanya boleh ke emulator lokal.');
  }
  const firestore = new FirestoreService();
  const { orchardId, blockId, created } = await seedDemoData(firestore.db, owner);
  console.log(`Data demo siap (dokumen baru: ${created}). orchardId=${orchardId} blockId=${blockId}`);
  await firestore.db.terminate();
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});

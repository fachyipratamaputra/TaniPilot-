/**
 * Cek koneksi Firestore. HANYA MEMBACA: daftar collection dan jumlah dokumennya.
 *   npm run firebase:check
 */
import 'dotenv/config';
import { existsSync } from 'fs';
import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

async function main() {
  const projectId = process.env.FIREBASE_PROJECT_ID?.trim();
  if (!projectId) throw new Error('FIREBASE_PROJECT_ID belum di-set.');
  const emulator = process.env.FIRESTORE_EMULATOR_HOST?.trim();
  const keyPath = process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim();
  if (!emulator && keyPath && !existsSync(keyPath)) {
    throw new Error(`Kredensial backend belum ada. Simpan service account JSON di: ${keyPath}`);
  }

  const app = initializeApp({
    projectId,
    ...(emulator ? {} : { credential: applicationDefault() }),
  });
  const db = getFirestore(app);
  console.log(`Project ${projectId}, database (default), ${emulator ? 'EMULATOR' : 'LIVE'}`);

  const collections = await db.listCollections();
  console.log(`Koneksi berhasil. Jumlah collection: ${collections.length}`);
  for (const collection of collections) {
    const count = (await collection.count().get()).data().count;
    console.log(`  ${collection.id}: ${count} dokumen`);
  }
}

main().catch((error: unknown) => {
  console.error(`GAGAL: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});

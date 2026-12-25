/**
 * Migrasi data lama ke Firestore. Default: DRY-RUN (tidak menulis apa pun).
 *
 *   npm run migrate:firestore                      # dry-run
 *   npm run migrate:firestore -- --commit          # tulis (emulator)
 *   npm run migrate:firestore -- --verify          # hanya verifikasi
 *   npm run migrate:firestore -- --source-only     # hanya periksa PostgreSQL, tanpa Firestore
 *
 * Menulis ke Firebase live butuh tambahan: --confirm-project=<PROJECT_ID>
 * --overwrite menimpa dokumen Firestore yang isinya berbeda dari sumber.
 * PostgreSQL hanya dibaca (transaksi READ ONLY) dan tetap menjadi sumber data.
 */
import 'dotenv/config';
import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { Client, types } from 'pg';
import { buildDocuments, migrate, SourceData, TABLES, verify } from './migration/core';

// Kolom TIMESTAMP tanpa zona: Prisma menyimpannya sebagai UTC.
types.setTypeParser(1114, (value) => new Date(`${value.replace(' ', 'T')}Z`));

async function readSource(connectionString: string): Promise<SourceData> {
  const client = new Client({ connectionString, connectionTimeoutMillis: 15_000 });
  await client.connect();
  try {
    await client.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
    // Enum array/teks dikembalikan pg sebagai string; text[] sebagai array.
    const source: SourceData = {};
    for (const { table } of TABLES) {
      source[table] = (await client.query(`SELECT * FROM "${table}" ORDER BY "id"`)).rows;
    }
    await client.query('COMMIT');
    return source;
  } finally {
    await client.end();
  }
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const known = ['--commit', '--verify', '--overwrite', '--source-only'];
  const confirm = [...args].find((a) => a.startsWith('--confirm-project='))?.split('=')[1];
  const unknown = [...args].filter(
    (a) => !known.includes(a) && !a.startsWith('--confirm-project='),
  );
  if (unknown.length) throw new Error(`Argumen tidak dikenal: ${unknown.join(', ')}`);

  const connectionString = (process.env.DIRECT_URL || process.env.DATABASE_URL)?.trim();
  if (!connectionString) throw new Error('DATABASE_URL (sumber PostgreSQL) belum di-set.');

  const source = await readSource(connectionString);
  const { docs, problems } = buildDocuments(source);
  console.log('Baris sumber per tabel:');
  console.table(Object.fromEntries(TABLES.map((t) => [t.table, source[t.table].length])));
  if (problems.length) {
    console.log(`Masalah pada data sumber (${problems.length}):`);
    problems.slice(0, 50).forEach((p) => console.log(`  - ${p}`));
  }
  if (args.has('--source-only')) return;

  const emulator = process.env.FIRESTORE_EMULATOR_HOST?.trim();
  const projectId = process.env.FIREBASE_PROJECT_ID?.trim();
  if (!projectId) throw new Error('FIREBASE_PROJECT_ID belum di-set.');
  const commit = args.has('--commit');
  if (commit && !emulator && confirm !== projectId) {
    throw new Error(
      `Menulis ke Firebase LIVE ditolak. Tambahkan --confirm-project=${projectId} bila memang disengaja.`,
    );
  }
  if (commit && problems.length) {
    throw new Error('Perbaiki masalah data sumber terlebih dahulu; tidak ada yang ditulis.');
  }

  const app = initializeApp({
    projectId,
    ...(emulator ? {} : { credential: applicationDefault() }),
  });
  const db = getFirestore(app);
  console.log(`Target: ${emulator ? `emulator ${emulator}` : 'Firebase LIVE'}, project ${projectId}`);

  if (!args.has('--verify')) {
    const result = await migrate(db, docs, { commit, overwrite: args.has('--overwrite') });
    console.log(commit ? `Selesai menulis ${result.written} dokumen.` : 'DRY-RUN (tidak menulis):');
    console.table(result.perCollection);
    if (result.conflicts.length) {
      console.log(`Konflik (${result.conflicts.length}):`, result.conflicts.slice(0, 20));
    }
  }

  if (commit || args.has('--verify')) {
    const report = await verify(db, docs);
    console.log('Verifikasi jumlah dokumen:');
    console.table(report.counts);
    console.log('Isi dibandingkan:', Object.values(report.compared).reduce((a, b) => a + b, 0));
    console.log(
      `Hilang: ${report.missing.length}, berbeda: ${report.mismatched.length}, referensi rusak: ${report.brokenReferences.length}`,
    );
    console.log(report.ok ? 'VERIFIKASI LULUS' : 'VERIFIKASI GAGAL');
    if (!report.ok) process.exitCode = 1;
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});

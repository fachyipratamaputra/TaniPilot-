/**
 * Inti migrasi PostgreSQL → Firestore. Terpisah dari runtime aplikasi.
 * Tidak mencetak isi data, hanya jumlah dan ID.
 */
import type { Firestore } from 'firebase-admin/firestore';
import { COLLECTIONS } from '../../src/database/firestore/collections';
import { decodeDoc, encodeJson, uniqueKeys } from '../../src/database/firestore/codec';

type Row = Record<string, unknown>;

interface TableSpec {
  table: string;
  collection: string;
  jsonFields?: string[];
  refs?: Array<{ field: string; collection: string }>;
}

const owner = { field: 'ownerId', collection: COLLECTIONS.users };

/** Urutan = induk sebelum anak. */
export const TABLES: TableSpec[] = [
  { table: 'UserProfile', collection: COLLECTIONS.users, jsonFields: ['preferences'] },
  { table: 'Orchard', collection: COLLECTIONS.orchards, refs: [owner] },
  {
    table: 'Block',
    collection: COLLECTIONS.blocks,
    refs: [owner, { field: 'orchardId', collection: COLLECTIONS.orchards }],
  },
  { table: 'InventoryItem', collection: COLLECTIONS.inventory, refs: [owner] },
  { table: 'DoseRule', collection: COLLECTIONS.doseRules, refs: [owner] },
  {
    table: 'Detection',
    collection: COLLECTIONS.detections,
    jsonFields: ['rawModelSummary'],
    refs: [owner, { field: 'blockId', collection: COLLECTIONS.blocks }],
  },
  {
    table: 'WorkSchedule',
    collection: COLLECTIONS.workSchedules,
    jsonFields: ['weatherContext'],
    refs: [
      owner,
      { field: 'blockId', collection: COLLECTIONS.blocks },
      { field: 'inventoryItemId', collection: COLLECTIONS.inventory },
      { field: 'doseRuleId', collection: COLLECTIONS.doseRules },
    ],
  },
  {
    table: 'Approval',
    collection: COLLECTIONS.approvals,
    jsonFields: ['snapshotPlan'],
    refs: [owner, { field: 'workScheduleId', collection: COLLECTIONS.workSchedules }],
  },
  {
    table: 'WorkRealization',
    collection: COLLECTIONS.workRealizations,
    refs: [owner, { field: 'workScheduleId', collection: COLLECTIONS.workSchedules }],
  },
  {
    table: 'StockMovement',
    collection: COLLECTIONS.stockMovements,
    refs: [
      owner,
      { field: 'itemId', collection: COLLECTIONS.inventory },
      { field: 'realizationId', collection: COLLECTIONS.workRealizations },
    ],
  },
  { table: 'Report', collection: COLLECTIONS.reports, jsonFields: ['summaryData'], refs: [owner] },
  { table: 'AIConversation', collection: COLLECTIONS.aiConversations, refs: [owner] },
  {
    table: 'AIMessage',
    collection: COLLECTIONS.aiMessages,
    jsonFields: ['metadata'],
    refs: [{ field: 'conversationId', collection: COLLECTIONS.aiConversations }],
  },
  { table: 'AuditLog', collection: COLLECTIONS.auditLogs, jsonFields: ['details'], refs: [owner] },
];

export type SourceData = Record<string, Row[]>;

export interface TargetDoc {
  collection: string;
  id: string;
  data: Row;
}

const MAX_DOC_BYTES = 950_000;

export function buildDocuments(source: SourceData): { docs: TargetDoc[]; problems: string[] } {
  const docs: TargetDoc[] = [];
  const problems: string[] = [];
  const ids = new Map<string, Set<string>>();
  const unique = new Map<string, string>();

  const addUnique = (key: string, refId: string, label: string) => {
    if (unique.has(key)) problems.push(`Duplikat ${label}: ${unique.get(key)} dan ${refId}`);
    else {
      unique.set(key, refId);
      docs.push({ collection: COLLECTIONS.uniqueKeys, id: key, data: { refId } });
    }
  };

  for (const spec of TABLES) {
    const seen = new Set<string>();
    ids.set(spec.collection, seen);
    for (const row of source[spec.table] ?? []) {
      const id = String(row.id);
      const data: Row = { ...row };
      for (const field of spec.jsonFields ?? []) data[field] = encodeJson(row[field]);
      if (spec.table === 'Detection') data.visualSymptoms = row.visualSymptoms ?? [];
      if (Buffer.byteLength(JSON.stringify(data)) > MAX_DOC_BYTES) {
        problems.push(`${spec.collection}/${id} melebihi batas 1 MiB Firestore`);
      }
      seen.add(id);
      docs.push({ collection: spec.collection, id, data });

      if (spec.table === 'UserProfile') {
        addUnique(uniqueKeys.userEmail(String(row.email)), id, 'email user');
      }
      if (spec.table === 'WorkRealization') {
        addUnique(uniqueKeys.realizationSchedule(String(row.workScheduleId)), id, 'jadwal realisasi');
        addUnique(uniqueKeys.realizationIdempotency(String(row.idempotencyKey)), id, 'idempotencyKey');
      }
      if (spec.table === 'StockMovement' && row.realizationId) {
        addUnique(uniqueKeys.movementRealization(String(row.realizationId)), id, 'mutasi realisasi');
      }
      if (spec.table === 'InventoryItem' && Number(row.currentStock) < 0) {
        problems.push(`inventory/${id} memiliki stok negatif`);
      }
    }
  }

  problems.push(...findBrokenReferences(docs, ids));
  return { docs, problems };
}

function findBrokenReferences(docs: TargetDoc[], ids: Map<string, Set<string>>): string[] {
  const problems: string[] = [];
  const specs = new Map(TABLES.map((t) => [t.collection, t]));
  for (const doc of docs) {
    for (const ref of specs.get(doc.collection)?.refs ?? []) {
      const value = doc.data[ref.field];
      if (value && !ids.get(ref.collection)?.has(String(value))) {
        problems.push(`${doc.collection}/${doc.id}: ${ref.field} merujuk dokumen yang tidak ada`);
      }
    }
  }
  return problems;
}

/** Representasi stabil untuk membandingkan isi (urutan key diabaikan). */
function canonical(value: unknown): string {
  if (value instanceof Date) return JSON.stringify(value.toISOString());
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical((value as Row)[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}

const sameContent = (stored: Row, expected: Row) =>
  canonical(decodeDoc(stored)) === canonical(decodeDoc(expected));

async function readExisting(db: Firestore, docs: TargetDoc[]): Promise<Array<Row | null>> {
  const results: Array<Row | null> = [];
  for (let i = 0; i < docs.length; i += 300) {
    const refs = docs.slice(i, i + 300).map((d) => db.collection(d.collection).doc(d.id));
    const snapshots = await db.getAll(...refs);
    results.push(...snapshots.map((s) => (s.exists ? (s.data() as Row) : null)));
  }
  return results;
}

export interface CollectionPlan {
  source: number;
  create: number;
  identical: number;
  conflict: number;
}

export interface PlanResult {
  perCollection: Record<string, CollectionPlan>;
  conflicts: string[];
  written: number;
}

/**
 * Aman diulang: dokumen baru dibuat, dokumen identik dilewati, dokumen yang berbeda TIDAK ditimpa
 * kecuali overwrite=true. commit=false hanya menghitung (dry-run).
 */
export async function migrate(
  db: Firestore,
  docs: TargetDoc[],
  options: { commit: boolean; overwrite?: boolean },
): Promise<PlanResult> {
  const existing = await readExisting(db, docs);
  const perCollection: Record<string, CollectionPlan> = {};
  const conflicts: string[] = [];
  const writes: Array<{ doc: TargetDoc; exists: boolean }> = [];

  docs.forEach((doc, i) => {
    const plan = (perCollection[doc.collection] ??= {
      source: 0,
      create: 0,
      identical: 0,
      conflict: 0,
    });
    plan.source += 1;
    const current = existing[i];
    if (!current) {
      plan.create += 1;
      writes.push({ doc, exists: false });
    } else if (sameContent(current, doc.data)) {
      plan.identical += 1;
    } else {
      plan.conflict += 1;
      conflicts.push(`${doc.collection}/${doc.id}`);
      if (options.overwrite) writes.push({ doc, exists: true });
    }
  });

  let written = 0;
  if (options.commit) {
    let batch = db.batch();
    let count = 0;
    let bytes = 0;
    const flush = async () => {
      if (count === 0) return;
      await batch.commit();
      written += count;
      batch = db.batch();
      count = 0;
      bytes = 0;
    };
    for (const { doc, exists } of writes) {
      const size = Buffer.byteLength(JSON.stringify(doc.data));
      if (count >= 400 || bytes + size > 5_000_000) await flush();
      const ref = db.collection(doc.collection).doc(doc.id);
      if (exists) batch.set(ref, doc.data);
      else batch.create(ref, doc.data);
      count += 1;
      bytes += size;
    }
    await flush();
  }

  return { perCollection, conflicts, written };
}

export interface VerifyResult {
  ok: boolean;
  counts: Record<string, { source: number; firestore: number }>;
  missing: string[];
  mismatched: string[];
  brokenReferences: string[];
  /** Jumlah dokumen yang isinya dibandingkan penuh, per collection. */
  compared: Record<string, number>;
}

/** Jumlah per collection, keberadaan semua dokumen, referensi, dan isi (seluruh dokumen sumber). */
export async function verify(db: Firestore, docs: TargetDoc[]): Promise<VerifyResult> {
  const existing = await readExisting(db, docs);
  const missing: string[] = [];
  const mismatched: string[] = [];
  const counts: VerifyResult['counts'] = {};
  const compared: Record<string, number> = {};
  const stored: TargetDoc[] = [];
  const ids = new Map<string, Set<string>>();

  docs.forEach((doc, i) => {
    const key = `${doc.collection}/${doc.id}`;
    (counts[doc.collection] ??= { source: 0, firestore: 0 }).source += 1;
    const current = existing[i];
    if (!current) {
      missing.push(key);
      return;
    }
    compared[doc.collection] = (compared[doc.collection] ?? 0) + 1;
    if (!sameContent(current, doc.data)) mismatched.push(key);
    stored.push({ ...doc, data: current });
    if (!ids.has(doc.collection)) ids.set(doc.collection, new Set());
    ids.get(doc.collection)!.add(doc.id);
  });

  for (const collection of [...TABLES.map((t) => t.collection), COLLECTIONS.uniqueKeys]) {
    const entry = (counts[collection] ??= { source: 0, firestore: 0 });
    entry.firestore = (await db.collection(collection).count().get()).data().count;
  }

  const brokenReferences = findBrokenReferences(stored, ids);
  const countsMatch = Object.values(counts).every((c) => c.source === c.firestore);
  return {
    ok: countsMatch && !missing.length && !mismatched.length && !brokenReferences.length,
    counts,
    missing,
    mismatched,
    brokenReferences,
    compared,
  };
}

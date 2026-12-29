# Lapisan database Cloud Firestore

Backend NestJS memakai Cloud Firestore database `(default)` lewat Firebase Admin SDK.
Supabase Auth dan Supabase Storage tidak berubah. Prisma/PostgreSQL tidak lagi dipakai aplikasi;
`backend/prisma/` disimpan sebagai acuan skema data lama.

## Status (25 Desember 2026)

| Item | Status |
|---|---|
| Project | `tanipilot-ba9d7`, database `(default)` |
| Rules dan indexes | sudah dideploy; 16 index komposit `READY` |
| Query baca di live (`npm run firebase:check-queries`) | 28 lulus (pemilik acak, hasil kosong) |
| Akses baca client tanpa login di live | ditolak (403) pada semua collection |
| Penulisan ke live, impor data, cutover | **belum dilakukan** |
| Migrasi data PostgreSQL asli | **belum diuji** (server lama tidak berjalan); baru diuji dengan data contoh |
| Frontend terhadap backend baru | **belum diuji** |

## 1. Konfigurasi

### Membuat project Firebase dan Firestore

Project tim (`tanipilot-ba9d7`) sudah jadi, jadi langkah ini hanya untuk project baru.

1. Buka <https://console.firebase.google.com> → **Create a project**. Google Analytics tidak diperlukan.
2. Di menu project, buka **Firestore Database** → **Create database**.
3. Pilih edisi **Standard**, database ID `(default)`, lalu lokasi terdekat (misalnya
   `asia-southeast2`, Jakarta). **Lokasi tidak bisa diubah setelah dibuat.**
4. Pilih **production mode** (akses client ditolak).
5. Deploy rules dan indexes dari repo (bagian 6), dengan `--project` diisi Project ID baru.
6. Buat service account key (di bawah).

### Variabel lingkungan

Isi `backend/.env`:

| Variabel | Keterangan |
|---|---|
| `FIREBASE_PROJECT_ID` | **Project ID** (Firebase Console → Project settings → General), bukan nama tampilan |
| `GOOGLE_APPLICATION_CREDENTIALS` | Path absolut file service account JSON |
| `FIRESTORE_EMULATOR_HOST` | Hanya untuk emulator, contoh `127.0.0.1:8080` |

Kredensial backend:

1. Firebase Console → Project settings → Service accounts → *Generate new private key*.
2. Simpan file **di luar folder repository**. Jangan dikirim lewat chat dan jangan di-commit.
3. Isi `GOOGLE_APPLICATION_CREDENTIALS` dengan path file tersebut.

Di server (Cloud Run dan sejenisnya) pakai service account bawaan lingkungan, tanpa file kunci.

Cek koneksi tanpa menulis apa pun (daftar collection dan jumlah dokumen):

```powershell
npm run firebase:check
```

Cek semua bentuk query (index) juga hanya membaca:

```powershell
npm run firebase:check-queries
```

`backend/.env` yang berisi project live membuat backend **menulis ke database live**. Untuk development,
set `FIRESTORE_EMULATOR_HOST`.

## 2. Emulator dan test

Butuh Node 22+ dan JDK 21+ di `PATH` (`firebase-tools` dikunci di versi 15; versi 16 butuh JDK 25).

```powershell
$env:Path = "C:\Program Files\Java\<folder-jdk>\bin;$env:Path"
```

```powershell
npm run test:emulator
```

```powershell
npm run emulator
```

`npm test` menjalankan unit test (tanpa emulator). `npm run test:emulator` menjalankan test integrasi
dengan project `demo-tanipilot`; test menolak berjalan tanpa emulator.

Bila emulator gagal start dengan `Unable to establish loopback connection` (Windows), arahkan socket
Java ke folder pendek yang sudah ada:

```powershell
$env:JAVA_TOOL_OPTIONS = "-Djdk.net.unixdomain.tmpdir=D:/tp-sock"
```

## 3. Pemetaan collection

ID dokumen = UUID lama (huruf kecil). Field, nama, dan referensi sama dengan kolom lama.
Tanggal disimpan sebagai Timestamp, kolom `jsonb` sebagai map (atau `{_jsonString}` bila bentuknya
ditolak Firestore, misalnya array bersarang).

| Model Prisma | Collection | Referensi |
|---|---|---|
| UserProfile | `users` | ID = user ID Supabase |
| Orchard | `orchards` | ownerId |
| Block | `blocks` | ownerId, orchardId |
| InventoryItem | `inventory` | ownerId |
| StockMovement | `stock_movements` | ownerId, itemId, realizationId |
| DoseRule | `dose_rules` | ownerId |
| Detection | `detections` | ownerId, blockId |
| WorkSchedule | `work_schedules` | ownerId, blockId, inventoryItemId, doseRuleId |
| Approval | `approvals` | ownerId, workScheduleId |
| WorkRealization | `work_realizations` | ownerId, workScheduleId |
| Report | `reports` | ownerId |
| AIConversation | `ai_conversations` | ownerId |
| AIMessage | `ai_messages` | conversationId (ownership lewat percakapan) |
| AuditLog | `audit_logs` | ownerId, entityType, entityId |
| (baru) | `unique_keys` | pengganti UNIQUE constraint |
| (baru) | `care_rules` | ownerId |
| (baru) | `recommendation_sessions` | ownerId, orchardId, blockId |

### Pengganti constraint PostgreSQL

| Dulu | Sekarang |
|---|---|
| email unik, `idempotencyKey` unik, satu realisasi per jadwal, satu mutasi per realisasi | dokumen `unique_keys`, ditulis dalam transaksi |
| foreign key | dicek dalam transaksi yang sama dengan penulisan |
| `ON DELETE CASCADE` (kebun/blok) | satu transaksi di `FarmRepository` |
| `ON DELETE SET NULL` | hapus aturan dosis dan cascade realisasi |
| urutan enum `verificationStatus` | diurutkan di `DoseRulesService` |
| urutan teks | `localeCompare('id')`; bisa sedikit berbeda dari collation PostgreSQL untuk karakter khusus |

### Index

`firestore.indexes.json` berisi index komposit untuk `stock_movements`, `detections`, `audit_logs`,
`ai_conversations`, `ai_messages`, dan `work_schedules`, serta menonaktifkan index pada field JSON
dan teks panjang. **Emulator tidak memaksa index**, jadi kelengkapannya baru terbukti di project live.
`firestore.rules` menolak semua akses client.

## 4. Kontrak untuk Yosef dan Putra: `TaniPilotDataService`

`backend/src/database/repositories/tanipilot-data.service.ts`. `DatabaseModule` bersifat global,
jadi cukup inject:

```ts
constructor(private readonly data: TaniPilotDataService) {}
```

`ownerId` **selalu** `@CurrentUser().id` (sesi Supabase yang sudah diverifikasi). Jangan pernah
mengambilnya dari body, query, atau argumen model AI. Semua method mengembalikan `Promise`.
Tipe entitas ada di `database/firestore/entities.ts`; tanggal berupa `Date`.

| Method | Hasil |
|---|---|
| `listOrchards(ownerId)` | `Orchard[]` non-simulasi, terbaru dahulu |
| `getOrchard(ownerId, orchardId)` | `Orchard` |
| `listBlocks(ownerId, orchardId?)` | `Block[]` non-simulasi, tanpa urutan |
| `getBlock(ownerId, blockId)` | `Block` |
| `listInventory(ownerId, category?)` | `InventoryItem[]` urut nama |
| `getInventoryItem(ownerId, itemId)` | `InventoryItem` |
| `listDoseRules(ownerId, { targetCrop?, verifiedOnly? })` | `DoseRule[]` tanpa urutan |
| `getDoseRule(ownerId, ruleId)` | `DoseRule` |
| `saveDraft(ownerId, NewDraft, actorType = 'USER')` | `WorkSchedule` berstatus DRAFT + audit log |
| `getWorkSchedule(ownerId, scheduleId)` | `WorkSchedule` |
| `saveApproval(ownerId, NewApproval)` | `Approval` + audit log |
| `listApprovals(ownerId, scheduleId)` | `Approval[]` terbaru dahulu |
| `confirmRealization(ownerId, RealizationInput)` | `{ realization, stockMovement \| null, replayed }` |
| `getRealization(ownerId, scheduleId)` | `WorkRealization \| null` |
| `saveReport(ownerId, NewReport)` | `Report` |
| `getReport(ownerId, reportId)` | `Report` |
| `listReports(ownerId)` | `Report[]` terbaru dahulu |
| `appendAuditLog(ownerId, { actorType, action, entityType, entityId?, details? })` | `AuditLog` |
| `listAuditLogs(ownerId, limit = 20)` | `AuditLog[]` terbaru dahulu |
| `createConversation(ownerId, title)` | `AiConversation` |
| `listConversations(ownerId, limit = 30)` | `AiConversation[]` terbaru diubah dahulu |
| `listMessages(ownerId, conversationId)` | `AiMessage[]` terlama dahulu |
| `appendMessage(ownerId, conversationId, { role, content, metadata? })` | `AiMessage` |

```ts
NewDraft = {
  blockId, title, workType, scheduledAt: Date,
  inventoryItemId?, doseRuleId?, plannedQuantity?, plannedUnit?,
  recommendationReason?, weatherContext?, limitations?, generatedByAi?
}
NewReport = { title, periodStart: Date | null, periodEnd: Date | null, summaryData, generatedByAi }
NewApproval = {
  workScheduleId, decision: 'APPROVED' | 'MODIFIED' | 'REJECTED',
  decisionNotes?, snapshotPlan?,
  nextStatus?: 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED'
}
RealizationInput = {
  workScheduleId, idempotencyKey, actualDate: Date, actualQuantityUsed: number,
  quantityUnit?, observations?, notes?, photoStoragePath?
}
```

Validasi panjang teks dan format input tetap tugas DTO pemanggil.

### Aturan approval dan realisasi

- `saveApproval` **tidak pernah** mengubah stok. Status jadwal hanya berubah bila `nextStatus` diisi.
  Jadwal `COMPLETED`/`CANCELLED` ditolak.
- `confirmRealization` hanya menerima jadwal `APPROVED`, lalu dalam satu transaksi menulis realisasi,
  inventaris, stock movement (`OUT_REALIZATION`, `quantityChange` negatif), status `COMPLETED`, dan
  audit log.
- Klien membuat satu `idempotencyKey` per aksi konfirmasi dan memakainya lagi saat retry. Key, jadwal,
  dan jumlah yang sama mengembalikan hasil lama dengan `replayed: true`.
- `quantityUnit`, bila diisi, harus sama dengan satuan stok (tidak ada konversi). Bila kosong,
  jumlah dianggap dalam satuan stok.
- Jadwal tanpa `inventoryItemId`, atau jumlah 0, dicatat tanpa stock movement.

### Error

Exception NestJS, langsung menjadi respons HTTP bila diteruskan dari controller.

| Exception | Kapan |
|---|---|
| `NotFoundException` (404) | ID tidak ada atau tidak sah |
| `ForbiddenException` (403) | data milik pengguna lain |
| `BadRequestException` (400) | stok tidak cukup, jumlah/satuan/tanggal tidak sah, aturan dosis belum terverifikasi |
| `ConflictException` (409) | status jadwal tidak sesuai, sudah direalisasi, `idempotencyKey` dipakai untuk permintaan lain, email dipakai akun lain |
| `ServiceUnavailableException` (503) | Firestore belum dikonfigurasi |

### Aturan pengairan/pemupukan dan riwayat rekomendasi

`care_rules`: `type` (`IRRIGATION` | `FERTILIZATION`), `cropType`, `weatherCondition`
(`RAIN_EXPECTED` | `NO_RAIN`), `growthPhase` (`VEGETATIVE` | `GENERATIVE`), `recommendation`,
`sourceName`, `sourceUrl`, `isSimulation`. Tidak memuat dosis. Aturan demo bertanda
`isSimulation: true`; prinsipnya dari panduan UF/IFAS Florida, bukan anjuran lapangan Indonesia.

`recommendation_sessions`: satu dokumen per rekomendasi, waktu memakai server timestamp.

| `status` | Arti |
|---|---|
| `WAITING_FEEDBACK` | rekomendasi awal tersimpan, menunggu pengguna |
| `FEEDBACK_RECEIVED` | ada konfirmasi/koreksi, belum ada hasil akhir (`lastReassessFailedAt` bila gagal) |
| `COMPLETED` | `finalRecommendation` tersimpan; `initialRecommendation` tetap ada |

Titik sambung (`TaniPilotDataService`, `ownerId` = `@CurrentUser().id`):

```ts
// 1. Setelah agent membuat rekomendasi awal
const { session } = await data.startRecommendation(ownerId, {
  requestId,            // satu per permintaan user, dipakai lagi saat retry
  orchardId,
  blockId,
  context: {
    weather,            // hasil WeatherService.getForecastForOwner; source & fetchedAt ikut tersimpan
    symptoms: ['bercak gelap di bawah daun'],
    // ID knowledge base (penyakit) dan URL sumber aturan pengairan/pupuk
    referenceIds: ['citrus-greasy-spot-eppo', ...rules.map((r) => r.sourceUrl)],
    careRuleIds: rules.map((r) => r.id),
    diseasePrediction,  // keluaran tool prediksi_penyakit
  },
  recommendation: { summary, irrigation, fertilization, disease },
});

// 2. Pengguna menjawab (juga tersedia: POST /api/v1/recommendations/:id/feedback)
await data.submitRecommendationFeedback(ownerId, session.id, {
  feedbackId,           // satu per kiriman, dipakai lagi saat retry
  type: 'CORRECTION',   // atau 'CONFIRM'
  note: 'Prakiraan hujan, tapi di kebun cuma mendung.',
});

// 3. Nilai ulang. Hasil akhir hanya tersimpan bila callback berhasil.
await data.reassessRecommendation(ownerId, session.id, async (s) => {
  // panggil Gemini dengan s.context, s.initialRecommendation, s.feedback
  return { summary, irrigation, fertilization, disease };
});
```

Aturan dibaca dengan `data.listCareRules(ownerId, { type, cropType, weatherCondition, growthPhase })`.
Ambang untuk menentukan `RAIN_EXPECTED` belum ditetapkan.

Endpoint: `GET /api/v1/recommendations?orchardId=`, `GET /api/v1/recommendations/:id`,
`POST /api/v1/recommendations/:id/feedback`. Rekomendasi awal dan akhir sengaja tidak bisa dikirim
dari client. Satu sesi menerima satu masukan.

ID referensi per label model penyakit: `greasy_spot` -> `citrus-greasy-spot-eppo`, `melanose` ->
`citrus-melanose-eppo`, `anthracnose` -> `citrus-anthracnose-ucipm`. `postbloom_fruit_drop` belum ada di
knowledge base; pakai URL `https://ask.ifas.ufl.edu/publication/CG007`.

Data demo (emulator saja, aman diulang): `npx ts-node scripts/seed-demo.ts <USER_ID>`.

## 5. Migrasi data lama

`backend/scripts/migrate-postgres-to-firestore.ts`. PostgreSQL hanya dibaca. Default dry-run.
Sumbernya `DIRECT_URL`, atau `DATABASE_URL` bila `DIRECT_URL` kosong.

```powershell
npm run migrate:firestore -- --source-only
```

Latihan ke emulator (jalankan `npm run emulator` di terminal lain, set
`$env:FIRESTORE_EMULATOR_HOST="127.0.0.1:8080"`):

```powershell
npm run migrate:firestore
```

```powershell
npm run migrate:firestore -- --commit
```

Ke Firebase live (hanya setelah disetujui):

```powershell
npm run migrate:firestore -- --commit --confirm-project=PROJECT_ID
```

- Dokumen identik dilewati; dokumen yang berbeda dilaporkan sebagai konflik dan tidak ditimpa kecuali
  `--overwrite`.
- Referensi rusak, duplikat unik, stok negatif, atau dokumen > 1 MiB menghentikan penulisan.
- Verifikasi (`--verify`, otomatis setelah `--commit`): jumlah per collection, keberadaan dan isi
  seluruh dokumen sumber, serta referensi.

## 6. Deploy rules dan indexes

Rules dan indexes sudah dideploy. Bila `firestore.rules` atau `firestore.indexes.json` berubah, deploy
dari folder `backend` dengan akun Google pemilik project (`npx firebase login`). Service account
backend tidak punya izin deploy. Jangan pakai `--force` (bisa menghapus index live).

```powershell
npx firebase deploy --only firestore --project tanipilot-ba9d7 --config ../firebase.json
```

## 7. Urutan cutover (belum dijalankan)

1. Pastikan index `READY` dan `npm run firebase:check-queries` lulus.
2. Hentikan penulisan ke aplikasi lama.
3. Migrasi dengan `--commit --confirm-project`, pastikan `VERIFIKASI LULUS`.
4. Jalankan backend baru dan uji. Pertahankan PostgreSQL sampai data dipastikan benar.

## 8. Perbedaan perilaku yang perlu diketahui

- `updatedAt` profil hanya berubah bila data profil berubah, tidak lagi di setiap request.
- `dashboard/overview` tetap mengirim `dataSource: "postgresql"` karena tipe frontend memakai nilai itu.
- Metadata pesan AI yang melebihi ~700 KB disimpan tanpa isi hasil tool.
- Hapus kebun/blok berjalan dalam satu transaksi; data anak yang sangat banyak bisa melampaui batas
  ukuran transaksi Firestore, dan penghapusan gagal utuh.

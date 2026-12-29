# Panduan Integrasi AI Agent Core TaniPilot

Dokumen ini disusun oleh **Putra** (penanggung jawab AI Agent Core, Orchestrator, Function Calling, Conversation Management, dan UI AI Assistant) sebagai panduan integrasi resmi bagi **Bella**, **Arya**, dan **Yosef**.

---

## 1. Arsitektur AI Agent Core

```mermaid
flowchart TD
    UI["UI AI Assistant (Ionic React: /ai & /ai-assistant)"] --> API["AiController (/api/v1/ai/*)"]
    API --> CHAT["GeminiChatService"]
    CHAT --> MEM["ConversationMemoryService"]
    CHAT --> PORT["CONVERSATION_PERSISTENCE_PORT"]
    PORT --> FIRESTORE["FirestoreConversationPersistenceAdapter (Bella)"]

    CHAT --> ORCH["AgentOrchestratorService"]
    ORCH --> PLAN["TaskPlannerService (Task Decomposition)"]
    ORCH --> GEM["GeminiService (@google/genai AUTO FC)"]
    ORCH --> REG["ToolRegistryService (Allowlist, Validasi & HITL Guard)"]

    REG --> BRIDGE["FunctionCallingService (Bridge Firestore & Open-Meteo)"]
    REG --> YOSEF["YOSEF_TOOLS_PORT (Approval, Submit & Revisi Draft)"]
    REG --> ARYA_IMG["PLANT_IMAGE_ANALYSIS_PORT (ImageAnalysisService)"]
    REG --> ARYA_RAG["AGRICULTURAL_KNOWLEDGE_PORT (Facade + KB Arya)"]
    REG --> ARYA_SEARCH["AGRICULTURAL_IMAGE_SEARCH_PORT (Referensi Visual)"]
```

### Prinsip Keamanan & Human-in-the-Loop
- AI **hanya** boleh menganalisis, merekomendasikan, menyusun rencana, menjelaskan alasan/keterbatasan, membuat/merevisi draft pekerjaan (`status: DRAFT`), dan mengajukan draft untuk ditinjau (`DRAFT → PENDING_APPROVAL` melalui `submit_for_approval` bila diminta). AI **dilarang** menyetujui, menolak, menjalankan pekerjaan, atau mengurangi stok secara otomatis.
- `ToolRegistryService` memblokir secara permanen pola tool berbahaya (`approve`, `reject`, `deduct`, `consume_stock`, `update_inventory_stock`, `delete_`, `drop_`, `execute_work`, `realize`, `complete_work`, `activate_schedule`, `sql`), serta menerapkan allowlist eksplisit, timeout per tool (`AI_TOOL_TIMEOUT_MS`), dan redaksi secret pada error.
- Loop Function Calling memakai `FunctionCallingConfigMode.AUTO` eksplisit dari `@google/genai`, dibatasi oleh `AI_MAX_TOOL_ITERATIONS`, `AI_MAX_TOOL_CALLS_PER_TURN`, dan `AI_TURN_TIMEOUT_MS`, serta dilengkapi **duplicate call guard** agar tidak terjadi infinite loop.
- Jika tool eksternal belum terintegrasi, registry mengembalikan status jujur `NOT_INTEGRATED` tanpa membuat data palsu.
- Model Gemini **tidak diubah sepihak** dan tetap mengikuti `GEMINI_MODEL` pada konfigurasi project (`AiConfigService`), dengan `generateChatTurnWithMeta` mencatat model aktual termasuk fallback.
- `AgriculturalKnowledgeService` bertindak sebagai **facade** yang menggabungkan korpus agronomi lokal (8 dokumen) dan `KnowledgeBaseService` milik Arya (32 entri `citrus-knowledge.json`) tanpa duplikasi URL maupun kebocoran lintas komoditas.

---

## 2. Kontrak Integrasi untuk Bella (Migrasi Firebase Cloud Firestore)

`GeminiChatService` tidak lagi mengimpor `PrismaService` secara langsung. Seluruh penyimpanan percakapan melalui token DI `CONVERSATION_PERSISTENCE_PORT`.

- **File Kontrak**: `backend/src/ai/contracts/conversation-persistence.port.ts`
- **Adapter Aktif (Firestore Bella)**: `backend/src/ai/persistence/firestore-conversation-persistence.adapter.ts`
- **Lokasi Swap DI**: `backend/src/ai/ai.module.ts`

### Method Wajib pada `ConversationPersistencePort`
| Method | Deskripsi |
| --- | --- |
| `listConversations(ownerId, limit?)` | Daftar percakapan milik `ownerId` (urut `updatedAt` desc) |
| `createConversation(input)` | Buat percakapan baru beserta `initialContext` opsional |
| `getConversationById(id)` | Ambil percakapan lengkap + `context` + `messages` (`null` jika tidak ada) |
| `appendMessage(input)` | Tambah pesan baru (wajib validasi `ownerId`) |
| `updateConversationTitle(ownerId, conversationId, title)` | Ubah judul percakapan (wajib validasi `ownerId`) |
| `saveConversationContext(ownerId, conversationId, context)` | Simpan `ConversationContextState` |
| `deleteConversation(ownerId, conversationId)` | Hapus percakapan dan seluruh pesannya (wajib validasi `ownerId`) |
| `touchConversation(conversationId)` | Perbarui `updatedAt` |

### Struktur Dokumen Firestore yang Disarankan
```
aiConversations/{conversationId}
  - ownerId: string (WAJIB untuk isolasi user)
  - title: string
  - context: ConversationContextState | null
      - activeOrchardId?, activeOrchardName?
      - activeBlockId?, activeBlockName?
      - lastPhotoReference?: { detectionId?, storagePath?, blockId?, blockName?, orchardName?, signedImageUrl?, uploadedAt, notes? }
      - lastAnalysisResult?: { detectionId?, suspectedIssue, visualSymptoms[], possibleCauses[], followUpAdvice?, limitations, sourceLabel, recordedAt }
      - lastRecommendations: string[]
      - activeDrafts: Array<{ id, title, workType, status, blockId?, blockName?, scheduledAt?, createdAt }>
      - pendingClarifications: string[]
      - userCorrections: Array<{ targetLabel?, note, createdAt }>
      - updatedAt: string (ISO)
  - createdAt: Timestamp
  - updatedAt: Timestamp
  - messages (subcollection)/{messageId}
      - conversationId: string
      - role: 'USER' | 'ASSISTANT' | 'TOOL' | 'SYSTEM'
      - content: string
      - metadata: object | null
      - createdAt: Timestamp
```

### Langkah Integrasi Bella
1. Buat `FirestoreConversationPersistenceAdapter implements ConversationPersistencePort`.
2. Pastikan setiap query memfilter atau memvalidasi `ownerId` untuk menjaga isolasi antar pengguna.
3. Di `backend/src/ai/ai.module.ts`, ganti:
   ```ts
   {
     provide: CONVERSATION_PERSISTENCE_PORT,
     useExisting: FirestoreConversationPersistenceAdapter,
   }
   ```
4. Catatan: pada `PrismaConversationPersistenceAdapter`, `context` disimpan sementara dalam metadata pesan `SYSTEM` bertanda `__TANIPILOT_CONTEXT_SNAPSHOT__` agar tidak perlu mengubah schema Prisma. Di Firestore, simpan langsung di field `context` pada dokumen percakapan.

### Keputusan Format ID (UUID vs Firestore Auto-ID)
Saat ini validasi ID pada modul AI masih mewajibkan format **UUID** di tiga lokasi:
- `backend/src/ai/ai.controller.ts` (`ParseUUIDPipe` pada `GET/PATCH/DELETE /ai/conversations/:id`)
- `backend/src/ai/dto/ai.dto.ts` (`@IsUUID()` pada `conversationId`, `orchardId`, `blockId`, `detectionId`)
- `backend/src/ai/tools/tool-registry.service.ts` (`UUID_REGEX` pada validasi parameter tool)

**Keputusan yang harus disepakati sebelum cutover Firestore:**
- **Opsi A (Direkomendasikan agar minim perubahan kontrak):** Adapter Firestore Bella menghasilkan document ID menggunakan UUID v4 (`crypto.randomUUID()`) sehingga kompatibel penuh dengan Prisma, DTO, `ParseUUIDPipe`, dan seluruh validasi tool tanpa perubahan.
- **Opsi B:** Jika Bella memilih Firestore auto-ID alfanumerik, validator pada ketiga file di atas harus diselaraskan bersama saat tahap integrasi (tidak diubah sepihak sekarang).

### Catatan Kebutuhan `ownerId` pada `ConversationPersistencePort`
- Enam method (`listConversations`, `createConversation`, `appendMessage`, `updateConversationTitle`, `saveConversationContext`, `deleteConversation`) sudah menerima `ownerId` secara eksplisit untuk isolasi antar pengguna.
- Dua method (`getConversationById(id)` dan `touchConversation(conversationId)`) **saat ini belum menerima `ownerId`** demi kompatibilitas dengan struktur root collection (`aiConversations/{conversationId}`) dan query PK Prisma.
- Jika Bella menggunakan **root collection** `aiConversations/{conversationId}` (direkomendasikan), kedua method dapat langsung membaca/memperbarui dokumen berdasarkan ID, dan pemeriksaan kepemilikan dilakukan di `GeminiChatService.getConversationOwned(ownerId, id)`.
- Jika Bella memilih **subcollection** `users/{ownerId}/aiConversations/{conversationId}`, maka signature `getConversationById` dan `touchConversation` perlu dikoordinasikan untuk menambahkan parameter `ownerId` (atau menggunakan query `collectionGroup` dengan indeks `id`/`ownerId`).

---

## 3. Kontrak Integrasi untuk Arya (Analisis Foto & Knowledge Base / RAG)

- **File Kontrak**: `backend/src/ai/contracts/external-modules.contracts.ts`
- **DI Token**:
  - `PLANT_IMAGE_ANALYSIS_PORT` → tool `analyze_plant_image`
  - `AGRICULTURAL_KNOWLEDGE_PORT` → tool `retrieve_agricultural_knowledge`
  - `AGRICULTURAL_IMAGE_SEARCH_PORT` → tool `search_plantation_images`
- **Status Saat Ini**: Ketiga tool sudah **`INTEGRATED`**:
  - `analyze_plant_image` terhubung ke `ImageAnalysisService.analyzeOwnedPlantImageForTool` (dengan validasi kepemilikan `ownerId` dan Supabase Storage privat).
  - `retrieve_agricultural_knowledge` terhubung ke `AgriculturalKnowledgeService` (facade yang menggabungkan 8 dokumen korpus lokal termasuk panduan keselamatan FAO + 32 entri `citrus-knowledge.json` milik Arya). Komoditas non-jeruk di luar keselamatan semprot mengembalikan `count: 0` secara jujur.
  - `search_plantation_images` terhubung ke `AgriculturalImageSearchService` (sumber ilmiah/terbuka terverifikasi).

### A. `PlantImageAnalysisPort` (`analyze_plant_image`)
Input (`AnalyzePlantImageToolInput`):
```ts
{
  ownerId: string;
  detectionId?: string;
  storagePath?: string;
  blockId?: string;
  notes?: string;
}
```
Output (`AnalyzePlantImageToolOutput`):
```ts
{
  detectionId?: string;
  suspectedIssue: string;       // Harus indikasi awal, bukan diagnosis pasti
  visualSymptoms: string[];
  possibleCauses: string[];
  followUpAdvice: string;
  limitations: string;          // Wajib jelaskan keterbatasan foto
  imageQualityNote?: string;
  sourceLabel: string;
  analyzedAt: string;           // ISO 8601
}
```

### B. `AgriculturalKnowledgePort` (`retrieve_agricultural_knowledge`)
Input (`RetrieveAgriculturalKnowledgeInput`):
```ts
{
  ownerId: string;
  query: string;
  cropType?: string;            // Contoh: CITRUS, MANGO, CRYSTAL_GUAVA
  topK?: number;                // 1–10
}
```
Output (`RetrieveAgriculturalKnowledgeOutput`):
```ts
{
  query: string;
  count: number;
  items: Array<{
    id: string;
    title: string;
    sourceName: string;
    sourceUrl?: string;
    excerpt: string;
    category?: string;
    relevanceScore?: number;
    verified?: boolean;
  }>;
  disclaimer: string;
}
```

### Langkah Integrasi Arya
1. Implementasikan `PlantImageAnalysisPort` dan/atau `AgriculturalKnowledgePort` di modul Arya.
2. Export provider tersebut dari modul Arya lalu daftarkan pada `AiModule` dengan token `PLANT_IMAGE_ANALYSIS_PORT` dan `AGRICULTURAL_KNOWLEDGE_PORT`.
3. `ToolRegistryService` akan otomatis mendeteksi keduanya melalui `@Optional() @Inject(...)`, mengubah status dari `WAITING_INTEGRATION` menjadi `INTEGRATED`, dan meneruskan eksekusi tool secara langsung.
4. Modul `ImageAnalysisService` yang sudah ada tidak diubah dan tetap melayani endpoint `/api/v1/ai/detect` hingga Arya siap menghubungkan/menggantikannya.

---

## 4. Kontrak Integrasi untuk Yosef (Backend Tools, Cuaca, Approval & Realisasi)

- **File Kontrak**: `backend/src/ai/contracts/external-modules.contracts.ts`
- **DI Token**: `YOSEF_TOOLS_PORT`
- Semua method bersifat **opsional** agar Yosef dapat mengintegrasikan bertahap tanpa memblokir tool lainnya.

### Status Integrasi Saat Ini (Terbaru)
- **`CONVERSATION_PERSISTENCE_PORT`** → **Terintegrasi** ke `FirestoreConversationPersistenceAdapter` (menggunakan `ConversationsRepository` Bella: `ai_conversations` & `ai_messages`).
- **`AGRICULTURAL_KNOWLEDGE_PORT`** → **Terintegrasi (Facade)** ke `AgriculturalKnowledgeService` + `KnowledgeBaseService` milik Arya (`citrus-knowledge.json`, 32 entri).
- **`PLANT_IMAGE_ANALYSIS_PORT`** → **Terintegrasi** ke `ImageAnalysisService.analyzeOwnedPlantImageForTool`.
- **`AGRICULTURAL_IMAGE_SEARCH_PORT`** → **Terintegrasi** ke `AgriculturalImageSearchService`.
- **`YOSEF_TOOLS_PORT`** → **Terintegrasi** untuk `get_approval_status` (read-only), `update_draft_work_plan` (`ApprovalWorkflowRepository.editPlan`, hanya `DRAFT`/`PENDING_APPROVAL` → `DRAFT`), dan `submit_for_approval` (`ApprovalWorkflowRepository.submitForApproval`, `DRAFT → PENDING_APPROVAL`, idempoten).
- Tool operasional lain (`get_orchard_data`, `get_block_data`, `get_inventory_data`, `get_weather_data`, `get_dose_rules`, `get_work_schedule`, `create_draft_work_plan`) terhubung lewat `FunctionCallingService` (yang sudah memakai repository Firestore Bella & Open-Meteo).

### Matriks Status Seluruh Tool Target
| Nama Tool | Pemilik | Keamanan | Status Saat Ini | Alias Legacy Didukung |
| --- | --- | --- | --- | --- |
| `get_orchard_data` | Yosef | `READ_ONLY` | `INTEGRATED_BRIDGE` | — |
| `get_block_data` | Yosef | `READ_ONLY` | `INTEGRATED_BRIDGE` | `get_block_details` |
| `get_inventory_data` | Yosef | `READ_ONLY` | `INTEGRATED_BRIDGE` | `get_inventory_status` |
| `get_weather_data` | Yosef | `READ_ONLY` | `INTEGRATED_BRIDGE` | `get_weather_forecast` |
| `get_dose_rules` | Yosef | `READ_ONLY` | `INTEGRATED_BRIDGE` | `get_verified_dose_rules` |
| `get_work_schedule` | Yosef | `READ_ONLY` | `INTEGRATED_BRIDGE` | — |
| `create_draft_work_plan` | Yosef | `DRAFT_ONLY` | `INTEGRATED_BRIDGE` | — |
| `update_draft_work_plan` | Yosef | `DRAFT_ONLY` | `INTEGRATED` | — |
| `submit_for_approval` | Yosef | `DRAFT_ONLY` | `INTEGRATED` | — |
| `get_approval_status` | Yosef | `READ_ONLY` | `INTEGRATED` | — |
| `analyze_plant_image` | Arya | `ADVISORY` | `INTEGRATED` | — |
| `retrieve_agricultural_knowledge` | Arya (Facade) | `READ_ONLY` | `INTEGRATED` | `plantation_knowledge_search` |
| `search_plantation_images` | Arya | `READ_ONLY` | `INTEGRATED` | `search_agricultural_images` |
| `get_recent_detections` | Legacy Bridge | `READ_ONLY` | `INTEGRATED_BRIDGE` | — |
| `generate_work_report` | Legacy Bridge | `DRAFT_ONLY` | `INTEGRATED_BRIDGE` | — |

### Kontrak `get_approval_status` (Yosef)
Input (`GetApprovalStatusInput`):
```ts
{
  ownerId: string;
  workScheduleId?: string;
  blockId?: string;
  limit?: number;
}
```
Output (`GetApprovalStatusOutput`):
```ts
{
  count: number;
  items: Array<{
    workScheduleId: string;
    title: string;
    scheduleStatus: 'DRAFT' | 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED' | 'COMPLETED' | 'CANCELLED';
    latestDecision?: 'APPROVED' | 'MODIFIED' | 'REJECTED' | null;
    decisionNotes?: string | null;
    decidedAt?: string | null;
    blockName?: string;
    scheduledAt?: string;
  }>;
  note: string;
}
```

### Catatan Keamanan Penting untuk Yosef
- `createDraftWorkPlan` **wajib** selalu membuat record berstatus `DRAFT` dan **tidak boleh** mengurangi stok inventaris. `ToolRegistryService` kini juga menerapkan **pemeriksaan runtime** yang menolak respons `createDraftWorkPlan` jika statusnya bukan `'DRAFT'`.
- **Permintaan Kontrak Atomik untuk `ApprovalWorkflowRepository.editPlan` (Hardening TOCTOU):**
  - Saat ini `ai.module.ts` menggunakan `DraftRevisionLockManager` (`backend/src/ai/tools/draft-revision-guard.ts`) untuk serialisasi revisi AI-vs-AI pada instance yang sama **serta** meneruskan `EditWorkPlanAtomicOptions` ke transaksi atomik Firestore `ApprovalWorkflowRepository.editPlan` (`usesAtomicEditPlan: true`).
  - Kontrak atomik pada `ApprovalWorkflowRepository.editPlan`:
    ```ts
    editPlan(
      ownerId: string,
      scheduleId: string,
      changes: Partial<Pick<WorkSchedule, 'title' | 'scheduledAt' | 'plannedQuantity'>>,
      options?: {
        allowedStatuses?: WorkScheduleStatus[]; // AI mengirim ['DRAFT', 'PENDING_APPROVAL']
        actorType?: 'USER' | 'AI_AGENT';
        revisionReason?: string | null;
      },
    ): Promise<WorkSchedule>
    ```
  - **Kriteria penerimaan (telah terpenuhi):**
    1. Pemeriksaan kepemilikan, validasi `allowedStatuses` (default kompatibel ke belakang jika `options` tidak dikirim), pembaruan field + reset status ke `DRAFT`, dan penulisan audit log `EDIT_WORK_PLAN` dengan `actorType` sesuai pemanggil (`'AI_AGENT'` untuk AI) berada dalam satu transaksi Firestore atomik.
    2. Jika dua instance serverless memodifikasi draft yang sama secara bersamaan atau status berubah menjadi `APPROVED`/`REJECTED`/`COMPLETED`/`CANCELLED`, transaksi Firestore melakukan retry/abort konflik tanpa *lost update*.
    3. Jika transaksi gagal, tidak ada audit log sukses palsu.
  - **Status Final Team Integration — Atomic Edit Plan (29 Desember 2026): `SELESAI & AKTIF`**
    - `ApprovalWorkflowRepository.editPlan` kini menerima parameter opsional `options`, memvalidasi runtime `actorType` (`'USER' | 'AI_AGENT'`) secara fail-closed, membatasi `AI_AGENT` ke `['DRAFT', 'PENDING_APPROVAL']` di dalam transaksi, menyimpan `revisionReason` (maks. 500 karakter / `null`), dan mencatat `EDIT_WORK_PLAN` dengan `actorType` sesuai pemanggil (`PASS`).
    - Validasi kepemilikan (`getOwned`), validasi status, update draft, dan penulisan audit log di `editPlan` berada dalam satu `this.db.runTransaction` (`PASS`).
    - Adapter Putra di `backend/src/ai/ai.module.ts` sudah mengaktifkan **`usesAtomicEditPlan: true`** dan meneruskan `allowedStatuses`, `actorType: 'AI_AGENT'`, serta `revisionReason` ke `workflow.editPlan(...)` (`PASS`).
    - Dengan `usesAtomicEditPlan: true` aktif, `executeGuardedDraftRevision` **tidak** lagi menulis audit log sekunder `REVISE_DRAFT_WORK_PLAN` sehingga tepat 1 event `EDIT_WORK_PLAN` (`AI_AGENT`) tercatat per revisi berhasil (tidak ada duplikasi audit).
    - Sebelumnya (saat status masih `BLOCKED BY TEAM INTEGRATION`), regresi disiapkan pada snapshot 19/19 unit suites (195 tests) dan 9/9 emulator E2E (49 tests); setelah integrasi aktif, hasil terbaru adalah 21/21 unit suites (206/206 tests `PASS`), Firestore Emulator E2E 10/10 suites (55/55 tests `PASS`), dan Live Gemini FC `PASS`.
    - Detail lengkap perbandingan, status per kriteria, dan verifikasi race condition tersedia di [KONTRAK_ATOMIK_EDIT_PLAN_YOSEF.md](./KONTRAK_ATOMIK_EDIT_PLAN_YOSEF.md).
- Proses persetujuan (*approval*), penolakan, perubahan status menjadi `APPROVED`, serta pengurangan stok saat realisasi pekerjaan tetap berjalan murni melalui aksi eksplisit pengelola kebun pada modul Yosef.
- `getDoseRules` **wajib** hanya mengembalikan aturan dosis berstatus `VERIFIED` dan `isSimulation = false`.
- `GeminiChatService` memvalidasi kepemilikan `contextRef` (`orchardId`, `blockId`, `detectionId`, dan prefix `storagePath` `${ownerId}/...`) melalui `ToolRegistryService` sebelum memasukkannya ke memori percakapan. Pastikan implementasi `getOrchardData`, `getBlockData`, dan `getRecentDetections` selalu memfilter berdasarkan `ownerId`.

### Catatan Koordinasi untuk Bella
- Terdapat 3 error ESLint pre-existing (`@typescript-eslint/no-unused-vars` untuk `_args`) pada `backend/src/database/firestore/firestore.service.spec.ts` baris 3, 4, dan 6. File tidak diubah oleh Putra agar tetap menghormati batas tanggung jawab modul.

---

## 5. Endpoint AI API (Ringkasan)

Semua endpoint berada di bawah `/api/v1/ai` dan dilindungi `SupabaseAuthGuard`.

| Method | Endpoint | Fungsi |
| --- | --- | --- |
| `GET` | `/ai/status` | Status runtime AI (tanpa membocorkan API key) |
| `GET` | `/ai/tools/registry` | Katalog kontrak tool & status integrasi modul |
| `GET` | `/ai/conversations` | Daftar percakapan milik pengelola |
| `POST` | `/ai/conversations` | Buat percakapan baru |
| `GET` | `/ai/conversations/:id` | Detail percakapan, pesan, dan `context` |
| `PATCH` | `/ai/conversations/:id` | Ubah judul percakapan |
| `DELETE` | `/ai/conversations/:id` | Hapus percakapan milik pengelola |
| `POST` | `/ai/chat` | Kirim pesan multi-turn (mendukung `contextRef` & `correction`) |
| `POST` | `/ai/detect` | Unggah & analisis awal foto tanaman (endpoint existing) |

---

## 6. Status Skenario Demonstrasi 12 Langkah (Terbaru)

| Langkah | Status Saat Ini |
| --- | --- |
| 1. Unggah foto daun & tanya apakah sehat | UI `/ai-assistant?tab=detect` & `/ai/detect` terintegrasi Supabase Storage privat; upload E2E via browser menunggu akun QA |
| 2. Analisis gambar multimodal (`PLANT_IMAGE_ANALYSIS_PORT`) | **Terintegrasi** ke `ImageAnalysisService.analyzeOwnedPlantImageForTool` |
| 3. Penjelasan hasil + keterbatasan | **Terintegrasi** di Orchestrator, Memory, & UI (`CLEAR`/`UNCLEAR`/`NOT_A_PLANT`) |
| 4. Pertanyaan lanjutan tindakan | **Terbukti** (unit, emulator E2E, & live Gemini FC) |
| 5. Mengingat konteks foto & percakapan sebelumnya | **Terintegrasi** di Firestore Bella (`ConversationMemoryService` + `contextRef`) |
| 6. Referensi pengetahuan pertanian (`AGRICULTURAL_KNOWLEDGE_PORT`) | **Terintegrasi** (facade 8 dok korpus + 32 entri `citrus-knowledge.json` Arya; live FC terbukti) |
| 7. Data kebun & cuaca Open-Meteo | **Terbukti** (Firestore + Open-Meteo nyata via bridge `FunctionCallingService`) |
| 8. Penjelasan sumber informasi | **Terintegrasi** di UI (`AgentActivityPanel` ramah petani & sumber referensi disanitasi) |
| 9. Koreksi / kendala dari pengguna | **Terbukti** (`correction` DTO, form inline UI, & live Gemini FC) |
| 10. Penyesuaian rekomendasi & revisi draft yang sama | **PASS (in-process & live FC) / BLOCKED (atomik lintas instance Yosef)** (`update_draft_work_plan` + `DraftRevisionLockManager` terbukti; `EDIT_WORK_PLAN` atomik `actorType: 'AI_AGENT'` & `allowedStatuses` menunggu patch Yosef) |
| 11. Pembuatan & pengajuan draft pekerjaan | **Terbukti** (`DRAFT` → `PENDING_APPROVAL` tanpa mengubah stok; live FC terbukti) |
| 12. Pengelola meninjau & menentukan persetujuan | **Terintegrasi** di backend (`ApprovalsService` / `ApprovalWorkflowRepository`) & UI `/approvals`; E2E browser terautentikasi menunggu akun QA |

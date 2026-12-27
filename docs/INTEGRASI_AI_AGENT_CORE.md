# Panduan Integrasi AI Agent Core TaniPilot

Dokumen ini disusun oleh **Putra** (penanggung jawab AI Agent Core, Orchestrator, Function Calling, Conversation Management, dan UI AI Assistant) sebagai panduan integrasi resmi bagi **Bella**, **Arya**, dan **Yosef**.

---

## 1. Arsitektur AI Agent Core

```mermaid
flowchart TD
    UI["UI AI Assistant (Ionic React)"] --> API["AiController (/api/v1/ai/*)"]
    API --> CHAT["GeminiChatService"]
    CHAT --> MEM["ConversationMemoryService"]
    CHAT --> PORT["CONVERSATION_PERSISTENCE_PORT"]
    PORT -.-> PRISMA["PrismaConversationPersistenceAdapter (Default Sementara)"]
    PORT -.-> FIRESTORE["Firestore Adapter (Integrasi Bella)"]

    CHAT --> ORCH["AgentOrchestratorService"]
    ORCH --> PLAN["TaskPlannerService (Task Decomposition)"]
    ORCH --> GEM["GeminiService (@google/genai)"]
    ORCH --> REG["ToolRegistryService (Validasi & HITL Guard)"]

    REG --> BRIDGE["FunctionCallingService (Bridge Existing)"]
    REG -.-> YOSEF["YOSEF_TOOLS_PORT (Integrasi Yosef)"]
    REG -.-> ARYA_IMG["PLANT_IMAGE_ANALYSIS_PORT (Integrasi Arya)"]
    REG -.-> ARYA_RAG["AGRICULTURAL_KNOWLEDGE_PORT (Integrasi Arya)"]
```

### Prinsip Keamanan & Human-in-the-Loop
- AI **hanya** boleh menganalisis, merekomendasikan, menyusun rencana, menjelaskan alasan/keterbatasan, dan membuat draft pekerjaan (`status: DRAFT`).
- `ToolRegistryService` memblokir secara permanen pola tool berbahaya (`approve`, `reject`, `deduct`, `consume_stock`, `update_inventory`, `delete_`, `execute_work`, `realize`, `complete_work`, `activate_schedule`, `sql`).
- Loop Function Calling dibatasi oleh `AI_MAX_TOOL_ITERATIONS` dan dilengkapi **duplicate call guard** agar tidak terjadi infinite loop.
- Jika tool eksternal belum terintegrasi, registry mengembalikan status jujur `NOT_INTEGRATED` tanpa membuat data palsu.
- Model Gemini **tidak diubah** dan tetap mengikuti `GEMINI_MODEL` pada konfigurasi project (`AiConfigService`).

---

## 2. Kontrak Integrasi untuk Bella (Migrasi Firebase Cloud Firestore)

`GeminiChatService` tidak lagi mengimpor `PrismaService` secara langsung. Seluruh penyimpanan percakapan melalui token DI `CONVERSATION_PERSISTENCE_PORT`.

- **File Kontrak**: `backend/src/ai/contracts/conversation-persistence.port.ts`
- **Adapter Default Sementara**: `backend/src/ai/persistence/prisma-conversation-persistence.adapter.ts`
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
- **Status Saat Ini**: Kedua tool berstatus **`WAITING_INTEGRATION`** (mengembalikan respons jujur `NOT_INTEGRATED` jika dipanggil sebelum diintegrasikan).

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
| `get_approval_status` | Yosef | `READ_ONLY` | **`WAITING_INTEGRATION`** | — |
| `analyze_plant_image` | Arya | `ADVISORY` | **`WAITING_INTEGRATION`** | — |
| `retrieve_agricultural_knowledge` | Arya | `READ_ONLY` | **`WAITING_INTEGRATION`** | — |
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
- Proses persetujuan (*approval*), penolakan, perubahan status menjadi `APPROVED`, serta pengurangan stok saat realisasi pekerjaan tetap berjalan murni melalui aksi eksplisit pengelola kebun pada modul Yosef.
- `getDoseRules` **wajib** hanya mengembalikan aturan dosis berstatus `VERIFIED` dan `isSimulation = false`.
- `GeminiChatService` memvalidasi kepemilikan `contextRef` (`orchardId`, `blockId`, `detectionId`, dan prefix `storagePath` `${ownerId}/...`) melalui `ToolRegistryService` sebelum memasukkannya ke memori percakapan. Pastikan implementasi `getOrchardData`, `getBlockData`, dan `getRecentDetections` selalu memfilter berdasarkan `ownerId`.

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

## 6. Status Skenario Demonstrasi 12 Langkah

| Langkah | Status Saat Ini |
| --- | --- |
| 1. Unggah foto daun & tanya apakah sehat | UI & endpoint `/ai/detect` siap; butuh konfigurasi storage/API key saat live |
| 2. Analisis gambar dari layanan Arya | **Menunggu integrasi** `PLANT_IMAGE_ANALYSIS_PORT` (kontrak siap) |
| 3. Penjelasan hasil + keterbatasan | Siap di Orchestrator, Memory, & UI |
| 4. Pertanyaan lanjutan tindakan | Siap |
| 5. Mengingat konteks foto sebelumnya | Siap (`ConversationMemoryService` + `contextRef`) |
| 6. Referensi pengetahuan pertanian (Arya) | **Menunggu integrasi** `AGRICULTURAL_KNOWLEDGE_PORT` (kontrak siap) |
| 7. Data kebun & cuaca (Yosef) | Berjalan via bridge existing; siap diswap ke `YOSEF_TOOLS_PORT` |
| 8. Penjelasan sumber informasi | Siap (kartu sumber & catatan keterbatasan pada UI) |
| 9. Koreksi / kendala dari pengguna | Siap (`correction` DTO + form inline pada UI) |
| 10. Penyesuaian rekomendasi | Siap (disuntikkan ke prompt & konteks memori) |
| 11. Menawarkan & membuat draft pekerjaan | Siap (`DRAFT` saja, tidak mengurangi stok) |
| 12. Pengelola meninjau & menentukan persetujuan | **Menunggu integrasi** modul Approval Yosef (`get_approval_status` kontrak siap) |

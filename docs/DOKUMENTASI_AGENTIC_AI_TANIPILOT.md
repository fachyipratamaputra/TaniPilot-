# Dokumentasi Arsitektur & Bukti Agentic AI — TaniPilot

**Tema Kompetisi:** *Agentic Era: Human-AI Collaboration in the Digital Economy*
**Lingkup:** AI Agent Core & Orchestrator (Tugas Putra)
**Diperbarui:** 29 Desember 2026

Dokumen ini menyajikan arsitektur aktual, mekanisme Gemini Function Calling resmi (`@google/genai`), batas keamanan Human-in-the-Loop, hasil pengujian terverifikasi, bukti eksekusi nyata pada emulator lokal + live Gemini + Open-Meteo, serta panduan demo lokal.

> Catatan kejujuran: seluruh bukti pengujian yang dicantumkan berasal dari eksekusi aktual pada 29 Desember 2026. Tidak ada data rahasia (API key, JWT, credential, atau service account) yang ditulis di dokumen ini.

---

## 1. Arsitektur AI Agent TaniPilot

```mermaid
flowchart TD
    USER["Pengelola Kebun (Browser / Mobile)"] --> FE["Ionic React Frontend (/ai, /ai-assistant, /approvals)"]
    FE -->|"HTTPS + Bearer Supabase JWT"| API["NestJS Backend (/api/v1/ai/*)"]
    API --> GUARD["SupabaseAuthGuard (fail-closed)"]
    GUARD --> CHAT["GeminiChatService"]
    CHAT --> MEM["ConversationMemoryService"]
    CHAT --> PERSIST["CONVERSATION_PERSISTENCE_PORT (Firestore Bella)"]
    CHAT --> ORCH["AgentOrchestratorService"]

    ORCH --> PLAN["TaskPlannerService (Task Decomposition)"]
    ORCH --> GEM["GeminiProvider / GeminiService (@google/genai)"]
    ORCH --> REG["ToolRegistryService (Allowlist + Validasi + HITL Guard)"]

    REG --> BRIDGE["FunctionCallingService (Bridge Firestore & Open-Meteo)"]
    REG --> YOSEF["YOSEF_TOOLS_PORT (Approval, Submit & Revisi Draft)"]
    REG --> ARYA_KB["AGRICULTURAL_KNOWLEDGE_PORT (Facade + KB Arya)"]
    REG --> ARYA_IMG["PLANT_IMAGE_ANALYSIS_PORT (Vision + Supabase Storage)"]
    REG --> ARYA_REF["AGRICULTURAL_IMAGE_SEARCH_PORT (Referensi Visual)"]

    BRIDGE --> FS[("Firebase Cloud Firestore")]
    BRIDGE --> OM["Open-Meteo Weather API"]
    YOSEF --> FS
    PERSIST --> FS
```

### Pembagian Tanggung Jawab Tim
| Anggota | Tanggung Jawab | Titik Integrasi dengan Agent Core |
| --- | --- | --- |
| **Bella** | Firebase Cloud Firestore, Admin SDK, repositories, collection schema | `CONVERSATION_PERSISTENCE_PORT` → `FirestoreConversationPersistenceAdapter` (`ConversationsRepository`) |
| **Yosef** | Operational workflow, Open-Meteo, approval, realization, inventory | `YOSEF_TOOLS_PORT` (`get_approval_status`, `submit_for_approval`, `update_draft_work_plan`) + bridge `FunctionCallingService` |
| **Arya** | Gemini Vision, Knowledge Base pertanian (`citrus-knowledge.json`), referensi visual | `AGRICULTURAL_KNOWLEDGE_PORT`, `PLANT_IMAGE_ANALYSIS_PORT`, `AGRICULTURAL_IMAGE_SEARCH_PORT` |
| **Putra** | AI Agent Core, Gemini Function Calling, Orchestrator, Task Planner, Memory, UI `/ai-assistant`, `AgentActivityPanel` | Mengoordinasikan seluruh port dengan guard keamanan & Human-in-the-Loop |

---

## 2. Alur Gemini Function Calling (Sesuai Dokumentasi Resmi Google)

```mermaid
sequenceDiagram
    participant U as Pengelola Kebun
    participant UI as AI Assistant UI
    participant BE as Backend Orchestrator
    participant G as Gemini (@google/genai)
    participant T as Backend Tool / API / Firestore

    U->>UI: Kirim pesan (mis. cek penyiraman kebun)
    UI->>BE: POST /api/v1/ai/chat (Bearer JWT)
    BE->>BE: Verifikasi Supabase JWT & ownership contextRef
    BE->>BE: Ambil konteks percakapan dari Firestore
    BE->>BE: TaskPlannerService susun rencana subtugas awal
    loop Maks. AI_MAX_TOOL_ITERATIONS (default 6) & turnTimeout (45s)
        BE->>G: contents + systemInstruction + functionDeclarations (mode: AUTO)
        G-->>BE: candidates[0].content (functionCalls[])
        BE->>BE: Validasi allowlist, schema, UUID, HITL blocklist, duplicate guard
        BE->>T: Eksekusi handler aktual (Firestore / Open-Meteo / KB / Draft)
        T-->>BE: Hasil eksekusi / error aman
        BE->>BE: Simpan bukti ter-sanitasi (tanpa secret/raw payload)
        BE->>G: role=user parts=[functionResponse {id?, name, response}]
    end
    G-->>BE: Respons akhir berbasis data aktual
    BE->>BE: Draft persistence honesty guard & KB guard
    BE->>UI: Balasan + draft + referensi + aktivitas ter-sanitasi
    UI->>U: Tampilkan jawaban & panel "Aktivitas TaniPilot AI"
```

Poin kepatuhan terhadap protokol resmi `@google/genai`:
- Deklarasi tools dikirim melalui `tools: [{ functionDeclarations }]` dengan `FunctionCallingConfigMode.AUTO`.
- `response.candidates[0].content.parts` dipertahankan utuh pada history `contents` (aman untuk `thoughtSignature` model Gemini terbaru).
- Hasil tool dikirim kembali sebagai `functionResponse` dengan `id` (bila tersedia), `name`, dan `response` yang terstruktur.
- Error tool dikembalikan dengan aman ke Gemini agar Agent dapat melakukan penyesuaian/klarifikasi tanpa crash.

---

## 3. Task Decomposition & Dynamic Reasoning

```mermaid
flowchart LR
    MSG["Instruksi Petani"] --> TP["TaskPlannerService"]
    TP --> CTX["Gabungkan Context Memory (Kebun/Blok/Foto/Draft)"]
    CTX --> PLAN["Rencana Subtugas (Intent & Kebutuhan Info)"]
    PLAN --> LOOP["Gemini FC Loop (AUTO)"]
    LOOP -->|"Keputusan Model"| T1["get_orchard_data / get_block_data"]
    LOOP -->|"Keputusan Model"| T2["get_weather_data (Open-Meteo)"]
    LOOP -->|"Keputusan Model"| T3["retrieve_agricultural_knowledge"]
    LOOP -->|"Hanya jika diminta"| T4["create_draft_work_plan / update_draft_work_plan"]
    T1 & T2 & T3 & T4 --> LOOP
    LOOP --> OUT["Rekomendasi Berbasis Bukti + Pembedaan Sumber Data"]
```

- `TaskPlannerService` berbasis heuristik membantu mengidentifikasi intent, komoditas, kebutuhan klarifikasi, KB enforcement guard, dan label progres — **bukan** daftar eksekusi statis.
- **Gemini sendiri** yang menentukan tool mana yang perlu dipanggil berdasarkan prompt pengguna dan hasil tool sebelumnya.
- Sistem membedakan tegas: fakta Firestore, prakiraan Open-Meteo, referensi Knowledge Base, kondisi lapangan yang disampaikan petani, dan kesimpulan AI.

---

## 4. Tool Registry & Kebijakan Keselamatan

| Kategori | Tools | Level Keamanan | Status Integrasi |
| --- | --- | --- | --- |
| Data Kebun & Blok | `get_orchard_data`, `get_block_data` | `READ_ONLY` | `INTEGRATED_BRIDGE` |
| Inventaris & Dosis | `get_inventory_data`, `get_dose_rules` (`VERIFIED` non-simulasi) | `READ_ONLY` | `INTEGRATED_BRIDGE` |
| Cuaca Eksternal | `get_weather_data` (Open-Meteo) | `READ_ONLY` | `INTEGRATED_BRIDGE` |
| Jadwal & Laporan | `get_work_schedule`, `get_recent_detections`, `generate_work_report` | `READ_ONLY` / `DRAFT_ONLY` | `INTEGRATED_BRIDGE` |
| Draft & Approval | `create_draft_work_plan` | `DRAFT_ONLY` | `INTEGRATED_BRIDGE` |
| Revisi & Pengajuan | `update_draft_work_plan`, `submit_for_approval` | `DRAFT_ONLY` | `INTEGRATED` (`YOSEF_TOOLS_PORT`) |
| Status Approval | `get_approval_status` | `READ_ONLY` | `INTEGRATED` (`YOSEF_TOOLS_PORT`) |
| Multimodal & RAG | `analyze_plant_image`, `retrieve_agricultural_knowledge`, `search_plantation_images` | `ADVISORY` / `READ_ONLY` | `INTEGRATED` (Port Arya / Facade) |
| Tambah/Ubah Master | `create_orchard`, `update_orchard_data`, `create_block`, `update_block_data`, `create_inventory_item`, `update_inventory_item`, `create_dose_rule` (`PENDING_REVIEW`) | `WRITE_DATA` | `INTEGRATED` (`AiDataToolsService`) |
| Penyesuaian Stok | `adjust_inventory_stock` | `CONFIRM_REQUIRED` | `INTEGRATED` (wajib konfirmasi manusia) |

Pola yang **diblokir permanen** di `ToolRegistryService`: `approve`, `reject`, `deduct`, `consume_stock`, `update_inventory_stock`, `delete_`, `drop_`, `execute_work`, `realize`, `complete_work`, `activate_schedule`, `sql`.

---

## 5. Human-in-the-Loop & Alur Draft → Approval

```mermaid
stateDiagram-v2
    [*] --> DRAFT: create_draft_work_plan (AI_AGENT)
    DRAFT --> DRAFT: update_draft_work_plan (Koreksi pengguna, tanpa duplikat)
    DRAFT --> PENDING_APPROVAL: submit_for_approval (AI_AGENT / User)
    PENDING_APPROVAL --> DRAFT: update_draft_work_plan (Revisi ulang sebelum disetujui)
    PENDING_APPROVAL --> APPROVED: Persetujuan manual pengelola (di /approvals)
    PENDING_APPROVAL --> REJECTED: Penolakan manual pengelola (di /approvals)
    APPROVED --> COMPLETED: Realisasi lapangan dikonfirmasi (stok baru berkurang)
```

Prinsip wajib:
- AI **tidak pernah** menyetujui atau menolak draft sendiri (`approve_work_plan` terblokir).
- Stok inventaris **tidak berubah** saat draft dibuat, direvisi, diajukan, maupun disetujui — hanya berkurang saat realisasi dikonfirmasi.
- `DraftRevisionLockManager` mencegah race condition AI-vs-AI dalam satu proses. **Dependency Yosef:** kontrak transaksi atomik `ApprovalWorkflowRepository.editPlan` (opsi `allowedStatuses` & `actorType`) masih diperlukan agar proteksi lintas instance serverless penuh dan `EDIT_WORK_PLAN` tercatat sebagai `AI_AGENT`.

---

## 6. Batas Keamanan (Security Boundaries)

- **Supabase Auth fail-closed:** `fallbackJwtEnabled: false`, semua endpoint `/api/v1/ai/*` terproteksi `SupabaseAuthGuard`.
- **Ownership isolation:** setiap query & tool execution memakai `ownerId` terverifikasi dari backend, bukan dari parameter model. Validasi `contextRef` menolak lintas pengguna (`403 Forbidden`).
- **Firebase Admin SDK backend-only:** Gemini tidak pernah menerima credential, service account, API key, JWT, atau akses DB langsung.
- **Anti-loop & resiliensi:** `AI_MAX_TOOL_ITERATIONS=6`, `AI_MAX_TOOL_CALLS_PER_TURN=12`, `AI_TOOL_TIMEOUT_MS=12000`, `AI_TURN_TIMEOUT_MS=45000`, duplicate call guard, retry eksponensial + jitter (`GeminiProvider`).
- **Sanitasi bukti berlapis:** `tool-evidence.sanitizer.ts` (backend) + `redactFarmerFacingText` (frontend) menyensor key/token/JWT/stack trace/nama internal class.
- **UI ramah petani:** `AgentActivityPanel` tidak menampilkan `traceId`, model, iterasi, `durationMs`, nama internal tool, raw `args`, maupun `thoughtSignature`.

---

## 7. Strategi & Hasil Pengujian (29 Desember 2026)

| Jenis Pengujian | Perintah | Hasil Aktual | Catatan |
| --- | --- | --- | --- |
| Backend Unit Tests | `npm test` (Jest) | **18/18 suites, 180/180 lulus** | Termasuk `final-integration-hardening.spec.ts` (14 test: konflik cuaca vs lapangan, guard false-positive revisi draft, kontrak atomik `editPlan`) |
| Backend Emulator E2E | `npm run test:emulator` (`demo-tanipilot`) | **9/9 suites, 49/49 lulus** | Mencakup `tahap6-demo-integration`, `firestore-data`, `tahap3-ai`, `tahap4-approvals-realizations`, `tahap5-ai-create-data`, `approval-flow` |
| Backend Typecheck & Build | `npm run typecheck && npm run build` | **EXIT 0** | Bersih |
| Backend Lint | `npm run lint` | **0 error di modul Putra** | 3 error pre-existing `_args` di `firestore.service.spec.ts` (milik Bella, tidak disentuh) |
| Live Gemini FC + Emulator + Open-Meteo | `verify-live-gemini-fc.ts` (`demo-tanipilot`) | **LULUS (exit 0)** | Self-recovery tool validation error + weather conflict guard live terbukti (Bagian 8) |
| Frontend Unit & Component Tests | `npm test` (Vitest) | **6/6 files, 38/38 lulus** | Termasuk route `/ai` alias, sidebar `TaniPilot AI`, `AgentActivityPanel` (semua state) |
| Frontend Typecheck, Lint, Build | `typecheck`, `lint`, `build` | **EXIT 0** | Bersih (warning bundle chunk >500 kB bersifat minor) |
| Browser E2E (Chrome 159 CDP) | Unauthenticated checks | **LULUS** | `/login`, redirect `/ai` `/ai-assistant` `/approvals` `/dashboard`, CORS `localhost:5173`, 401 guard, Supabase invalid-login error (`400`) |
| Browser E2E Authenticated | `/login` → `/ai-assistant` → `/approvals` | **BELUM DIUJI** | Menunggu akun QA khusus / local Supabase Auth (dilarang memakai/membuat akun production) |

---

## 8. Bukti Eksekusi Nyata Terbaru — Final Integration Hardening (29 Desember 2026)

Sumber: eksekusi terisolasi `backend/scripts/verify-live-gemini-fc.ts` terhadap Firestore Emulator `demo-tanipilot` + Open-Meteo + Gemini live (`gemini-3.5-flash-lite`, `FunctionCallingMode.AUTO`).

- **Seed sintetis:** `Kebun Jeruk Demo Live` (Batu, Malang `-7.8671, 112.5239`), `Blok Jeruk Keprok A1`, stok awal `Pupuk NPK 16-16-16` = **80 kg**.
- **Probe Gemini live:** `ok: true`, `modelUsed: gemini-3.5-flash-lite`, `6332 ms`.
- **Turn 1 (`turn1_initial_irrigation_check`, 15182 ms, 2 iterasi, 2 tool calls):**
  - `retrieve_agricultural_knowledge` (`18 ms`, `SUCCESS`): 5 referensi agronomi (*Phytophthora Root Rot*, *Dry Root Rot* — UC IPM).
  - `get_weather_data` (`863 ms`, `SUCCESS`): Open-Meteo Batu, Malang → *Badai petir, 22.9 °C, kelembapan 98%, hujan 2.18 mm, angin 3.1 km/jam • pengamatan 2026-12-29 14:15 (Asia/Jakarta)*.
- **Turn 2 (`turn2_create_draft_after_soil_info`, 5527 ms, 3 iterasi, 2 tool calls):**
  - Percobaan 1 `create_draft_work_plan` ditolak aman oleh validator backend (`plannedQuantity` harus > 0) dan error dikembalikan ke Gemini via `functionResponse`.
  - Percobaan 2 (pemulihan otonom model!) `create_draft_work_plan` (`862 ms`, `SUCCESS`) → Draft **`df4f5965-2ee9-4ba4-8bde-328f707d6245`** (`"Penyiraman Sore Blok Jeruk Keprok A1"`, status: **`DRAFT`**).
- **Turn 3 (`turn3_revise_same_draft`, 3485 ms, 2 iterasi, 1 tool call):**
  - `update_draft_work_plan` (`52 ms`, `SUCCESS`) → Memperbarui draft **ID sama** menjadi `"Penyiraman Sore Blok Jeruk Keprok A1 - Tanah Kering"` (status: **`DRAFT`**, total dokumen di emulator: **1** — tanpa duplikat, **tanpa false-positive banner**).
  - **Weather Conflict Guard aktif otomatis:** mendeteksi perbedaan antara laporan `"cuaca panas/tidak hujan"` / `"tanah kering"` dan data API `open-meteo` (*Badai petir, 22.9 °C, hujan 2.18 mm, kelembapan 98%*), lalu menambahkan catatan perbedaan data yang memisahkan fakta API vs observasi lapangan.
- **Turn 4 (`turn_submit_for_approval`, 2204 ms, 2 iterasi, 1 tool call):**
  - `submit_for_approval` (`43 ms`, `SUCCESS`) → Status berubah menjadi **`PENDING_APPROVAL`**.
- **Verifikasi Emulator & HITL:**
  - `draftCountInEmulator`: **1**
  - `stockBefore`: **80** → `stockAfter`: **80** (`stockUnchanged: true`)
  - `selfApproveBlocked`: **true** (`approve_work_plan` ditolak `BLOCKED`)
  - `auditActions`:
    1. `CREATE_DRAFT_WORK_PLAN` (`actorType: AI_AGENT`)
    2. `REVISE_DRAFT_WORK_PLAN` (`actorType: AI_AGENT`)
    3. `SUBMIT_FOR_APPROVAL` (`actorType: AI_AGENT`)
    4. `EDIT_WORK_PLAN` (`actorType: USER` — *menunggu penerapan patch di [KONTRAK_ATOMIK_EDIT_PLAN_YOSEF.md](./KONTRAK_ATOMIK_EDIT_PLAN_YOSEF.md)*)

---

## 9. Cara Menjalankan Demo Lokal (Terisolasi dari Production)

```powershell
# 1. Jalankan Firestore Emulator
cd backend
.\node_modules\.bin\firebase.cmd emulators:start --only firestore --project demo-tanipilot --config ..\firebase.json

# 2. Jalankan backend lokal terisolasi (terminal baru)
cd backend
$env:FIRESTORE_EMULATOR_HOST = "127.0.0.1:8080"
$env:FIREBASE_PROJECT_ID = "demo-tanipilot"
$env:GCLOUD_PROJECT = "demo-tanipilot"
$env:GOOGLE_APPLICATION_CREDENTIALS = ""
$env:DATABASE_URL = ""
$env:DIRECT_URL = ""
node dist/main.js

# 3. Jalankan frontend lokal (terminal baru)
cd frontend
npm run dev -- --port 5173 --strictPort

# 4. (Opsional) Jalankan ulang bukti live Gemini FC + emulator + Open-Meteo
cd backend
.\node_modules\.bin\firebase.cmd emulators:exec --only firestore --project demo-tanipilot --config ..\firebase.json "npx ts-node scripts/verify-live-gemini-fc.ts"
```

Buka `http://localhost:5173/login`, lalu masuk dengan akun QA khusus untuk mengakses `/ai` (alias ke `/ai-assistant`) dan `/approvals`.

---

## 10. Batasan & Dependency yang Masih Tersisa

1. **Kontrak atomik `ApprovalWorkflowRepository.editPlan` (Yosef — sudah aktif):** `usesAtomicEditPlan: true` sudah aktif di `backend/src/ai/ai.module.ts` dengan validasi runtime `actorType` (`'USER' | 'AI_AGENT'`), pembatasan status `['DRAFT', 'PENDING_APPROVAL']` untuk `AI_AGENT`, dan audit `EDIT_WORK_PLAN` atomik dalam satu transaksi Firestore (tanpa duplikasi `REVISE_DRAFT_WORK_PLAN`). Spesifikasi dan hasil verifikasi ada di [KONTRAK_ATOMIK_EDIT_PLAN_YOSEF.md](./KONTRAK_ATOMIK_EDIT_PLAN_YOSEF.md).
2. **Authenticated Browser E2E:** membutuhkan kredensial akun QA khusus atau instance Supabase Auth lokal agar skenario penuh di browser dapat diverifikasi tanpa menyentuh akun production.
3. **Penyatuan 7 tool bridge `FunctionCallingService` ke `YOSEF_TOOLS_PORT`:** saat ini berjalan nyata dengan Firestore & Open-Meteo, namun masih lewat bridge legacy dengan pemetaan alias (`get_block_details` ↔ `get_block_data`, dll.).
4. **Cakupan KB non-jeruk:** korpus saat ini terfokus pada `CITRUS` (32 entri Arya + korpus lokal) dan keselamatan aplikasi lintas komoditas FAO; komoditas perkebunan lain masih mengembalikan `count: 0` secara jujur hingga korpus Arya diperluas.
5. **Pre-existing lint di modul Bella:** 3 error `@typescript-eslint/no-unused-vars` (`_args`) di `backend/src/database/firestore/firestore.service.spec.ts`.

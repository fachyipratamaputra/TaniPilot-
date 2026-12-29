# Audit Kesiapan Lomba TaniPilot

> **Tanggal Audit:** 29 Desember 2026
> **Branch Aktif:** `main` (basis commit `3439829 Merge pull request #5 from fachyipratamaputra/feature/yosef-disease-tool`)
> **Target Deadline Lomba:** 6 Januari 2027
> **Status Akhir Kesiapan Demo:** **`SIAP DEMO DENGAN CATATAN`** *(bukan klaim seluruh fitur production-ready)*

---

## 1. Ringkasan Integrasi Empat Anggota

| Anggota | Tanggung jawab | Implementasi utama | Bukti pengujian | Status | Catatan terbuka |
| --- | --- | --- | --- | --- | --- |
| **Putra** | AI Agent Core, Gemini FC, Orchestrator, Task Planner, Memory, HITL Guard, UI AI Assistant | `agent-orchestrator.service.ts`, `task-planner.service.ts` (konflik selesai & staged), `tool-registry.service.ts`, `conversation-memory.service.ts`, `draft-revision-guard.ts`, `tool-evidence.sanitizer.ts`, `AiAssistantPage.tsx`, `AgentActivityPanel.tsx`, routing `/ai` → `/ai-assistant`, `usesAtomicEditPlan: true` aktif di `ai.module.ts`. | Backend 21/21 suites (206/206 tests), Frontend 7/7 files (41/41 tests, `EXIT 0`, 0 unhandled errors), Emulator E2E 10/10 suites (55/55 tests), Live Gemini FC `EXIT 0`. | **SELESAI** *(lingkup core)* | Ringkasan sanitizer 4 tool baru sudah diperbaiki; authenticated browser E2E menunggu akun QA. |
| **Bella** | Firebase Cloud Firestore, repository layer, transaksi, `care_rules`, `recommendation_sessions`, migrasi | 17 koleksi (`collections.ts`), `CareRulesRepository`, `RecommendationsRepository` (kini dengan audit log atomik), facade `TaniPilotDataService`, `RecommendationsController`, `demo-data.ts`, `seed-demo.ts`. | Emulator E2E 10/10 suites (55/55 tests) termasuk assertion `audit_logs` di `recommendations.e2e-spec.ts` & `firestore-data.e2e-spec.ts`. | **SEBAGIAN SELESAI** | `demo-data.ts` menandai `orchard`, `block`, `inventory` demo dengan `isSimulation: false` (karena `farm.repository.ts` memfilter `isSimulation == false`, sedangkan `care_rules` `isSimulation: true`); 3 error ESLint `_args` di `firestore.service.spec.ts` & audit log `RecommendationsRepository` sudah diperbaiki; **cutover Cloud Firestore production belum dilakukan**. |
| **Yosef** | Backend operational tools, cuaca Open-Meteo, approval workflow, realisasi & stok, LoRA service | `WeatherService`, `FarmToolsService` (`get_care_rules`, `prediksi_penyakit`, `save_recommendation`, `finalize_recommendation`), `ApprovalsModule`, `ApprovalWorkflowRepository` (patch atomik `editPlan` + validasi runtime fail-closed `actorType`/`decision`/`changes` + `async`), `WorkRepository.saveApproval` (snapshotPlan segar transaksional), `RealizationsService`, `ml/citrus-lora/`. | `farm-tools.spec.ts` & `approvals-realizations.spec.ts` PASS; Emulator E2E `approval-flow.e2e-spec.ts` (termasuk 2 test hardening baru), `tahap4-approvals-realizations.e2e-spec.ts`, & skenario atomik/konkurensi `F` di `tahap6-demo-integration.e2e-spec.ts` PASS; Live Gemini FC berhasil memanggil Open-Meteo, `get_care_rules`, `create_draft_work_plan`, `update_draft_work_plan` (`EDIT_WORK_PLAN` `AI_AGENT`), `submit_for_approval`. | **SEBAGIAN SELESAI** | `TANIPILOT_MODEL_URL` lokal belum diset sehingga server LoRA (`prediksi_penyakit`) belum aktif/live-verified. |
| **Arya** | Gemini Vision, Knowledge Base/RAG jeruk, referensi visual, dataset & validasi model | `ImageAnalysisService` (`CLEAR`/`UNCLEAR`/`NOT_A_PLANT`), `KnowledgeBaseService` + `citrus-knowledge.json` **v1.2.0 (44 entri)**, `AgriculturalImageSearchService`, `PlantDetectionMeta.tsx`, `plantDetectionMetaHelpers.ts`, `DetectionsPage.tsx`. | `knowledge-base.spec.ts`, `agricultural-image-search.spec.ts`, `PlantDetectionMeta.test.tsx`, `PlantUploadValidation.test.tsx` PASS; Live Gemini FC memanggil `retrieve_agricultural_knowledge` (5 referensi). | **SEBAGIAN SELESAI** | Upload foto browser terautentikasi ke Supabase Storage belum diuji dengan akun QA; `ml/citrus-lora/adapter/evaluation.json` berbasis 120 latih / 14 uji simulasi (`71,4%`); dataset `indonesia-ketahanan-pangan-panen-padi-2026` adalah data hasil panen **padi** (tidak relevan untuk penyakit jeruk); 2 warning fast-refresh di `PlantDetectionMeta.tsx` sudah diperbaiki. |

---

## 2. Arsitektur Aktual AI Agent

```mermaid
flowchart TD
    UI["Frontend Ionic React (/ai, /ai-assistant, AgentActivityPanel)"] --> API["AiController (/api/v1/ai/*)"]
    API --> CHAT["GeminiChatService + ConversationMemoryService"]
    CHAT --> PERSIST["FirestoreConversationPersistenceAdapter (ai_conversations, ai_messages)"]
    CHAT --> ORCH["AgentOrchestratorService"]
    ORCH --> PLAN["TaskPlannerService (merge tim + Putra)"]
    ORCH --> GEM["GeminiService (@google/genai FunctionCallingConfigMode.AUTO)"]
    ORCH --> REG["ToolRegistryService (Allowlist, Timeout, Redaksi, HITL Blocklist)"]
    REG --> FC["FunctionCallingService + TaniPilotDataService (Firestore)"]
    REG --> FT["FarmToolsService (get_care_rules, prediksi_penyakit, save/finalize_recommendation)"]
    REG --> WTH["WeatherService (Open-Meteo live)"]
    REG --> KB["AgriculturalKnowledgeService + KnowledgeBaseService (citrus-knowledge.json v1.2.0, 44 entri)"]
    REG --> IMG["ImageAnalysisService + AgriculturalImageSearchService"]
    REG --> YP["YOSEF_TOOLS_PORT (get_approval_status, update_draft_work_plan atomik, submit_for_approval)"]
    FT -. "Opsional (TANIPILOT_MODEL_URL belum aktif)" .-> LORA["ml/citrus-lora/service.py (FastAPI)"]
```

---

## 3. Alur Function Calling

1. `TaskPlannerService` memecah tujuan petani menjadi langkah terurut (termasuk `step_orchard_block`, `step_weather`, `step_care_rules`, `step_knowledge`, `step_disease_prediction`, `step_save_recommendation`, `step_draft_synthesis` dengan deteksi `hasActiveDrafts`).
2. `GeminiService` menjalankan `@google/genai` dengan **`FunctionCallingConfigMode.AUTO`** (`backend/src/ai/gemini.service.ts:102`).
3. `ToolRegistryService` memvalidasi argumen, memblokir pola berbahaya (`approve`, `reject`, `deduct`, `realize`, `delete_`, dsb.), menerapkan timeout, meredaksi secret, dan mencegah infinite loop.
4. `AgentOrchestratorService` mengembalikan hasil tool ke Gemini untuk penalaran lanjutan multi-iterasi, menjaga konsistensi fakta cuaca (`lastWeatherObservation`), dan menyisipkan banner `**Catatan Perbedaan Data:**` apabila klaim petani bertabrakan dengan data Open-Meteo.
5. `tool-evidence.sanitizer.ts` menyaring payload mentah dan secret sebelum disimpan ke Firestore maupun ditampilkan pada `AgentActivityPanel`.

---

## 4. Integrasi Firestore, Gemini, dan Open-Meteo

- **Cloud Firestore (diuji pada Emulator `demo-tanipilot`, bukan production):**
  - 17 koleksi terdefinisi di `backend/src/database/firestore/collections.ts`.
  - Seluruh baca/tulis pada pengujian otomatis & live FC berjalan di **Firestore Emulator (`127.0.0.1:8080`)**, **tidak** menggunakan database production. **Cutover Cloud Firestore production belum dilakukan.**
  - Supabase Auth & Supabase Storage tetap terpisah dari Firestore (kontrak autentikasi & path storage privat `${ownerId}/...` dipertahankan).
  - **Transparansi Data Demo (`isSimulation`):** Pada `backend/scripts/demo-data.ts`, `care_rules` bertanda `isSimulation: true`, sedangkan `orchard`, `block`, dan `inventory` demo sengaja bertanda `isSimulation: false` agar tidak disembunyikan oleh filter `farm.repository.ts:67,73,146,150` (`where('isSimulation', '==', false)`). Data demo tersebut hanya dibedakan lewat label teks `(Data Contoh)` dan wajib dinyatakan jujur sebagai data contoh/emulator saat demo.
- **Gemini Function Calling (Live):**
  - Model aktif: `gemini-3.5-flash-lite` (`GEMINI_API_KEY` lokal terkonfigurasi, nilai tidak pernah dicetak).
  - Probe & skenario multi-turn `scripts/verify-live-gemini-fc.ts` lulus (`EXIT 0`).
  - Turn 1 memanggil `get_weather_data`, `get_care_rules`, dan `retrieve_agricultural_knowledge` secara otomatis.
  - Turn 2 membuat 1 draft (`71b90de8-ba04-4c29-998f-9d0edd798765`, status `DRAFT`).
  - Turn 3 merevisi draft **yang sama** (`update_draft_work_plan`, tidak ada duplikat) dan menampilkan banner perbedaan cuaca vs laporan petani.
  - Turn 4 mengajukan draft (`submit_for_approval` → `PENDING_APPROVAL`).
  - Audit log atomik tercatat bersih: `EDIT_WORK_PLAN` (`AI_AGENT`), `SUBMIT_FOR_APPROVAL` (`AI_AGENT`), `CREATE_DRAFT_WORK_PLAN` (`AI_AGENT`) — tanpa duplikasi `REVISE_DRAFT_WORK_PLAN`.
- **Open-Meteo (Live):**
  - Terbukti live pada 29 Des 2026: lokasi Batu, Malang (`Hujan lokal ringan, 22.5 °C, kelembapan 96%, hujan 0.55 mm, angin 4.4 km/jam`, pengamatan `2026-12-29 15:45 Asia/Jakarta`).

---

## 5. Alur Human-in-the-Loop (HITL)

1. **AI membuat draft** (`create_draft_work_plan`) → selalu berstatus `DRAFT`.
2. **Petani memberi koreksi** → `update_draft_work_plan` memperbarui draft yang sama secara atomik (hanya `DRAFT`/`PENDING_APPROVAL` → kembali ke `DRAFT`, `actorType: 'AI_AGENT'`, `revisionReason` tersimpan, tanpa duplikasi audit) dan `finalize_recommendation` menyelesaikan sesi rekomendasi bila tersedia.
3. **AI mengajukan approval** (`submit_for_approval`) → `DRAFT → PENDING_APPROVAL` (idempoten, tercatat `AI_AGENT`).
4. **Blokir self-approval:** `ToolRegistryService` menolak `approve_work_plan` (`status: 'BLOCKED'`, `selfApproveBlocked: true` terverifikasi live).
5. **Keputusan manusia:** `POST /api/v1/approvals` atau `/approvals/:scheduleId/approve|reject` mengubah status menjadi `APPROVED`/`REJECTED` tanpa mengurangi stok.
6. **Stok inventaris:** Terbukti tetap `80 -> 80` (`stockUnchanged: true`) selama seluruh siklus rekomendasi, revisi, dan pengajuan approval; pengurangan stok hanya terjadi saat realisasi pekerjaan `APPROVED` oleh manusia.

---

## 6. Hasil Pengujian Lengkap (Eksekusi Aktual 29 Desember 2026)

| Pengujian | Target / Perintah | Hasil | Catatan |
| --- | --- | --- | --- |
| Backend Typecheck | `npm run typecheck` | `PASS` (`EXIT 0`) | Bersih tanpa error. |
| Backend Build | `npm run build` | `PASS` (`EXIT 0`) | `nest build` bersih. |
| Backend Unit Tests | `npm test` | `PASS` (`EXIT 0`) | **21/21 suites, 206/206 tests** lulus (termasuk `recommendations.repository.spec.ts` dan uji ringkasan 4 tool baru di `tool-evidence.sanitizer.ts`). |
| Backend ESLint | `npm run lint` | `PASS` (`EXIT 0`) | **0 error, 0 warning** (3 error `_args` di `firestore.service.spec.ts` telah diperbaiki). |
| Firestore Emulator E2E | `npm run test:emulator` (`demo-tanipilot`) | `PASS` (`EXIT 0`) | **10/10 suites, 55/55 tests** lulus (termasuk hardening `approval-flow.e2e-spec.ts`, assertion `audit_logs` `RecommendationSession` di `recommendations.e2e-spec.ts`, dan skenario atomik/konkurensi `F` di `tahap6-demo-integration.e2e-spec.ts`). |
| Live Gemini FC + Open-Meteo | `scripts/verify-live-gemini-fc.ts` (`demo-tanipilot`) | `PASS` (`EXIT 0`) | `gemini-3.5-flash-lite`, `draftCountInEmulator: 1`, `stockUnchanged: true` (`80 -> 80`), `selfApproveBlocked: true`, `EDIT_WORK_PLAN` tercatat `AI_AGENT`, Open-Meteo live Batu/Malang, `seedCareRules` 4 aturan (`isSimulation: true`), `get_care_rules` mengembalikan `"2 aturan perawatan dibaca (CITRUS • IRRIGATION) [data contoh]."`. |
| Frontend Typecheck | `npm run typecheck` | `PASS` (`EXIT 0`) | Bersih tanpa error. |
| Frontend Build | `npm run build` | `PASS` (`EXIT 0`) | `tsc -b && vite build` bersih. |
| Frontend Tests | `npm test` (Vitest) | `PASS` (`EXIT 0`) | **7/7 files, 41/41 tests PASS, tanpa unhandled errors**. |
| Frontend ESLint | `npm run lint` | `PASS` (`EXIT 0`) | **0 error, 0 warning** (2 warning fast-refresh di `PlantDetectionMeta.tsx` telah diperbaiki dengan memindahkan helper ke `plantDetectionMetaHelpers.ts`). |
| Live LoRA (`prediksi_penyakit`) | `TANIPILOT_MODEL_URL` | **BELUM TERVERIFIKASI** | Server LoRA belum aktif secara lokal. |
| Authenticated Browser E2E | `/ai-assistant`, upload Supabase Storage, `/approvals` | **BLOCKED** | Menunggu akun QA & browser E2E runner. |

### Validasi Empat Kriteria Dosen
1. **Beyond Text Generation:** `TERPENUHI` (operasi baca/tulis nyata di Firestore Emulator & API Open-Meteo).
2. **Tool Calling / Action Execution:** `TERPENUHI (sebagian live)` (`get_weather_data`, `get_care_rules`, `retrieve_agricultural_knowledge`, `create_draft_work_plan`, `update_draft_work_plan`, `submit_for_approval` terbukti live; `prediksi_penyakit` menunggu server LoRA aktif).
3. **Reasoning & Task Decomposition:** `TERPENUHI` (multi-step planning + `hasActiveDrafts` + deteksi konflik data cuaca vs petani).
4. **Human-in-the-Loop:** `TERPENUHI` (self-approval diblokir, stok tetap `80 -> 80`, dan `ApprovalWorkflowRepository.editPlan` kini atomik dalam 1 transaksi Firestore dengan `AI_AGENT` & perlindungan race condition).

---

## 7. Masalah yang Masih Terbuka

1. **Server LoRA (`TANIPILOT_MODEL_URL` — High):** belum aktif/live-verified di environment lokal sehingga `prediksi_penyakit` hanya terverifikasi via unit test mock.
2. **Authenticated browser E2E (High):** upload foto Supabase Storage privat & approval manual melalui browser dengan akun QA belum diuji.
3. **Cutover Cloud Firestore production (High):** belum dilakukan; seluruh pengujian E2E & live FC masih berjalan pada Firestore Emulator (`demo-tanipilot`).
4. **Demo data `isSimulation` (Medium):** `demo-data.ts` memberi `isSimulation: false` untuk orchard/block/inventory demo agar tampil di UI; wajib dinyatakan secara jujur sebagai data contoh saat demo.
5. **Audit log `recommendation_sessions` — SELESAI:** `RecommendationsRepository` kini menulis `CREATE_RECOMMENDATION`, `SUBMIT_RECOMMENDATION_FEEDBACK`, dan `FINALIZE_RECOMMENDATION` secara atomik di dalam transaksi Firestore (diuji unit & E2E Emulator, tanpa raw note sensitif dan tanpa duplikasi replay).
6. **Review koordinasi Yosef (Low):** tinjau diff patch atomik di `backend/src/approvals/approval-workflow.repository.ts` sebelum push ke remote.
7. **Sanitizer evidence 4 tool baru (`get_care_rules`, `prediksi_penyakit`, `save_recommendation`, `finalize_recommendation`) — SELESAI:** telah ditambahkan ringkasan spesifik & jujur di `tool-evidence.sanitizer.ts` (diuji di `tahap5-hardening.spec.ts` dan live `get_care_rules`).
8. **Lint error/warning lama — SELESAI:** 3 error `_args` di `firestore.service.spec.ts` dan 2 warning `react-refresh/only-export-components` di `PlantDetectionMeta.tsx` (helper dipindah ke `plantDetectionMetaHelpers.ts`) sudah diperbaiki sehingga `backend` & `frontend` ESLint bersih (`0 error, 0 warning`).
9. **Rate limiter in-memory (`agent-orchestrator.service.ts` — Low):** efektif untuk single-instance/demo lokal (default 15 pesan/menit per `ownerId` terverifikasi); belum terdistribusi antar-instance/serverless dan tidak memiliki sweep periodik key lama.

---

## 8. Risiko Keamanan

- **Scan secret seluruh 51 file staged:** **0 kebocoran kredensial nyata**. Seluruh pola yang cocok (`AIzaSyFakeKey...`, `AIzaSySecretMustHide...`, `AIzaSySecretKeyForTesting...`, `AIzaSyLeak`, dsb.) adalah fixture uji redaksi sintetis.
- **`tanipilot-conflict-sources.txt`:** tetap untracked, tidak di-stage, dan tidak diubah.
- **Konfigurasi production:** tidak ada perubahan pada `vercel.json`, `firebase.json`, `firestore.rules`, `firestore.indexes.json`, `Dockerfile`, CI workflow, `main.ts`, maupun `bootstrap.ts`.
- **Proteksi transaksi AI:** `actorType` pada `ApprovalWorkflowRepository` (`submitForApproval` & `editPlan`) kini divalidasi secara runtime fail-closed (`USER` atau `AI_AGENT`), `decide` memvalidasi runtime `'APPROVED' | 'REJECTED'`, ketiga method bersifat `async` agar error selalu kembali sebagai rejected `Promise`, `AI_AGENT` dibatasi di dalam transaksi ke `['DRAFT', 'PENDING_APPROVAL']`, dan `WorkRepository.saveApproval` menyegarkan `snapshotPlan` dari dokumen `schedule` di dalam transaksi.

---

## 9. Status Integrasi Atomic Edit

- **Status:** **`SELESAI & AKTIF`** (detail lengkap di [KONTRAK_ATOMIK_EDIT_PLAN_YOSEF.md](./KONTRAK_ATOMIK_EDIT_PLAN_YOSEF.md)).
- **`usesAtomicEditPlan`:** **`true`** di `backend/src/ai/ai.module.ts`.
- **Satu transaksi Firestore atomik:** `getOwned`, `requireStatus` (dengan defense-in-depth `AI_EDITABLE_STATUSES` khusus `AI_AGENT`), `tx.update` → `DRAFT`, dan `appendAuditLog(..., tx)` berada dalam 1 `this.db.runTransaction`.
- **Aturan status & aktor:** AI hanya dapat mengedit `DRAFT` dan `PENDING_APPROVAL`; `APPROVED` (serta `REJECTED`/`COMPLETED`/`CANCELLED`) ditolak di dalam transaksi; `actorType: 'AI_AGENT'` tercatat benar pada `EDIT_WORK_PLAN`; `revisionReason` tersimpan (maks. 500 karakter / `null`); audit tidak duplikat (tanpa `REVISE_DRAFT_WORK_PLAN`).
- **Race condition teruji di Firestore Emulator nyata (`tahap6-demo-integration.e2e-spec.ts` skenario `F`):**
  - **AI vs AI (`Promise.all`):** 2 `EDIT_WORK_PLAN` `AI_AGENT`, `previousStatus` terurut `['DRAFT', 'PENDING_APPROVAL']` (tidak ada status lama yang terpakai ulang).
  - **AI vs Human (`Promise.allSettled([editPlan, decide('APPROVED')])`):** tepat 1 menang, tidak pernah `DRAFT` menimpa `APPROVED`.

---

## 10. Status LoRA

- **Integrasi kode backend:** ada (`FarmToolsService` tool `prediksi_penyakit`, paket `ml/citrus-lora/service.py`, `workflow.py`, bobot adapter).
- **Status runtime lokal:** **BELUM AKTIF / BELUM LIVE-VERIFIED** (`TANIPILOT_MODEL_URL` tidak diset di `backend/.env`).
- **Status evaluasi (`ml/citrus-lora/adapter/evaluation.json`):** `Qwen/Qwen2.5-0.5B-Instruct` dilatih pada **120 skenario simulasi** dan diuji pada **14 skenario simulasi** (`21,4%` baseline → `71,4%` adapted; bukan data lapangan nyata).
- **Evaluasi dataset eksternal:** `indonesia-ketahanan-pangan-panen-padi-2026` adalah dataset hasil panen **padi** (~10k baris) — **tidak relevan** untuk penyakit jeruk dan **tidak dipakai** untuk training.

---

## 11. Status Kesiapan Demo Lomba

**`SIAP DEMO DENGAN CATATAN`** *(belum semua fitur dinyatakan production-ready)*

- **Siap untuk demo alur inti** (data kebun di Firestore Emulator + cuaca Open-Meteo real-time + `care_rules` + KB jeruk v1.2.0 44 entri + deteksi perbedaan data cuaca vs observasi petani + pembuatan/revisi 1 draft atomik tanpa duplikasi + pengajuan `PENDING_APPROVAL` + blokir self-approval + stok tidak berubah + Frontend Vitest `EXIT 0`).
- **Tetap wajib disampaikan secara jujur & ditindaklanjuti menuju 6 Januari 2027:**
  1. Demo otomatis saat ini menggunakan **Firestore Emulator (`demo-tanipilot`) & data demo**; **cutover Cloud Firestore production belum dilakukan**.
  2. **Server LoRA (`TANIPILOT_MODEL_URL`)** belum aktif/live-verified.
  3. **Authenticated browser E2E** (login, upload foto Supabase Storage privat, approval manual `/approvals`) masih menunggu akun QA.
  4. Review Yosef atas patch `backend/src/approvals/approval-workflow.repository.ts`, perbaikan minor ESLint `firestore.service.spec.ts` (Bella), dan ringkasan sanitizer 4 tool baru (Putra).

---

## 12. Daftar File yang Masuk Staging (51 File)

- **Modified (35):**
  - `README.md`
  - `backend/.env.example`
  - `backend/src/ai/agent-orchestrator.service.ts`
  - `backend/src/ai/ai.config.ts`
  - `backend/src/ai/ai.module.ts`
  - `backend/src/ai/contracts/conversation-persistence.port.ts`
  - `backend/src/ai/contracts/external-modules.contracts.ts`
  - `backend/src/ai/conversation-memory.service.ts`
  - `backend/src/ai/function-calling.service.ts`
  - `backend/src/ai/gemini-chat.service.ts`
  - `backend/src/ai/gemini.service.ts`
  - `backend/src/ai/knowledge/agricultural-knowledge.service.ts`
  - `backend/src/ai/task-planner.service.ts`
  - `backend/src/ai/tools/tool-registry.service.ts`
  - `backend/src/approvals/approval-workflow.repository.ts`
  - `backend/src/database/firestore/firestore.service.spec.ts`
  - `backend/src/database/repositories/recommendations.repository.ts`
  - `backend/src/database/repositories/work.repository.ts`
  - `backend/test/approval-flow.e2e-spec.ts`
  - `backend/test/recommendations.e2e-spec.ts`
  - `backend/test/tahap3-ai.e2e-spec.ts`
  - `backend/test/tahap5-ai-create-data.e2e-spec.ts`
  - `docs/INTEGRASI_AI_AGENT_CORE.md`
  - `frontend/src/App.test.tsx`
  - `frontend/src/App.tsx`
  - `frontend/src/components/ai/AiAssistant.test.tsx`
  - `frontend/src/components/ai/PlantDetectionMeta.test.tsx`
  - `frontend/src/components/ai/PlantDetectionMeta.tsx`
  - `frontend/src/components/ai/PlantDetectionPanel.tsx`
  - `frontend/src/components/ai/UiRevision.test.tsx`
  - `frontend/src/components/ai/aiUiHelpers.ts`
  - `frontend/src/layouts/MainLayout.tsx`
  - `frontend/src/pages/AiAssistantPage.tsx`
  - `frontend/src/pages/DetectionsPage.tsx`
  - `frontend/src/types/index.ts`
- **Added (16):**
  - `backend/scripts/verify-live-gemini-fc.ts`
  - `backend/src/ai/atomic-edit-plan-regression.spec.ts`
  - `backend/src/ai/final-integration-hardening.spec.ts`
  - `backend/src/ai/tahap3-agent-upgrades.spec.ts`
  - `backend/src/ai/tahap5-hardening.spec.ts`
  - `backend/src/ai/tahap6-3-kb-and-audit.spec.ts`
  - `backend/src/ai/tools/draft-revision-guard.ts`
  - `backend/src/ai/tools/tool-evidence.sanitizer.ts`
  - `backend/src/database/repositories/recommendations.repository.spec.ts`
  - `backend/test/tahap6-demo-integration.e2e-spec.ts`
  - `docs/AUDIT_KESIAPAN_LOMBA_TANIPILOT.md`
  - `docs/DOKUMENTASI_AGENTIC_AI_TANIPILOT.md`
  - `docs/KONTRAK_ATOMIK_EDIT_PLAN_YOSEF.md`
  - `frontend/src/components/ai/AgentActivityPanel.test.tsx`
  - `frontend/src/components/ai/AgentActivityPanel.tsx`
  - `frontend/src/components/ai/plantDetectionMetaHelpers.ts`
- **Dikecualikan dari staging (1 untracked):**
  - `tanipilot-conflict-sources.txt` (referensi lokal saja, tidak disentuh).

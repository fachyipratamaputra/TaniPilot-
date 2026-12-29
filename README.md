# TaniPilot

**AI Agent untuk Pengelolaan Perkebunan dengan Persetujuan Manusia (Human-in-the-Loop)**

TaniPilot adalah platform pengelolaan perkebunan buah (fokus implementasi awal: perkebunan jeruk) yang menggabungkan frontend **Ionic React + TypeScript + Vite + Capacitor** dan backend **NestJS + TypeScript** dengan integrasi **Google Gemini API (`@google/genai`) Function Calling (AUTO mode)**, **Firebase Cloud Firestore**, **Supabase Auth & Private Storage**, **Open-Meteo API**, serta **Knowledge Base / RAG jeruk v1.2.0 (44 entri)**.

Pengelola kebun tetap menjadi pengambil keputusan akhir sebelum rencana kerja dijalankan atau stok inventaris dikurangi.

## Arsitektur & Stack Utama

- **Frontend (`frontend/`)**: Ionic React, TypeScript, Vite, Tailwind CSS v4, Capacitor (Android/iOS-ready). Route AI terpadu di `/ai-assistant` (alias `/ai`).
- **Backend (`backend/`)**: NestJS REST API dengan prefix `/api/v1`, dokumentasi Swagger di `/api/docs`, fail-closed `SupabaseAuthGuard`.
- **AI Agent**: `@google/genai` dengan `FunctionCallingConfigMode.AUTO`, `TaskPlannerService`, `AgentOrchestratorService`, `ToolRegistryService` (allowlist, timeout, HITL blocklist, redaksi secret), `tool-evidence.sanitizer.ts`, dan `draft-revision-guard.ts`.
- **Database**: **Firebase Cloud Firestore** (17 koleksi, Admin SDK di backend; `firestore.rules` menolak seluruh akses langsung client). Skrip migrasi PostgreSQL/Prisma lama tetap disimpan hanya sebagai referensi migrasi.
- **Autentikasi & File Storage**: **Supabase Auth** (verifikasi JWT/claims fail-closed, tanpa fallback `JWT_SECRET` lokal) dan **Supabase Storage** (bucket privat `plant-detections`, path `${ownerId}/...`, signed URL TTL 60–3600 detik, validasi MIME JPEG/PNG/WEBP, batas 4 MB).
- **Cuaca**: **Multi-Provider Weather API** (`BMKG` berbasis kode wilayah ADM4 + `Open-Meteo` berbasis koordinat, mode `auto`, fallback terbatas, dan mode perbandingan terpisah; dipisahkan tegas dari kelembapan tanah aktual & observasi petani). Detail: [docs/WEATHER_MULTI_PROVIDER.md](docs/WEATHER_MULTI_PROVIDER.md).
- **Knowledge Base / RAG**: `citrus-knowledge.json` v1.2.0 (44 entri terkurasi dengan provenance & URL sumber). Tidak mencampur komoditas lain.
- **Deteksi Penyakit**:
  - **Aktif**: Gemini Vision (`analyze_plant_image` + kualitas `CLEAR`/`UNCLEAR`/`NOT_A_PLANT` + RAG).
  - **Opsional / Belum Aktif Lokal**: Model LoRA teks `ml/citrus-lora/` (`prediksi_penyakit`, membutuhkan `TANIPILOT_MODEL_URL`). Dilatih dari 120 skenario simulasi & diuji pada 14 skenario simulasi (`71,4%` exact match simulasi — bukan akurasi lapangan).

## Status Fitur (Per 29 Desember 2026)

- **Aktif & teruji unit/emulator**: AI Agent Orchestrator, Gemini FC AUTO, `ToolRegistryService`, `tool-evidence.sanitizer.ts`, atomic `update_draft_work_plan`, `submit_for_approval`, blokir self-approval, manajemen kebun/blok/inventaris/dosis/jadwal/approval/realisasi/rekomendasi di Firestore Emulator (`demo-tanipilot`), dan Knowledge Base jeruk v1.2.0.
- **Teruji API live**: Gemini Function Calling (`gemini-3.5-flash-lite`) dan Open-Meteo API.
- **Diuji melalui emulator (bukan production)**: Seluruh E2E & verifikasi live FC berjalan di Firestore Emulator (`127.0.0.1:8080`, project `demo-tanipilot`). **Cutover Cloud Firestore production belum dilakukan.**
- **Membutuhkan akun QA (BLOCKED untuk browser E2E live)**: Login/logout browser, upload foto live ke Supabase Storage privat, dan approval UI manual di `/approvals` dengan akun QA belum diuji end-to-end di browser.
- **Belum aktif / belum terverifikasi**: Server LoRA `TANIPILOT_MODEL_URL` belum dijalankan/dikonfigurasi lokal; endpoint mengembalikan pesan jujur `"Model prediksi penyakit belum tersedia."`.
- **Data demo**: Pada `backend/scripts/demo-data.ts`, `care_rules` bertanda `isSimulation: true`, sedangkan `orchard`, `block`, dan `inventory` contoh bertanda `isSimulation: false` (dengan label teks `(Data Contoh)`) agar tetap tampil oleh filter `FarmRepository`.

## Menjalankan Secara Lokal

### 1. Siapkan Environment Variables
- Salin `backend/.env.example` ke `backend/.env`
- Salin `frontend/.env.example` ke `frontend/.env.local` (atau `.env`)
- Jangan commit file `.env`, service account JSON, `GEMINI_API_KEY`, atau `SUPABASE_SECRET_KEY` ke Git.
- Lihat panduan lengkap di [docs/FIRESTORE.md](docs/FIRESTORE.md), [docs/SUPABASE_STORAGE_SETUP.md](docs/SUPABASE_STORAGE_SETUP.md), dan [docs/INTEGRASI_AI_AGENT_CORE.md](docs/INTEGRASI_AI_AGENT_CORE.md).

### 2. Jalankan Backend NestJS
```bash
cd backend
npm install
npm run start:dev
```
Backend berjalan di `http://localhost:3000/api/v1` dan Swagger di `http://localhost:3000/api/docs`.

### 3. Jalankan Frontend Ionic React
```bash
cd frontend
npm install
npm run dev
```
Frontend berjalan di `http://localhost:5173`.

### 4. Pengujian & Verifikasi
```bash
# Backend
cd backend
npm run typecheck
npm run build
npm run lint
npm test
npm run test:emulator          # Firestore Emulator E2E (butuh Java)

# Live Gemini FC + Open-Meteo di Firestore Emulator (terisolasi dari production)
npx firebase emulators:exec --only firestore --project demo-tanipilot --config ../firebase.json "npx ts-node scripts/verify-live-gemini-fc.ts"

# Frontend
cd frontend
npm run typecheck
npm run build
npm run lint
npm test
```

## Hasil Pengujian Terakhir (29 Desember 2026)

- Backend: `typecheck` PASS, `build` PASS, `lint` PASS (0 error, 0 warning), `jest` **21/21 suites (206/206 tests)** PASS (termasuk `recommendations.repository.spec.ts` untuk audit log atomik `RecommendationSession`).
- Firestore Emulator E2E (`demo-tanipilot`): **10/10 suites (55/55 tests)** PASS (termasuk assertion 3 event `audit_logs` di `recommendations.e2e-spec.ts` dan hardening validasi runtime `actorType`/`decision`/`editPlan` + snapshot transaksional `saveApproval` di `approval-flow.e2e-spec.ts`).
- Live Gemini FC (`gemini-3.5-flash-lite`) + Open-Meteo + Care Rules seed: PASS (`get_care_rules` mengembalikan `2 aturan perawatan dibaca (CITRUS • IRRIGATION) [data contoh].`, `draftCountInEmulator: 1`, `stockUnchanged: true` `80 -> 80`, `selfApproveBlocked: true`, audit `CREATE_DRAFT_WORK_PLAN`, `EDIT_WORK_PLAN`, `SUBMIT_FOR_APPROVAL` tercatat `AI_AGENT`).
- Frontend: `typecheck` PASS, `build` PASS, `lint` PASS (0 error, 0 warning), `vitest` **7/7 files (41/41 tests)** PASS.

## Dokumentasi Lainnya

- [docs/WEATHER_MULTI_PROVIDER.md](docs/WEATHER_MULTI_PROVIDER.md)
- [docs/AUDIT_KESIAPAN_LOMBA_TANIPILOT.md](docs/AUDIT_KESIAPAN_LOMBA_TANIPILOT.md)
- [docs/DOKUMENTASI_AGENTIC_AI_TANIPILOT.md](docs/DOKUMENTASI_AGENTIC_AI_TANIPILOT.md)
- [docs/INTEGRASI_AI_AGENT_CORE.md](docs/INTEGRASI_AI_AGENT_CORE.md)
- [docs/KONTRAK_ATOMIK_EDIT_PLAN_YOSEF.md](docs/KONTRAK_ATOMIK_EDIT_PLAN_YOSEF.md)
- [docs/FIRESTORE.md](docs/FIRESTORE.md)
- [docs/PLANT_AI_RAG.md](docs/PLANT_AI_RAG.md)
- [docs/SUPABASE_STORAGE_SETUP.md](docs/SUPABASE_STORAGE_SETUP.md)
- [docs/SETUP_DAN_CAPACITOR.md](docs/SETUP_DAN_CAPACITOR.md)

## Perintah Capacitor (Android & iOS)

```bash
cd frontend
npm run build
npx cap add android
npx cap sync
npx cap open android
```

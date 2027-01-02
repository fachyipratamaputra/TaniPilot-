# AGROWANA

**AI Agent untuk Pengelolaan Perkebunan dengan Persetujuan Manusia (Human-in-the-Loop)**

**AGROWANA** adalah aplikasi manajemen perkebunan multi-komoditas dengan AI Agent yang membantu pengelola menganalisis kondisi lapangan, mengolah data cuaca, memberikan rekomendasi agronomi, menyusun rencana kerja, dan mengambil keputusan melalui **Human-in-the-Loop**.

- **Versi kode terbaru:** **v0.1.2** (Android `versionCode`: **1002**)
- **Application ID:** `id.tanipilot.app`
- **Status rilis:** APK **release** `v0.1.2` telah dibangun dan diverifikasi, **menunggu publikasi GitHub Release** (belum ada tautan unduhan v0.1.2).

Pengelola kebun tetap menjadi pengambil keputusan akhir sebelum rencana kerja dijalankan atau stok inventaris dikurangi.

---

## Rilis & Panduan Instalasi Aplikasi Android

### APK Release AGROWANA v0.1.2 (Terbaru — Menunggu Publikasi)

- **Versi:** `0.1.2` (`versionCode` `1002`)
- **Jenis build:** **Release APK** (non-debuggable, ditandatangani dengan release keystore `agrowana-release`)
- **Application ID:** `id.tanipilot.app`
- **Nama file build lokal:** `app-release.apk`
- **Lokasi build lokal:** `frontend/android/app/build/outputs/apk/release/app-release.apk`
- **Ukuran file:** `8.365.899 byte` (sekitar `7,98 MB`)
- **SHA-256 APK:** `8d63713d367d2c537817ff4425da900362922bbbddfd40a6b63f2a6e0a3a52fe`
- **SHA-256 sertifikat signing (v2):** `f948ed27e4775f5034c8010104751f71ee82f02b7ed6da552240656a85f4bc8b`
- **Target nama aset saat publikasi GitHub Release:** `Agrowana-v0.1.2.apk`
- **Status publikasi:** Belum diunggah ke GitHub Release. Tautan unduhan resmi `v0.1.2` akan ditambahkan setelah release diterbitkan.

### Rilis Sebelumnya (Masih Aktif): AGROWANA v0.1.1

- [Halaman GitHub Release v0.1.1](https://github.com/fachyipratamaputra/TaniPilot-/releases/tag/v0.1.1)
- [Download APK Agrowana v0.1.1 (Debug APK)](https://github.com/fachyipratamaputra/TaniPilot-/releases/download/v0.1.1/app-debug.apk)
- **Catatan:** `v0.1.1` (`versionCode` `1001`) adalah build **debug APK** (`app-debug.apk`) yang ditujukan untuk demo/pengujian sebelumnya, **bukan** rilis produksi jangka panjang.

### A. Memasang APK Release v0.1.2 di HP Android

1. Salin file `app-release.apk` hasil build release ke folder **Download/Unduhan** di HP (atau unduh `Agrowana-v0.1.2.apk` dari GitHub Release resmi setelah dipublikasikan).
2. Jika sebelumnya terpasang **v0.1.1 (debug APK)**, **uninstall** aplikasi v0.1.1 terlebih dahulu karena v0.1.1 menggunakan *debug signing* sedangkan v0.1.2 menggunakan *release signing* (Android menolak update jika sertifikat berbeda).
   - Data yang tersimpan di backend (akun, kebun, blok, stok, jadwal, persetujuan, realisasi, rekomendasi, riwayat chat/deteksi) tetap aman.
   - Data lokal di HP (sesi login, status onboarding, cache lokasi cuaca, cache pemeriksa update, dan izin runtime) akan direset dan perlu login ulang.
3. Buka file APK melalui **File Manager / Files**.
4. Jika diminta izin keamanan, buka **Settings/Pengaturan** dan aktifkan **Install unknown apps / Izinkan dari sumber ini** untuk aplikasi yang digunakan membuka APK.
5. Ketuk **Install/Instal**, tunggu selesai, lalu buka aplikasi **Agrowana**.

### B. Pembaruan Aplikasi (In-App Updater Android)

- Pada platform Android, Agrowana memeriksa pembaruan melalui GitHub Releases API resmi:
  `https://api.github.com/repos/fachyipratamaputra/TaniPilot-/releases/latest`
- Format nama aset APK resmi yang dikenali updater adalah **`Agrowana-vX.Y.Z.apk`** (contoh untuk versi ini: `Agrowana-v0.1.2.apk`).
- Pemeriksaan memakai timeout **8 detik** dan cache lokal **24 jam**. Gangguan jaringan tidak mengunci login atau fitur aplikasi.
- Pemasangan tetap memerlukan tindakan dan konfirmasi pengguna di sistem Android (tidak ada instalasi diam-diam).
- Sumber versi aplikasi tunggal berada di `frontend/package.json` (`version`), lalu Gradle menghitung `versionCode = major * 1.000.000 + minor * 1.000 + patch` (`0.1.2` → `1002`). Detail: [docs/ANDROID_APP_UPDATE.md](docs/ANDROID_APP_UPDATE.md).

### C. Troubleshooting Instalasi

| Masalah | Solusi |
|---|---|
| `App not installed` / konflik paket | Jika sebelumnya memakai `v0.1.1` (debug APK), uninstall terlebih dahulu sebelum memasang `v0.1.2` (release APK) karena sertifikat signing berbeda. |
| `Install unknown apps blocked` | Aktifkan izin instalasi dari browser atau aplikasi File Manager yang digunakan. |
| `Signature mismatch` pada pembaruan release berikutnya | Pastikan APK menggunakan sertifikat release resmi yang sama. Jangan membuat atau mengganti keystore baru. |
| Unduhan atau koneksi gagal | Periksa koneksi internet dan ruang penyimpanan HP. |

### D. Catatan Keamanan

- Unduh APK hanya dari halaman [GitHub Releases resmi AGROWANA](https://github.com/fachyipratamaputra/TaniPilot-/releases).
- Jangan membagikan keystore, file `keystore.properties`, password, token, atau kredensial server.
- Jangan menaruh secret backend (`GEMINI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, kredensial akun demo, dsb.) di frontend maupun dokumentasi.

---

## Panduan Masuk sebagai Demo

AGROWANA menyediakan tombol **`Masuk sebagai Demo`** di halaman Login untuk memudahkan pengujian/penilaian tanpa membuat akun baru:

1. Buka aplikasi **AGROWANA** dan pastikan HP/perangkat terhubung ke internet.
2. Pada halaman **Login**, ketuk tombol **`Masuk sebagai Demo`**.
3. Backend memproses login menggunakan **Supabase Auth asli** (`POST /api/v1/auth/demo` dengan kredensial akun demo yang hanya disimpan di server — tidak tertanam di frontend maupun APK) dan rate limit server.
4. Setelah sesi valid, pengguna masuk dengan role **`ORCHARD_MANAGER`** dan penanda **`DATA DEMO`**.
5. Mode demo **bukan mode read-only / preview**: seluruh fitur milik `ORCHARD_MANAGER` dapat digunakan penuh, namun tetap terisolasi berdasarkan `ownerId` akun demo sehingga tidak dapat mengakses data pengguna lain.
6. Fitur **reset data demo** (`POST /api/v1/auth/demo/reset`) hanya dapat dipanggil oleh akun demo terverifikasi dan hanya memengaruhi dokumen milik `ownerId` akun demo.

---

## Fitur Utama Aplikasi

1. **Dashboard** — ringkasan kebun, blok, jadwal kerja, dan riwayat deteksi terbaru.
2. **Manajemen Kebun & Blok** — CRUD penuh dengan validasi kepemilikan (`ownerId`).
3. **Multi-Komoditas Perkebunan (8 Komoditas pada Data Demo)** — data demo memuat blok untuk **Kelapa Sawit, Karet, Kopi, Kakao, Teh, Kelapa, Tebu, dan Jeruk**. *(Catatan kejujuran cakupan: referensi pengetahuan terkurasi RAG saat ini mencakup `CITRUS` v1.2.0 / 44 entri; 7 komoditas lain berstatus `PLANNED_EXPANSION` pada registri komoditas).*
4. **Stok & Penggunaan Bahan** — manajemen pupuk/pestisida, indikator stok minimum, dan riwayat mutasi stok (`IN`, `ADJUSTMENT`, serta pengurangan otomatis saat realisasi).
5. **AI Agent & Tool Calling** — chat multi-turn dengan **23 tool terdaftar** (allowlist, timeout, HITL blocklist, redaksi secret) melalui Google Gemini API (`@google/genai`, `FunctionCallingConfigMode.AUTO`).
6. **Analisis Penyakit Tanaman** — unggah foto tanaman ke Supabase Storage privat (batas 4 MB) dan analisis Gemini Vision (`analyze_plant_image`). *(Catatan kejujuran: Vision belum tervalidasi sebagai model klasifikasi khusus untuk 7 komoditas ekspansi non-jeruk; model LoRA teks bersifat opsional dan belum aktif lokal).*
7. **Cuaca Multi-Provider (BMKG & Open-Meteo + Fallback)** — mendukung `open-meteo` (berbasis koordinat), `bmkg` (berbasis kode wilayah ADM4), mode `auto`, fallback otomatis terbatas, perbandingan provider, dan reverse-geocode. Detail: [docs/WEATHER_MULTI_PROVIDER.md](docs/WEATHER_MULTI_PROVIDER.md).
8. **Rekomendasi & Riwayat Rekomendasi** — penyimpanan sesi rekomendasi beserta mekanisme konfirmasi/koreksi kondisi lapangan.
9. **Jadwal Pekerjaan** — daftar jadwal/draft rencana kerja dengan filter blok & status serta paginasi laporan.
10. **Persetujuan & Realisasi (Human-in-the-Loop)** — alur `DRAFT` → `PENDING_APPROVAL` → `APPROVED` / `REJECTED` (menyetujui **tidak** mengurangi stok), dilanjutkan konfirmasi realisasi transaksional & idempoten yang mengurangi stok satu kali.
11. **Laporan & Print / Save as PDF** — laporan berbasis rentang tanggal dan pencetakan native Android (`AndroidPrintPlugin` melalui Android `PrintManager`, ISO A4) maupun `window.print()` di web.
12. **About Agrowana** — menampilkan identitas aplikasi, logo, deskripsi, dan versi dinamis (`v0.1.2`) dari `frontend/package.json`. *(Metadata nama tim, foto tim, tahun pengembangan, dan daftar anggota belum diisi pada `aboutContent.ts`).*

---

## Arsitektur & Layanan Backend

- **Frontend (`frontend/`):** Ionic React, TypeScript, Vite, Tailwind CSS v4, Capacitor Android (`id.tanipilot.app`).
- **Backend (`backend/`):** NestJS REST API (prefix `/api/v1`, Swagger `/api/docs`), aktif di produksi (`https://tanipilot-backend.vercel.app`).
- **Database:** **Firebase Cloud Firestore** (production aktif, Admin SDK di backend; `firestore.rules` menolak seluruh akses langsung client). Skrip PostgreSQL/Prisma lama disimpan hanya sebagai referensi migrasi.
- **Autentikasi & File Storage:** **Supabase Auth** (verifikasi JWT fail-closed via `SupabaseAuthGuard`, tanpa fallback `JWT_SECRET` lokal) dan **Supabase Storage** privat (bucket `plant-detections`).
- **AI & Cuaca:** Google Gemini API (`gemini-3.5-flash-lite`) serta cuaca multi-provider `open-meteo` & `bmkg` dengan fallback aktif (`GET /api/v1/health` mengonfirmasi database, auth, Gemini, dan cuaca siap).

---

## Status Verifikasi & Keterbatasan Saat Ini

- **Terverifikasi lewat build & audit kode/API (v0.1.2):**
  - `frontend`: `npm run typecheck`, `npm run lint`, `npm run build` **PASS**, serta unit test updater `appUpdate.test.ts` (**30/30 PASS**).
  - `npx cap sync android`: **PASS** (7 plugin Capacitor).
  - Build release APK (`:app:validateSigningRelease :app:assembleRelease`) menggunakan JDK 21 dan `signingConfigs.release`: **PASS**.
  - Verifikasi APK (`apksigner`, `aapt2`, `certutil`): `id.tanipilot.app`, `versionName 0.1.2`, `versionCode 1002`, non-debuggable, signing v2 valid, SHA-256 sertifikat & APK cocok, tanpa kredensial demo/secret tertanam di bundle JS.
  - Status backend produksi (`GET /api/v1/health` & `GET /api/v1/auth/demo/status`): aktif, `database.connected: true`, `auth.ready: true`, `demo: { enabled: true, configured: true }`.
- **Belum diverifikasi pada perangkat fisik:**
  - **Belum semua fitur diuji secara fisik di HP Android.** Instalasi APK release `v0.1.2`, splash screen, izin GPS/kamera, login demo dari HP, AI chat/tool calling di WebView Android, analisis penyakit end-to-end, cuaca BMKG/Open-Meteo dari perangkat, alur HITL di UI HP, serta dialog `PrintManager` (Save as PDF) masih menunggu hasil uji coba perangkat fisik.
- **Belum diterbitkan:**
  - GitHub Release `v0.1.2` belum dibuat dan aset `Agrowana-v0.1.2.apk` belum diunggah.
- **Belum dilengkapi:**
  - Metadata tim pengembang pada [frontend/src/pages/aboutContent.ts](frontend/src/pages/aboutContent.ts) masih kosong/placeholder (`"Belum ditambahkan."` / `"Belum dikonfirmasi."`).
- **Model LoRA opsional:**
  - Server `TANIPILOT_MODEL_URL` (`ml/citrus-lora/`) bersifat opsional dan belum aktif lokal; endpoint akan mengembalikan pesan jujur bahwa model belum tersedia.

---

## Build Release Android (Untuk Pengembang)

Build dilakukan dari lingkungan lokal yang memiliki Android SDK, JDK 21, dan konfigurasi signing release lokal (`frontend/android/keystore.properties` yang diabaikan Git — jangan commit file ini atau password keystore):

```powershell
# 1. Pemeriksaan & build frontend
cd frontend
npm run typecheck
npm run lint
npm run build

# 2. Sinkronisasi Capacitor Android
npx cap sync android

# 3. Verifikasi signing & build release APK (JDK 21)
cd android
$env:JAVA_HOME = "<path-ke-jdk-21>" # contoh: C:\Program Files\Eclipse Adoptium\jdk-21...
.\gradlew.bat :app:validateSigningRelease :app:assembleRelease --no-daemon
```

Output release APK: `frontend/android/app/build/outputs/apk/release/app-release.apk`.  
Panduan penomoran versi, signing, dan rilis GitHub: [docs/ANDROID_APP_UPDATE.md](docs/ANDROID_APP_UPDATE.md).

---

## Menjalankan Secara Lokal

### 1. Siapkan Environment Variables
- Salin `backend/.env.example` ke `backend/.env`
- Salin `frontend/.env.example` ke `frontend/.env.local` (atau `.env`)
- Jangan commit file `.env`, service account JSON, `GEMINI_API_KEY`, atau `SUPABASE_SECRET_KEY` ke Git.
- Lihat panduan di [docs/FIRESTORE.md](docs/FIRESTORE.md), [docs/SUPABASE_STORAGE_SETUP.md](docs/SUPABASE_STORAGE_SETUP.md), dan [docs/INTEGRASI_AI_AGENT_CORE.md](docs/INTEGRASI_AI_AGENT_CORE.md).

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

### 4. Pengujian & Verifikasi Lokal
```bash
# Backend
cd backend
npm run typecheck
npm run build
npm run lint
npm test
npm run test:emulator          # Firestore Emulator E2E (butuh Java)

# Frontend
cd frontend
npm run typecheck
npm run build
npm run lint
npm test
```

## Dokumentasi Lainnya

- [docs/ANDROID_APP_UPDATE.md](docs/ANDROID_APP_UPDATE.md)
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

# TaniPilot

**AI Agent untuk Pengelolaan Perkebunan dengan Persetujuan Manusia**

TaniPilot adalah platform pengelolaan perkebunan buah (fokus implementasi awal: perkebunan jeruk) yang menggabungkan frontend **Ionic React + Vite + Capacitor** dan backend **NestJS + Prisma + PostgreSQL (Supabase)** serta integrasi **Gemini API (`@google/genai`)** di sisi server. Pengelola kebun tetap menjadi pengambil keputusan akhir sebelum rencana kerja dijalankan atau stok diubah.

## Struktur Proyek
git add README.md
git status
- `frontend/` — Aplikasi web responsif & mobile-ready (Ionic React, TypeScript, Vite, Tailwind CSS v4 tanpa preflight, Capacitor)
- `backend/` — REST API NestJS (`/api/v1`), Swagger (`/api/docs`), Prisma 7 ORM, Supabase JWT guard
- `docs/` — Dokumentasi arsitektur, setup lokal, dan Capacitor Android/iOS
- `.env.example` — Template environment variable (frontend & backend)

## Menjalankan Secara Lokal (Tahap 1)

### 1. Siapkan Environment Variables
- Salin `backend/.env.example` ke `backend/.env`
- Salin `frontend/.env.example` ke `frontend/.env`
- Jangan menyimpan `GEMINI_API_KEY`, `DATABASE_URL`, atau `SUPABASE_SERVICE_ROLE_KEY` di frontend atau ke repository git.

### 2. Jalankan Backend NestJS
```bash
cd backend
npm install
npx prisma generate
npm run start:dev
```
Backend berjalan di `http://localhost:3000/api/v1` dan dokumentasi Swagger di `http://localhost:3000/api/docs`.

### 3. Jalankan Frontend Ionic React
```bash
cd frontend
npm install
npm run dev
```
Frontend berjalan di `http://localhost:5173`. Anda juga dapat menjalankan `ionic serve` dari folder `frontend/` jika Ionic CLI terpasang.

## Perintah Capacitor (Android & iOS)

Lihat panduan lengkap di [docs/SETUP_DAN_CAPACITOR.md](docs/SETUP_DAN_CAPACITOR.md).

```bash
cd frontend
ionic build        # atau npm run build
npx cap add android
npx cap sync
npx cap open android
```
=======
# TaniPilot-
>>>>>>> origin/main

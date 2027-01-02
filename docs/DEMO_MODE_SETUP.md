# Panduan Operasional Aktivasi Akun Demo AGROWANA (Panitia Kompetisi)

Panduan ini disusun spesifik untuk repositori dan infrastruktur **AGROWANA / TaniPilot** saat ini.

> **Penting (Keamanan):**
> - Jangan pernah menyimpan password, API key, token, atau secret di Git, frontend, APK, atau percakapan.
> - Variabel `DEMO_MODE_ENABLED`, `DEMO_ACCOUNT_EMAIL`, dan `DEMO_ACCOUNT_PASSWORD` **hanya** ditempatkan di environment **backend** (Vercel / `backend/.env` lokal).
> - Default aplikasi bersifat **fail-closed**: jika `DEMO_MODE_ENABLED` bukan `true` atau salah satu kredensial kosong, endpoint `POST /api/v1/auth/demo` menolak dengan HTTP `503`.

---

## Ringkasan Infrastruktur Proyek Saat Ini

| Komponen | Lokasi / Nilai Aktual |
| --- | --- |
| Supabase Project URL | `https://vhverqyricxosoqxtcrz.supabase.co` |
| Backend Hosting | **Vercel Serverless** (`backend/vercel.json`, `backend/api/index.ts`) |
| URL Backend Produksi | `https://tanipilot-backend.vercel.app/api/v1` (tercantum di `frontend/.env.production`) |
| Database Operasional | Cloud Firestore — Firebase Project ID: `tanipilot-ba9d7` |
| Bucket Foto Tanaman | `plant-detections` (wajib privat) |
| Frontend Web / Capacitor | `frontend/` (`applicationId`: `id.tanipilot.app`, `VITE_API_BASE_URL` menunjuk backend produksi) |

---

## 1. Lokasi Dashboard Supabase yang Perlu Dibuka

1. Buka [https://supabase.com/dashboard](https://supabase.com/dashboard) dan masuk ke akun pemilik proyek.
2. Pilih proyek Supabase dengan URL **`https://vhverqyricxosoqxtcrz.supabase.co`**.
3. Di menu navigasi kiri, buka **Authentication** → **Users**.

---

## 2. Cara Membuat Akun Khusus Demo (Non-Admin)

1. Pada halaman **Authentication → Users**, klik tombol **Add user** → **Create new user**.
2. Isi:
   - **Email:** gunakan email khusus demo non-pribadi (contoh format: `demo-panitia@domain-tim-anda.id`).
   - **Password:** buat password acak yang kuat dan simpan hanya di password manager Anda (jangan dikirim ke chat atau dimasukkan ke repository).
   - **User Metadata (opsional, via SQL/Dashboard setelah dibuat):** `{"full_name": "Panitia Kompetisi (Mode Demo)"}` — bila tidak diisi, backend otomatis memakai label `"Panitia Kompetisi (Mode Demo)"`.
3. Pastikan akun ini **bukan** akun pemilik/admin dan **tidak** memiliki hak istimewa di Supabase maupun Firebase.

---

## 3. Pengaturan Email Confirmation

- Saat membuat user melalui tombol **Add user → Create new user** di dashboard Supabase, centang opsi **Auto Confirm User** agar status email langsung terkonfirmasi.
- Dengan demikian, pengguna biasa (pendaftar baru) tetap mengikuti kebijakan email confirmation normal proyek tanpa harus menonaktifkan verifikasi email secara global.
- Pastikan kolom **Confirmed** pada baris akun demo menampilkan tanggal/status terkonfirmasi.

---

## 4. Environment Variable yang Harus Diisi (Hanya Backend)

Isi ketiga variabel berikut **hanya di environment backend** (jangan pernah memakai prefix `VITE_`):

| Nama Variable | Nilai | Keterangan |
| --- | --- | --- |
| `DEMO_MODE_ENABLED` | `true` | Mengaktifkan endpoint `POST /api/v1/auth/demo` dan penanda `isDemo`. Ubah ke `false` untuk menonaktifkan seketika. |
| `DEMO_ACCOUNT_EMAIL` | *(email akun demo dari langkah 2)* | Harus sama persis dengan akun di Supabase Auth. |
| `DEMO_ACCOUNT_PASSWORD` | *(password akun demo dari langkah 2)* | Disimpan hanya di server, tidak pernah dikembalikan ke client maupun dicetak ke log. |

Pastikan juga variabel backend lain yang sudah dipakai produksi tetap tersedia di Vercel:
- `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` (atau `SUPABASE_ANON_KEY`), `SUPABASE_SECRET_KEY` (atau `SUPABASE_SERVICE_ROLE_KEY`), `SUPABASE_STORAGE_BUCKET`
- `FIREBASE_PROJECT_ID`, kredensial Firebase service account produksi
- `GEMINI_API_KEY`, `GEMINI_MODEL`
- `WEATHER_PROVIDER`, `WEATHER_FALLBACK_ENABLED`, `WEATHER_TIMEOUT_MS`
- `CORS_ORIGIN` (pastikan mencakup origin web produksi dan `https://localhost` untuk Capacitor Android)

---

## 5. Lokasi Pengaturan Environment Backend Hosting (Vercel)

1. Buka [https://vercel.com/dashboard](https://vercel.com/dashboard).
2. Pilih proyek backend yang melayani **`https://tanipilot-backend.vercel.app`**.
3. Buka tab **Settings** → **Environment Variables**.
4. Tambahkan ketiga variabel (`DEMO_MODE_ENABLED`, `DEMO_ACCOUNT_EMAIL`, `DEMO_ACCOUNT_PASSWORD`) untuk environment **Production** (dan **Preview** bila diperlukan).
5. Karena perubahan environment variable Vercel baru aktif setelah deployment baru, **deploy ulang (Redeploy)** proyek backend dari kode branch `main` terbaru yang sudah berisi endpoint `/api/v1/auth/demo`.
   > Catatan: berdasarkan pengecekan per 2 Januari 2027, backend produksi `tanipilot-backend.vercel.app` belum memiliki route `/api/v1/auth/demo` (HTTP 404) karena perubahan lokal belum di-deploy.

---

## 6. Cara Memastikan Mode Demo Aktif (Tanpa Login / Tanpa Secret)

Jalankan request GET ke endpoint status non-rahasia:

```powershell
Invoke-RestMethod -Uri "https://tanipilot-backend.vercel.app/api/v1/auth/demo/status"
```

Respons yang diharapkan ketika sudah siap:
```json
{
  "enabled": true,
  "configured": true
}
```

- `enabled: false` berarti `DEMO_MODE_ENABLED` belum diset `true` (atau sudah dimatikan).
- `configured: false` berarti salah satu dari `SUPABASE_URL`, key Supabase, `DEMO_ACCOUNT_EMAIL`, atau `DEMO_ACCOUNT_PASSWORD` belum lengkap di environment backend.
- Endpoint ini **tidak** mengembalikan email, password, token, atau data kebun.

---

## 7. Cara Memeriksa Endpoint Demo End-to-End

1. Pastikan `GET /api/v1/auth/demo/status` mengembalikan `{"enabled": true, "configured": true}`.
2. Uji pembuatan sesi demo dari PowerShell (jangan menempelkan isi `access_token`/`refresh_token` ke log publik atau chat):
   ```powershell
   $res = Invoke-RestMethod -Uri "https://tanipilot-backend.vercel.app/api/v1/auth/demo" -Method POST
   [pscustomobject]@{
     isDemo = $res.isDemo
     hasAccessToken = [bool]$res.session.access_token
     hasRefreshToken = [bool]$res.session.refresh_token
     orchards = $res.demoSeeded.orchards
     blocks = $res.demoSeeded.blocks
     created = $res.demoSeeded.created
   }
   ```
   Yang diharapkan:
   - `isDemo: True`
   - `hasAccessToken: True`, `hasRefreshToken: True`
   - `orchards: 3`, `blocks: 8`
   - Pada pemanggilan kedua, `created: 0` (bukti seeding idempoten).
3. Verifikasi `GET /api/v1/auth/session` dengan header `Authorization: Bearer <access_token>` mengembalikan `isDemo: true`.
4. Verifikasi keamanan dari akun pengguna **normal** (bukan demo): `POST /api/v1/auth/demo/reset` wajib ditolak **HTTP 403**.
5. Verifikasi isolasi: akun normal tidak dapat membaca kebun/stok/rekomendasi milik akun demo, dan akun demo tidak dapat membaca milik akun normal.

---

## 8. Cara Menonaktifkan Mode Demo Jika Terjadi Masalah

1. Buka Vercel Dashboard → proyek backend → **Settings** → **Environment Variables**.
2. Ubah nilai `DEMO_MODE_ENABLED` menjadi `false` (atau hapus ketiga variabel demo).
3. Klik **Redeploy** pada deployment produksi terbaru agar perubahan segera berlaku.
4. Verifikasi `GET /api/v1/auth/demo/status` mengembalikan `{"enabled": false, ...}` dan `POST /api/v1/auth/demo` mengembalikan HTTP `503`.
5. Login akun pengguna normal **tidak terdampak** sama sekali.
6. Bila perlu memutus seluruh sesi demo yang sedang aktif, ubah password atau nonaktifkan sementara akun demo pada **Supabase Dashboard → Authentication → Users**.

---

## Catatan Penggunaan Bersama oleh Beberapa Panitia

- Seluruh panitia yang menekan **Masuk sebagai Demo** menggunakan satu identitas akun demo terisolasi (`ownerId` demo).
- Data demo **tidak pernah** bercampur dengan akun pengguna asli.
- Karena data demo dipakai bersama, perubahan stok, persetujuan, atau reset data oleh satu panitia dapat terlihat oleh sesi Demo lain yang aktif bersamaan.
- Aplikasi sudah menampilkan peringatan di **Dashboard** dan dialog **konfirmasi eksplisit** di **Profil Pengelola → Mulai ulang data demo**, serta backend menerapkan kunci reset per-akun agar dua reset serentak tidak saling merusak (`HTTP 409`).
- Untuk menghindari benturan saat penilaian berlangsung, panitia disarankan tidak menekan **Mulai ulang data demo** selama sesi presentasi panitia lain masih berlangsung.

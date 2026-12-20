# Konfigurasi Supabase Auth & Storage Privat (`plant-detections`) — TaniPilot

Dokumen ini menjelaskan langkah aktivasi keamanan cloud Supabase untuk Tahap 3. **Jangan pernah commit API Key atau secret ke repositori.**

## 1. Environment Variable yang Diperlukan

### `backend/.env`
```env
SUPABASE_URL=https://<project-ref>.supabase.co
SUPABASE_PUBLISHABLE_KEY=<publishable-key-dari-dashboard>
SUPABASE_SECRET_KEY=<secret-key-dari-dashboard>
SUPABASE_STORAGE_BUCKET=plant-detections
```
*(Nama lama `SUPABASE_ANON_KEY` dan `SUPABASE_SERVICE_ROLE_KEY` juga tetap didukung sebagai alias.)*

> **Penting:** Fallback `JWT_SECRET` lokal telah dinonaktifkan pada `SupabaseAuthGuard`. Jika `SUPABASE_URL` dan key Supabase belum terisi, seluruh endpoint terproteksi akan **fail closed** dengan status HTTP `503 Service Unavailable`.

### `frontend/.env`
```env
VITE_API_BASE_URL=http://localhost:3000/api/v1
VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<publishable-atau-anon-key>
```
Jangan pernah menaruh `SUPABASE_SECRET_KEY` atau `GEMINI_API_KEY` di `frontend/.env`.

---

## 2. Bucket Privat `plant-detections`

Buat bucket **privat** (`public = false`) di Supabase Dashboard → **Storage** → **New Bucket**:
- **Name:** `plant-detections`
- **Public bucket:** **OFF** (wajib privat)
- **File size limit:** `5 MB` (`5242880` bytes)
- **Allowed MIME types:** `image/jpeg`, `image/png`, `image/webp`

Backend menyimpan setiap objek dengan pola path terikat identitas pemilik:
```text
<ownerId>/<blockId>/<timestamp>-<uuid>.<ext>
```
Signed URL selalu dibuat oleh backend melalui `SupabaseService.createSignedUrl()` dengan validasi prefix `ownerId` dan TTL maksimal `3600` detik (1 jam).

---

## 3. Kebijakan RLS Storage (Opsional Pertahanan Berlapis)

Jika akses klien langsung ke Storage pernah diaktifkan di masa depan, terapkan kebijakan berikut di Supabase SQL Editor:

```sql
-- Hanya pemilik yang boleh mengunggah ke folder miliknya sendiri
CREATE POLICY "plant_detections_insert_own"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'plant-detections'
  AND (storage.foldername(name))[1] = auth.uid()::text
);

-- Hanya pemilik yang boleh membaca file miliknya sendiri
CREATE POLICY "plant_detections_select_own"
ON storage.objects FOR SELECT
TO authenticated
USING (
  bucket_id = 'plant-detections'
  AND (storage.foldername(name))[1] = auth.uid()::text
);

-- Hanya pemilik yang boleh menghapus file miliknya sendiri
CREATE POLICY "plant_detections_delete_own"
ON storage.objects FOR DELETE
TO authenticated
USING (
  bucket_id = 'plant-detections'
  AND (storage.foldername(name))[1] = auth.uid()::text
);
```

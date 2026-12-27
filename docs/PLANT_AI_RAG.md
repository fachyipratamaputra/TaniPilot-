# Analisis Foto Tanaman & Agricultural Knowledge Base (RAG)

Dokumentasi modul milik **Arya** (`feature/plant-ai-rag`) pada proyek **TaniPilot**.
Fokus tahap ini adalah tanaman **jeruk (`CITRUS`)**, dengan struktur metadata yang siap diperluas ke `MANGO` dan `CRYSTAL_GUAVA`.

Modul ini **tidak** mengubah:
- `backend/src/database/` (kontrak Firestore milik Bella)
- `backend/src/weather/` dan `backend/src/approvals/` (milik Yosef)
- `backend/src/ai/agent-orchestrator.service.ts`, `function-calling.service.ts`, dan `gemini-chat.service.ts` (milik Putra)

---

## 1. Sumber Pengetahuan yang Benar-Benar Diakses & Diverifikasi

Dataset lokal: [`backend/src/knowledge-base/data/citrus-knowledge.json`](../backend/src/knowledge-base/data/citrus-knowledge.json) (versi `1.0.0`, 10 entri `CITRUS`).
Semua entri hanya diringkas dari halaman publik yang **berhasil dibuka langsung (HTTP 200)** pada **2026-12-27**. Tidak ada sumber, URL, kutipan, maupun dosis yang dikarang.

| ID Dokumen | Judul / Topik | Sumber | URL | Pembaruan Sumber |
|---|---|---|---|---|
| `citrus-hlb-ucipm` | Huanglongbing (`disease`) | UC Statewide IPM Program (UC ANR) | https://ipm.ucanr.edu/agriculture/citrus/huanglongbing/ | 2023-07 |
| `citrus-acp-ucipm` | Asian Citrus Psyllid / Kutu Loncat Jeruk (`vector`) | UC Statewide IPM Program (UC ANR) | https://ipm.ucanr.edu/agriculture/citrus/asian-citrus-psyllid/ | 2024-11 |
| `citrus-leafminer-ucipm` | Citrus Leafminer / Penggerek Daun (`pest`) | UC Statewide IPM Program (UC ANR) | https://ipm.ucanr.edu/agriculture/citrus/citrus-leafminer/ | 2025-02 |
| `citrus-aphids-ucipm` | Aphids / Kutu Daun (`pest`) | UC Statewide IPM Program (UC ANR) | https://ipm.ucanr.edu/agriculture/citrus/aphids/ | 2020-07 |
| `citrus-sooty-mold-ucipm` | Sooty Mold / Embun Jelaga — Pest Note 74108 (`secondary_condition`) | UC Statewide IPM Program (UC ANR) | https://ipm.ucanr.edu/PMG/PESTNOTES/pn74108.html | 2020-09 |
| `citrus-thrips-ucipm` | Citrus Thrips (`pest`) | UC Statewide IPM Program (UC ANR) | https://ipm.ucanr.edu/agriculture/citrus/citrus-thrips/ | 2025-01 |
| `citrus-phytophthora-gummosis-ucipm` | Phytophthora Gummosis / Blendok (`disease`) | UC Statewide IPM Program (UC ANR) | https://ipm.ucanr.edu/agriculture/citrus/phytophthora-gummosis/ | 2019-01 |
| `citrus-phytophthora-root-rot-ucipm` | Phytophthora Root Rot / Busuk Akar (`disease`) | UC Statewide IPM Program (UC ANR) | https://ipm.ucanr.edu/agriculture/citrus/phytophthora-root-rot/ | 2019-01 |
| `citrus-brown-rot-ucipm` | Brown Rot / Busuk Cokelat Buah (`disease`) | UC Statewide IPM Program (UC ANR) | https://ipm.ucanr.edu/agriculture/citrus/brown-rot/ | 2019-01 |
| `citrus-canker-eppo` | *Xanthomonas citri* pv. *citri* — `XANTCI` Overview (`quarantine`) | EPPO Global Database | https://gd.eppo.int/taxon/XANTCI | — *(kode dibuat 2002-11-10)* |

### Catatan Akses & Lisensi (Jujur)
- **UC IPM (`ipm.ucanr.edu`):** seluruh 9 halaman di atas terbuka bebas tanpa login (`HTTP 200`). Halaman `https://ipm.ucanr.edu/about/copyright/` mengembalikan *"Page not published"* saat diuji, sehingga setiap entri ditulis ulang sebagai ringkasan (bukan salinan penuh) dengan atribusi dan tautan sumber asli.
- **EPPO Global Database (`gd.eppo.int/taxon/XANTCI`):** terbuka bebas tanpa login (`HTTP 200`), tetapi halaman `/about` mengembalikan `404` saat diuji. Karena halaman overview publik hanya memuat taksonomi, kode `XANTCI`, sinonim ilmiah, dan nama umum, entri `citrus-canker-eppo` **tidak** mencantumkan gejala atau panduan penanganan rinci.
- **Sumber yang diuji tetapi tidak dimasukkan:**
  - `https://edis.ifas.ufl.edu/publication/PP274` → `HTTP 410 Gone`
  - `https://ipm.ucanr.edu/agriculture/citrus/california-red-scale/` → halaman kosong/stub (118 karakter)
  - `CABI PlantwisePlus` & `PlantVillage` → belum dibuka/diverifikasi akses serta lisensinya, sehingga **tidak diklaim** sudah terintegrasi.

---

## 2. Cara Kerja Retrieval Sederhana (RAG Lokal)

Implementasi: [`backend/src/knowledge-base/knowledge-base.service.ts`](../backend/src/knowledge-base/knowledge-base.service.ts).

1. **Normalisasi & tokenisasi:** mengubah query menjadi huruf kecil, menghapus tanda baca, membuang kata umum Indonesia/Inggris (*stop words*).
2. **Filter ketat:** menyaring berdasarkan `cropType` (bila diberikan) dan `topic` (opsional).
   - Bila `cropType` selain `CITRUS` / `OTHER` / `UNKNOWN` (misalnya `MANGO` atau `CRYSTAL_GUAVA`), retrieval mengembalikan `found: false` dengan pesan keterbatasan cakupan.
3. **Skoring leksikal berbobot:**
   - `issueName` & `scientificName`: bobot `5`
   - `title` & `keywords`: bobot `4`
   - `symptoms`: bobot `3.5`
   - `environmentalFactors`: bobot `2.5`
   - `managementRecommendations` & `topic`: bobot `2`
   - `summary`: bobot `1.5`
   - Bonus `+5` bila frasa kata kunci multi-kata cocok persis (mis. `"embun jelaga"`, `"kutu loncat"`, `"daun menggulung"`), dan `+6` bila nama masalah cocok persis.
4. **Ambang relevansi minimum (`1.5`):** query yang tidak relevan tidak dipaksa mengembalikan hasil; sistem mengembalikan `found: false`, `results: []`, dan `limitationMessage` agar AI tidak mengarang referensi, kutipan, atau dosis.
5. **Tidak memakai fine-tuning / vector DB eksternal / koneksi Firebase baru:** seluruh pencarian berjalan lokal, deterministik, dan dapat diuji tanpa kredensial tambahan.

---

## 3. Kontrak Layanan untuk Putra (Orchestrator) & Yosef (Backend Tools / Draft)

### A. `retrieve_agricultural_knowledge`
Inject `KnowledgeBaseService` (dari `KnowledgeBaseModule`):

```ts
constructor(private readonly knowledgeBase: KnowledgeBaseService) {}

const result = this.knowledgeBase.retrieve_agricultural_knowledge({
  query?: string,          // pertanyaan bebas
  cropType?: CropType,     // 'CITRUS' | 'MANGO' | 'CRYSTAL_GUAVA' | 'OTHER'
  symptoms?: string[],     // daftar gejala yang terlihat
  issue?: string,          // dugaan hama/penyakit
  environment?: string,    // konteks cuaca/lingkungan (mis. lembap, musim hujan)
  topic?: 'disease' | 'pest' | 'vector' | 'secondary_condition' | 'quarantine',
  limit?: number,          // default 3, max 10
});
```

Respons (`RetrieveKnowledgeResult`):
- `found: boolean`
- `queryUsed: string`
- `cropTypeFilter: string | null`
- `totalMatched: number`
- `returnedCount: number`
- `knowledgeBaseVersion: string`
- `results: RetrievedKnowledgeHit[]` (berisi `id`, `title`, `source`, `url`, `documentId`, `accessedAt`, `lastUpdated`, `licenseAndAccess`, `summary`, `symptoms`, `environmentalFactors`, `managementRecommendations`, `limitations`, `score`, `matchedTerms`)
- `limitationMessage: string | null` (terisi saat `found === false`)

**Endpoint REST (terproteksi `SupabaseAuthGuard`):**
- `GET /api/v1/knowledge-base/sources` — daftar sumber terverifikasi & status akses/lisensi
- `GET /api/v1/knowledge-base/search?q=...&cropType=CITRUS&symptoms=...&issue=...&environment=...&topic=...&limit=3`
- `POST /api/v1/knowledge-base/retrieve` — body JSON sesuai parameter di atas
- `GET /api/v1/knowledge-base/:id` — detail satu dokumen referensi

### B. `analyze_plant_image`
Inject `ImageAnalysisService` (dari `AiModule`):

```ts
constructor(private readonly imageAnalysis: ImageAnalysisService) {}

const result = await this.imageAnalysis.analyze_plant_image(ownerId, {
  blockId,
  file,   // UploadedImageFile (JPEG/PNG/WEBP, max 5 MB)
  notes?, // catatan opsional pengelola
});
```

**Endpoint REST (tidak membuat endpoint duplikat):**
- `POST /api/v1/ai/detect` (`multipart/form-data`: `blockId`, `image`, `notes?`)
- `GET /api/v1/detections` (`?blockId=...`)

**Kompatibilitas respons `POST /api/v1/ai/detect`:**
- **Field lama tetap ada:** `detection`, `possibleCauses`, `limitations`, `signedImageUrl` (`detection.confidenceScore` tetap `null` — tidak mengarang persentase!).
- **Field baru yang ditambahkan:**
  - `analysis`:
    - `imageQuality`: `'CLEAR' | 'UNCLEAR' | 'NOT_A_PLANT'`
    - `needsRetake`: `boolean`
    - `retakeGuidance`: `string | null` (terisi bila foto buram/gelap/bukan tanaman)
    - `detectedCropType`: `string | null`
    - `needsCropInfo`: `boolean`
    - `cropInfoPrompt`: `string | null` (terisi bila jenis tanaman tidak diketahui)
    - `visualCondition`: `string`
    - `suspectedIssue`: `string` (selalu berfrasa kemungkinan/indikasi awal, bukan diagnosis pasti)
    - `visualSymptoms`: `string[]`
    - `possibleCauses`: `string[]`
    - `confidenceLevel`: `'LOW' | 'MEDIUM' | 'UNKNOWN'` (kualitatif, bukan angka)
    - `confidenceRationale`: `string`
    - `followUpAdvice`: `string`
    - `limitations`: `string`
  - `references`: `RetrievedKnowledgeHit[]` (kosong bila `needsRetake === true` atau tidak ada referensi cocok)
  - `recommendedActions`: `{ action, sourceId, sourceTitle, sourceName, sourceUrl }[]` (hanya tindakan non-dosis yang berasal dari `references` terverifikasi; kosong bila tidak ada referensi cocok)
  - `ragMeta`: `{ found, queryUsed, totalMatched, knowledgeBaseVersion, limitationMessage }`

**Alur penyimpanan (tetap memakai kontrak Bella):**
1. Validasi MIME (`image/jpeg`, `image/png`, `image/webp`) dan ukuran (maks 5 MB).
2. Verifikasi kepemilikan blok lewat `FarmRepository.requireBlockWithOrchard`.
3. Cek konfigurasi `GEMINI_API_KEY` sebelum mengunggah ke Supabase Storage.
4. Unggah foto privat ke bucket Supabase Storage (`plant-detections`), hapus kembali bila panggilan Gemini gagal.
5. Analisis foto memakai `@google/genai` (model dari `GEMINI_MODEL`).
6. Bila foto jelas (`needsRetake === false`), jalankan `retrieve_agricultural_knowledge` dan gabungkan sitasi + rekomendasi non-dosis.
7. Simpan metadata deteksi lewat `ActivityRepository.createDetection` (Firestore) dan catat `AuditLog` (`PLANT_IMAGE_DETECTION`).

---

## 4. Batasan yang Masih Ada

1. Cakupan KB lokal saat ini **baru `CITRUS`** (10 entri). `MANGO` dan `CRYSTAL_GUAVA` belum diisi sampai sumber resminya dibuka dan diverifikasi.
2. Konteks UC IPM berasal dari California (AS), sehingga regulasi karantina, jadwal musim hujan, dan nama spesies lokal di Indonesia perlu disesuaikan oleh pengelola/ahli lapangan.
3. Tidak ada resep dosis bahan kimia di KB maupun output analisis foto — dosis resmi tetap harus berasal dari `dose_rules` berstatus `VERIFIED` milik pengelola.
4. Retrieval bersifat leksikal (bukan *semantic embedding*), sehingga sinonim di luar daftar `keywords` bisa menghasilkan `found: false` (aman terhadap halusinasi, namun recall bisa ditingkatkan nanti).
5. Integrasi ke dalam `FunctionCallingService` / `AgentOrchestratorService` (Putra) belum diubah agar tetap menghormati pembagian tugas — Putra cukup mendaftarkan tool yang memanggil `imageAnalysis.analyze_plant_image(...)` dan `knowledgeBase.retrieve_agricultural_knowledge(...)`.

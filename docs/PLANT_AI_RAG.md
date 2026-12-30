# Analisis Foto Tanaman & Agricultural Knowledge Base (RAG)

Dokumentasi modul analisis foto dan Agricultural Knowledge Base pada proyek **TaniPilot**.
`CITRUS` tetap memiliki korpus RAG khusus yang lebih luas. `MANGO`, `BANANA`, dan `GUAVA`
memiliki panduan budidaya umum terpisah; `CRYSTAL_GUAVA` dipertahankan sebagai kode data lama
yang dinormalisasi menjadi `GUAVA`.

Model Vision yang dipakai tetap Gemini multimodal generik, bukan classifier komoditas yang telah
divalidasi dengan dataset khusus. Status Vision dipisahkan dari status ketersediaan Knowledge Base.

---

## 1. Sumber Pengetahuan yang Benar-Benar Diakses & Diverifikasi

Dataset lokal: [`backend/src/knowledge-base/data/citrus-knowledge.json`](../backend/src/knowledge-base/data/citrus-knowledge.json) (versi `1.2.0`, **44 entri `CITRUS`**).
Semua entri hanya diringkas dari halaman publik yang **berhasil dibuka langsung (HTTP 200)** pada **2026-12-27** (32 entri awal) dan **2026-12-29** (+12 entri tambahan). Tidak ada sumber, URL, kutipan, maupun dosis yang dikarang.

Ringkasan kategori:
- **Penyakit (`disease`) — 16 entri:** HLB/CVPD, Phytophthora Gummosis, Phytophthora Root Rot, Brown Rot, Armillaria Root Rot, Dry Root Rot, Septoria Spot, Exocortis, Psorosis, Anthracnose (UC IPM) + CTV, Melanose, Citrus Scab, Green Mould (`PENIDI`), Blue Mould (`PENIIT`), Greasy Spot (`MYCOCI`) (EPPO Overview).
- **Vektor (`vector`) — 1 entri:** Asian Citrus Psyllid / *Diaphorina citri* (UC IPM).
- **Hama (`pest`) — 22 entri:** Citrus Leafminer, Aphids, Citrus Thrips, Whiteflies, Mealybugs, Citrus Red Mite, Broad Mite, Black Scale, Brown Soft Scale, Cottony Cushion Scale, Citricola Scale, Citrus Peelminer, Brown Garden Snail, Nematodes, Purple Scale, Citrus Flat Mite, Citrus Bud Mite, Twospotted Spider Mite, Katydids (UC IPM) + Oriental Fruit Fly (`DACUDO`), California Red Scale (`AONDAU`), Mediterranean Fruit Fly (`CERTCA`) (EPPO Overview).
- **Kondisi sekunder (`secondary_condition`) — 1 entri:** Sooty Mold / Embun Jelaga (UC IPM Pest Note 74108).
- **Karantina (`quarantine`) — 2 entri:** Asiatic Citrus Canker / *Xanthomonas citri* pv. *citri* (`XANTCI`) dan Citrus Black Spot / *Phyllosticta citricarpa* (`GUIGCI`) (EPPO Overview).
- **Defisiensi hara (`nutrient_deficiency`) — 1 entri:** Mineral Deficiencies and Toxicities (UC IPM Home & Landscape).
- **Gangguan fisiologis (`physiological_disorder`) — 1 entri:** Sunburn / Terbakar Matahari (UC IPM Home & Landscape).

### Daftar Lengkap Entri (44)

| # | ID Dokumen | Topik | Sumber | Pembaruan Sumber |
|---|---|---|---|---|
| 1 | `citrus-hlb-ucipm` | `disease` | UC IPM — `huanglongbing/` | 2023-07 |
| 2 | `citrus-acp-ucipm` | `vector` | UC IPM — `asian-citrus-psyllid/` | 2024-11 |
| 3 | `citrus-leafminer-ucipm` | `pest` | UC IPM — `citrus-leafminer/` | 2025-02 |
| 4 | `citrus-aphids-ucipm` | `pest` | UC IPM — `aphids/` | 2020-07 |
| 5 | `citrus-sooty-mold-ucipm` | `secondary_condition` | UC IPM Pest Note 74108 | 2020-09 |
| 6 | `citrus-thrips-ucipm` | `pest` | UC IPM — `citrus-thrips/` | 2025-01 |
| 7 | `citrus-phytophthora-gummosis-ucipm` | `disease` | UC IPM — `phytophthora-gummosis/` | 2019-01 |
| 8 | `citrus-phytophthora-root-rot-ucipm` | `disease` | UC IPM — `phytophthora-root-rot/` | 2019-01 |
| 9 | `citrus-brown-rot-ucipm` | `disease` | UC IPM — `brown-rot/` | 2019-01 |
| 10 | `citrus-canker-eppo` | `quarantine` | EPPO Overview — `XANTCI` | — |
| 11 | `citrus-armillaria-root-rot-ucipm` | `disease` | UC IPM — `armillaria-root-rot/` | 2019-01 |
| 12 | `citrus-dry-root-rot-ucipm` | `disease` | UC IPM — `dry-root-rot/` | 2019-01 |
| 13 | `citrus-septoria-spot-ucipm` | `disease` | UC IPM — `septoria-spot/` | 2019-01 |
| 14 | `citrus-exocortis-ucipm` | `disease` | UC IPM — `exocortis/` | 2019-01 |
| 15 | `citrus-psorosis-ucipm` | `disease` | UC IPM — `psorosis/` | 2019-01 |
| 16 | `citrus-whiteflies-ucipm` | `pest` | UC IPM — `whiteflies/` | 2025-02 |
| 17 | `citrus-mealybugs-ucipm` | `pest` | UC IPM — `mealybugs/` | 2017-02 |
| 18 | `citrus-red-mite-ucipm` | `pest` | UC IPM — `citrus-red-mite/` | 2025-01 |
| 19 | `citrus-broad-mite-ucipm` | `pest` | UC IPM — `broad-mite/` | 2025-01 |
| 20 | `citrus-black-scale-ucipm` | `pest` | UC IPM — `black-scale/` | 2017-02 |
| 21 | `citrus-brown-soft-scale-ucipm` | `pest` | UC IPM — `brown-soft-scale/` | 2017-02 |
| 22 | `citrus-cottony-cushion-scale-ucipm` | `pest` | UC IPM — `cottony-cushion-scale/` | 2017-02 |
| 23 | `citrus-citricola-scale-ucipm` | `pest` | UC IPM — `citricola-scale/` | 2025-01 |
| 24 | `citrus-peelminer-ucipm` | `pest` | UC IPM — `citrus-peelminer/` | 2017-02 |
| 25 | `citrus-brown-garden-snail-ucipm` | `pest` | UC IPM — `brown-garden-snail/` | 2017-02 |
| 26 | `citrus-nematodes-ucipm` | `pest` | UC IPM — `nematodes/` | 2018-08 |
| 27 | `citrus-mineral-deficiencies-ucipm` | `nutrient_deficiency` | UC IPM — `mineral-deficiencies-and-toxicities/` | — |
| 28 | `citrus-sunburn-ucipm` | `physiological_disorder` | UC IPM — `sunburn-fruits-and-nuts/` | — |
| 29 | `citrus-tristeza-eppo` | `disease` | EPPO Overview — `CTV000` | — |
| 30 | `citrus-melanose-eppo` | `disease` | EPPO Overview — `DIAPCI` | — |
| 31 | `citrus-scab-eppo` | `disease` | EPPO Overview — `ELSIFA` | — |
| 32 | `citrus-oriental-fruit-fly-eppo` | `pest` | EPPO Overview — `DACUDO` | — |
| 33 | `citrus-anthracnose-ucipm` | `disease` | UC IPM — `anthracnose/` | 2019-01 |
| 34 | `citrus-purple-scale-ucipm` | `pest` | UC IPM — `purple-scale/` | 2017-02 |
| 35 | `citrus-flat-mite-ucipm` | `pest` | UC IPM — `citrus-flat-mite/` | 2025-01 |
| 36 | `citrus-bud-mite-ucipm` | `pest` | UC IPM — `citrus-bud-mite/` | 2025-01 |
| 37 | `citrus-twospotted-spider-mite-ucipm` | `pest` | UC IPM — `twospotted-spider-mite/` | 2025-01 |
| 38 | `citrus-katydids-ucipm` | `pest` | UC IPM — `katydids/` | 2025-01 |
| 39 | `citrus-green-mold-eppo` | `disease` | EPPO Overview — `PENIDI` | — |
| 40 | `citrus-blue-mold-eppo` | `disease` | EPPO Overview — `PENIIT` | — |
| 41 | `citrus-black-spot-eppo` | `quarantine` | EPPO Overview — `GUIGCI` | — |
| 42 | `citrus-greasy-spot-eppo` | `disease` | EPPO Overview — `MYCOCI` | — |
| 43 | `citrus-california-red-scale-eppo` | `pest` | EPPO Overview — `AONDAU` | — |
| 44 | `citrus-medfly-eppo` | `pest` | EPPO Overview — `CERTCA` | — |

### Catatan Akses & Lisensi (Jujur)
- **UC IPM (`ipm.ucanr.edu`):** seluruh **33** halaman UC IPM di atas terbuka bebas tanpa login (`HTTP 200`). Halaman `https://ipm.ucanr.edu/about/copyright/` mengembalikan *"Page not published"* saat diuji, sehingga setiap entri ditulis ulang sebagai ringkasan (bukan salinan penuh) dengan atribusi dan tautan sumber asli.
- **EPPO Global Database (`gd.eppo.int`):** seluruh **11** halaman Overview (`XANTCI`, `CTV000`, `DIAPCI`, `ELSIFA`, `DACUDO`, `PENIDI`, `PENIIT`, `GUIGCI`, `MYCOCI`, `AONDAU`, `CERTCA`) terbuka bebas tanpa login (`HTTP 200`), tetapi `/about` mengembalikan `404`. Karena halaman overview publik hanya memuat taksonomi, kode EPPO, sinonim ilmiah, dan nama umum, kesebelas entri EPPO **tidak** mencantumkan gejala rinci atau panduan dosis lapangan.
- **Sumber yang diuji tetapi tidak dimasukkan:**
  - `https://edis.ifas.ufl.edu/publication/PP274` → `HTTP 410 Gone`
  - `https://hgic.clemson.edu/factsheet/citrus-diseases-disorders/` → `HTTP 404`
  - `https://ipm.ucanr.edu/PMG/C107/m107fpblugrmold.html`, `m107fpdothrot.html`, `m107fpdiseases.html` → `HTTP 404`
  - Halaman UC IPM `Page not published` (`california-red-scale`, `citrus-red-scale`, `alternaria-brown-spot`, `botrytis`, `blue-and-green-mold`, `dothiorella-rot`, `dothiorella-blight`, `sour-rot`, `citrus-black-spot`, `greasy-spot`, `citrus-blast`, `bacterial-blast`, `black-rot`, `penicillium-rot`, `phytophthora-brown-rot`, `citrus-rust-mite`, `citrus-tristeza-virus`, `citrus-stubborn-disease`, `ants`, `citrus-nematode`, `earwigs`, `cutworms`, `yellow-scale`, `glover-scale`) → tidak dimasukkan.
  - `https://distan.bulelengkab.go.id/` → gagal DNS (`getaddrinfo failed`)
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
   - Bonus `+5` bila frasa kata kunci multi-kata cocok persis (mis. `"embun jelaga"`, `"kutu loncat"`, `"daun menggulung"`), `+6` bila nama masalah cocok persis, serta bonus tambahan bila nama penyakit/hama/ilmiah yang spesifik muncul langsung di `input.issue` (`+22` frasa multi-kata, `+18` nama masalah, `+22` token spesifik yang bukan kata umum seperti `bercak`/`cokelat`/`kulit` lewat filter `GENERIC_ISSUE_TOKENS`).
4. **Ambang relevansi minimum (`1.5`):** query yang tidak relevan tidak dipaksa mengembalikan hasil; sistem mengembalikan `found: false`, `results: []`, dan `limitationMessage` agar AI tidak mengarang referensi, kutipan, atau dosis.
5. **Tidak memakai fine-tuning / vector DB eksternal / koneksi Firebase baru:** pencarian korpus pertanian berjalan lokal dan deterministik.
6. Korpus ini memuat panduan satu komoditas per dokumen; retrieval dengan filter komoditas tidak boleh mengembalikan dokumen spesifik tanaman lain.
7. Dataset `citrus-knowledge.json` tetap hanya mendukung `CITRUS`; panduan generik mangga, pisang, dan jambu disimpan pada korpus facade yang berbeda.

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
  topic?: 'disease' | 'pest' | 'vector' | 'secondary_condition' | 'quarantine' | 'nutrient_deficiency' | 'physiological_disorder',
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
  file,   // UploadedImageFile (JPEG/PNG/WEBP, max 4 MB — selaras batas body Vercel 4.5 MB)
  notes?, // catatan opsional pengelola
});
```

**Endpoint REST (tidak membuat endpoint duplikat):**
- `POST /api/v1/ai/detect` (`multipart/form-data`: `blockId`, `image`, `notes?`)
- `GET /api/v1/detections` (`?blockId=...`)

**Kompatibilitas respons `POST /api/v1/ai/detect`:**
- **Field lama tetap ada:** `detection`, `possibleCauses`, `limitations`, `signedImageUrl` (`detection.confidenceScore` tetap `null` — tidak mengarang persentase!).
- **Field baru yang ditambahkan:**
  - `analysis`: `imageQuality`, `needsRetake`, `retakeGuidance`, `detectedCropType`, `needsCropInfo`, `cropInfoPrompt`, `visualCondition`, `suspectedIssue`, `visualSymptoms`, `possibleCauses`, `confidenceLevel`, `confidenceRationale`, `followUpAdvice`, `limitations`
  - `references`: `RetrievedKnowledgeHit[]` (kosong bila `needsRetake === true` atau tidak ada referensi cocok)
  - `recommendedActions`: `{ action, sourceId, sourceTitle, sourceName, sourceUrl }[]` (hanya tindakan non-dosis yang berasal dari `references` terverifikasi; kosong bila tidak ada referensi cocok)
  - `ragMeta`: `{ found, queryUsed, totalMatched, knowledgeBaseVersion, limitationMessage }`

---

## 4. Batasan yang Masih Ada

1. Dataset RAG rinci `citrus-knowledge.json` tetap mencakup `CITRUS` (44 entri). Korpus facade menambahkan panduan budidaya umum terpisah untuk `MANGO`, `BANANA`, dan `GUAVA` dari TNAU: [Mangga](https://agritech.tnau.ac.in/horticulture/horti_fruits_mango.html), [Pisang](https://agritech.tnau.ac.in/horticulture/horti_fruits_banana.html), dan [Jambu biji](https://agritech.tnau.ac.in/horticulture/horti_fruits_guava.html) (diakses 2026-12-30). Sumber tersebut berasal dari Tamil Nadu; isinya bukan rekomendasi dosis atau kalender yang otomatis berlaku di Indonesia.
2. Konteks UC IPM berasal dari California (AS), sehingga regulasi karantina, jadwal musim hujan, dan nama spesies lokal di Indonesia perlu disesuaikan oleh pengelola/ahli lapangan.
3. Tidak ada resep dosis bahan kimia di KB maupun output analisis foto — dosis resmi tetap harus berasal dari `dose_rules` berstatus `VERIFIED` milik pengelola.
4. Retrieval bersifat leksikal (bukan *semantic embedding*), sehingga sinonim di luar daftar `keywords` bisa menghasilkan `found: false` (aman terhadap halusinasi, namun recall bisa ditingkatkan nanti).
5. Model Vision belum memiliki dataset/validasi kelas khusus untuk empat komoditas. Gemini dapat memberi pengamatan multimodal awal, tetapi hasilnya bukan diagnosis dan komoditas yang tidak jelas harus diklarifikasi.
6. Informasi `growthStage`, varietas, kondisi tanah, dan status blok bersifat opsional agar dokumen Firestore lama tetap dapat dibaca; AI harus menyatakan data yang belum tersedia, bukan menebaknya.

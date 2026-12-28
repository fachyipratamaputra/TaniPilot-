# Analisis Kompetitor — Proposal TaniPilot

Bagian ini disusun sebagai bahan **proposal TaniPilot** (bagian Arya) berdasarkan informasi publik dari halaman resmi dan ulasan produk yang berhasil diakses. Tidak ada angka pengguna, klaim akurasi internal, atau tarif berbayar yang dikarang.

> **Catatan:** Karena fitur **TaniPilot** adalah **AI Agent untuk pengelolaan perkebunan** dengan alur *Tool Calling*, *Human-in-the-Loop*, integrasi cuaca (Open-Meteo), basis data operasional (Cloud Firestore), penyimpanan privat (Supabase Storage), dan RAG referensi terverifikasi (UC IPM & EPPO), perbandingan difokuskan pada **alur kerja end-to-end**, bukan sekadar kemampuan mengenali gambar daun.

---

## 1. Profil Singkat Kompetitor Relevan

1. **Plantix (PEAT GmbH)** — aplikasi "dokter tanaman seluler" populer di kalangan petani kecil (gratis untuk pengguna; tersedia API/solusi bisnis berbayar untuk perusahaan). Menawarkan deteksi hama/penyakit/defisiensi lewat foto, prakiraan cuaca pertanian, kalkulator pupuk, peringatan dini penyakit sekitar, dan forum komunitas/pakar.
2. **Dokter Tania (Neurafarm)** — aplikasi agritech buatan Indonesia yang berfokus pada kesehatan tanaman. Menyediakan identifikasi penyakit dan hama berbasis foto/AI, fitur *Tanya Ahli* (*Ask Expert*), kalkulator pupuk, katalog penyakit, serta layanan analisis tanah.
3. **Agrio (Saillog)** — platform pertanian presisi global yang menyediakan deteksi hama/penyakit lewat foto, agen AI percakapan (*Harvie*), peringatan dini berbasis cuaca hiper-lokal dan citra satelit (NDVI), serta fitur kolaborasi tim dan agronomis (model *freemium* dengan paket berbayar/API).
4. **PictureThis (Glority)** — aplikasi konsumen populer untuk identifikasi spesies tanaman, diagnosis tanaman hias/kebun, pengingat penyiraman/perawatan, dan akses tanya botanis (*freemium* berlangganan). Fokus utamanya adalah tanaman hias dan penghobi, bukan operasional kebun komersial.
5. **Habibi Garden** — solusi *smart farming* berbasis **IoT** dan AI di Indonesia yang mengandalkan sensor lapangan (*weather station*, kelembapan/pH tanah) dan otomasi pompa irigasi/pemupukan (*Habibi Dosis Pump*).
6. **Elevarm (Mitra Elevarm / VarmOS)** — platform ekosistem pertanian hulu di Indonesia yang menyediakan asisten AI percakapan (*RANI*), *insight* kesehatan lahan, serta pendampingan budidaya dan rantai pasok.

---

## 2. Tabel Perbandingan Fitur

Keterangan: **✓** = tersedia menurut informasi publik; **◐** = tersedia sebagian / fokus berbeda / terbatas paket; **—** = bukan fokus utama produk.

| Aspek / Kemampuan | Plantix | Dokter Tania (Neurafarm) | Agrio | PictureThis | Habibi Garden | Elevarm (RANI/VarmOS) | **TaniPilot (Prototipe)** |
|---|---|---|---|---|---|---|---|
| Fokus utama | Petani kecil (multi-komoditas) | Petani Indonesia (kesehatan tanaman) | Pertanian presisi & komersial | Tanaman hias & penghobi | Otomasi IoT lahan hortikultura | Ekosistem hulu & pendampingan | **Operasional kebun & AI Agent (*Citrus* awal)** |
| Deteksi foto tanaman | ✓ | ✓ | ✓ | ✓ | — *(fokus sensor IoT)* | ◐ | **✓ *(Gemini Vision, anti-diagnosis pasti)*** |
| Penolakan foto buram / bukan tanaman & minta info jenis tanaman | ◐ *(akurasi turun jika foto buram)* | — *(tidak terdokumentasi publik)* | — | — | — | — | **✓ *(evaluasi kualitas + `needsRetake` & `needsCropInfo`)*** |
| Agen AI dengan *Tool Calling* ke DB kebun & API cuaca | — | — | ◐ *(agen Harvie)* | — | ◐ *(berbasis sensor IoT)* | ◐ *(asisten RANI)* | **✓ *(Firestore + Open-Meteo + RAG)*** |
| Referensi agronomi bersitasi terbuka & jujur jika tidak ditemukan | ◐ *(basis data internal)* | ◐ *(katalog internal)* | ◐ *(panduan IPM internal)* | — | — | — | **✓ *(32 entri UC IPM & EPPO, tanpa karang dosis)*** |
| Alur *Human-in-the-Loop* (draft → koreksi → approval → realisasi → potong stok atomik) | — | — | ◐ *(kolaborasi agronomis)* | — | — *(fokus otomasi)* | — | **✓ *(draft AI + konfirmasi manusia + transaksi Firestore)*** |
| Kebutuhan perangkat keras khusus | Tidak | Tidak | Tidak | Tidak | **Ya (sensor IoT)** | Tidak | **Tidak** |
| Keterbukaan biaya prototipe / akses | Gratis (API bisnis berbayar) | Aplikasi mobile lokal | Freemium + berbayar | Freemium + langganan | Investasi perangkat IoT | Ekosistem mitra | **Prototipe berbasis web/mobile tanpa sensor khusus** |

---

## 3. Posisi & Keunggulan Diferensiasi TaniPilot

Berdasarkan perbandingan di atas, **TaniPilot tidak bersaing di jumlah spesies tanaman atau citra satelit** (area yang sudah dikuasai Plantix, Agrio, dan PictureThis), melainkan mengisi **celah alur kerja operasional kebun berbasis AI Agent yang aman dan transparan**:

1. **Bukan Sekadar "Foto → Tebak Penyakit" (*Beyond Text Generation*)**
   Hasil analisis foto dari Gemini Vision dihubungkan langsung dengan **basis data kebun (Cloud Firestore)**, **prakiraan cuaca nyata (Open-Meteo)**, **stok inventaris**, serta **aturan dosis terverifikasi** milik pengelola.
2. **Transparansi Sumber & Pencegahan Halusinasi (RAG Terverifikasi)**
   Setiap rekomendasi penanganan pada fitur deteksi merujuk pada dokumen publik yang benar-benar diverifikasi (32 entri `CITRUS` dari UC IPM & EPPO Global Database). Jika foto buram, bukan tanaman, tampak sehat, atau referensinya belum tersedia, sistem **menyatakan keterbatasannya secara jujur** dan tidak mengarang diagnosis, persentase keyakinan, maupun dosis kimia.
3. **Kontrol Penuh di Tangan Manusia (*Human-in-the-Loop*)**
   Berbeda dari sistem otomasi penuh yang berisiko merugikan tanaman/stok, TaniPilot AI hanya menyusun **draft rencana kerja**. Pengelola tetap bisa **mengoreksi kondisi lapangan**, menyetujui/menolak draft, dan stok baru berkurang satu kali saat **realisasi dikonfirmasi** melalui transaksi Firestore.
4. **Tanpa Beban Perangkat Keras IoT**
   Dibandingkan solusi IoT seperti Habibi Garden yang memerlukan pembelian dan perawatan sensor lapangan, TaniPilot dapat mulai digunakan hanya dari ponsel/browser dengan memanfaatkan koordinat kebun untuk data cuaca Open-Meteo.

---

## 4. Keterbatasan TaniPilot Dibanding Kompetitor (Jujur)

- **Cakupan referensi terkurasi saat ini masih fokus `CITRUS` (32 entri)**, jauh lebih sempit dibanding basis data global Plantix atau PictureThis yang mencakup ratusan hingga ratusan ribu spesies.
- **Belum memiliki pemantauan satelit NDVI** seperti Agrio atau **otomasi pompa/sensor tanah *real-time*** seperti Habibi Garden.
- **Masih tahap prototipe lomba**, sehingga evaluasi lapangan berskala luas bersama kelompok tani Indonesia belum dilakukan.

---

## 5. Sumber Informasi Kompetitor

- Plantix: https://plantix.net/en/
- Dokter Tania (Neurafarm): https://www.neurafarm.com/
- Agrio: https://agrio.app/
- Habibi Garden: https://habibigarden.com/
- Elevarm: https://elevarm.com/
- PictureThis (Google Play / App Store listing resmi)

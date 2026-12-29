# TaniPilot — Fine-tuning LLM penyakit jeruk

Qwen2.5-0.5B-Instruct dengan LoRA pada proyeksi keluaran LLM dan loss terbatas pada enam token jawaban untuk menyaring kandidat dari empat entri agronomi. Kandidat berasal dari model, lalu nama, referensi, dan langkah pemeriksaan diambil dari korpus. Gemini menyajikan hasil dan meminta konfirmasi pengguna. Saat informasi dari cuplikan cuaca saja tidak cukup, tool meminta gejala. Riwayat malam hangat dan lembap yang benar-benar tersedia dapat memberi kandidat kontekstual, yang tetap perlu diperiksa.

## Isi paket

- `corpus.json` — ringkasan sumber serta petunjuk pemeriksaan.
- `sumber-arya.json` — asal dan versi data yang dipakai dari Arya.
- `workflow.py` — skenario simulasi, supervised LoRA, evaluasi, inferensi.
- `adapter/` — bobot LoRA, konfigurasi, dan `evaluation.json`.
- `service.py` — endpoint FastAPI; satu proses memuat satu model.
- `tanipilot-tool.mjs` — deklarasi Gemini dan handler Node.
- `smoke.mjs` — uji Node → API → model terlatih tanpa kunci Gemini.
- `gemini-example.mjs` — contoh dua giliran Gemini dengan kunci tim sendiri.

## Windows PowerShell

Setelah ekstrak ZIP, buka PowerShell di folder yang berisi `service.py`. Python 3.11 atau 3.12 dan Node.js 22 dapat dipakai. Saat pertama dijalankan, model dasar diunduh dari Hugging Face.

```powershell
py -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements.txt
.\.venv\Scripts\python -m uvicorn service:app --host 127.0.0.1 --port 8000
```

Buka terminal PowerShell kedua di folder yang sama.

```powershell
$env:TANIPILOT_MODEL_URL = "http://127.0.0.1:8000"
node smoke.mjs
```

## Sambungkan ke backend TaniPilot

1. Letakkan `tanipilot-tool.mjs` di backend. Setel `TANIPILOT_MODEL_URL` di konfigurasi backend ke origin layanan Python yang dapat dijangkau server itu. Untuk server terpisah, pakai jaringan privat atau HTTPS dengan `TANIPILOT_MODEL_TOKEN` yang sama di kedua sisi. Loopback Colab hanya bisa dijangkau dari runtime Colab.
2. Saat membangun konteks sesi, ambil jenis/stadium tanaman dari input pengguna atau Firestore. Ambil `suhu_c` dan `kelembapan_pct` dari hasil Open-Meteo. Ambil musim dari konteks kebun atau gunakan `tidak diketahui`. Setel `malam_hangat_lembap_berulang` ke `true` hanya jika riwayat mendukungnya; default `false`.
3. Daftarkan `diseaseDeclaration` bersama deklarasi tool lain. Pada dispatcher existing, handle panggilan bernama `prediksi_penyakit` dengan `await makeDiseaseFunctionResponse(call, orchardContext)`. Kirim part struktur itu kembali ke Gemini dengan isi respons model sebelumnya, seperti contoh `gemini-example.mjs`.
4. Jika respons memiliki kandidat, minta pengguna memilih atau mengonfirmasi gejala. Setelah konfirmasi, gunakan field `penanganan_setelah_konfirmasi` untuk memandu penjelasan Gemini dan simpan riwayat sesuai alur aplikasi. Tampilkan URL sumber yang dikembalikan. Apabila tool gagal, tampilkan kegagalan pemanggilan dan pertahankan status rekomendasi belum tersedia.

Untuk mencoba Gemini langsung, jalankan `npm install --no-save @google/genai` di folder uji. Atur `GEMINI_API_KEY`, `GEMINI_MODEL` dan `TANIPILOT_MODEL_URL` secara privat lalu jalankan `node gemini-example.mjs`. Gunakan model Gemini yang sudah disetel tim. Rahasia tetap di server.

## Interpretasi evaluasi

Skenario training dan uji adalah simulasi berlabel yang memakai parafrasa rujukan UF/IFAS tentang greasy spot, melanose, dan postbloom fruit drop, serta rujukan antraknosa dari UC IPM dalam bahan Arya. Variasi suhu, kelembapan, dan musim bukan hasil ukur kebun. Exact-match memakai kode atau kombinasi kandidat yang sama pada 14 skenario uji pada versi lengkap. Lihat jumlah sampel, epoch, dan hasil per baris dalam `evaluation.json`; notebook dapat melatih set sintetis lengkap atau set ringkas lewat opsi `--compact`. Evaluasi ini hanya mengukur kecocokan terhadap skenario simulasi. Untuk pemakaian lapangan, perlu observasi dan validasi kebun setempat. Output tidak memuat dosis atau jadwal pestisida.

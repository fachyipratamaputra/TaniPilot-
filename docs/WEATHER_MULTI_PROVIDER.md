# Multi-Provider Weather API (BMKG + Open-Meteo) — Agrowana

Dokumentasi arsitektur, konfigurasi, pemilihan provider, fallback, normalisasi data, integrasi Gemini Function Calling, dan keterbatasan integrasi cuaca multi-provider pada Agrowana.

---

## 1. Arsitektur

Seluruh akses ke API cuaca eksternal dipusatkan di modul `backend/src/weather/`:

- **`weather.types.ts`**: kontrak `WeatherProvider`, token DI `WEATHER_PROVIDERS`, format data terstandar (`WeatherProviderOutput`, `WeatherForecastResult`), helper `toFiniteNumber()` (membedakan `0` dari `null`), `normalizeAdm4Code()`, dan `parseWeatherProviderMode()`.
- **`providers/open-meteo.provider.ts`**: `OpenMeteoWeatherProvider` (`id: 'open-meteo'`, `canonicalName: 'OPEN_METEO'`), berbasis koordinat `latitude`/`longitude`.
- **`providers/bmkg.provider.ts`**: `BmkgWeatherProvider` (`id: 'bmkg'`, `canonicalName: 'BMKG'`), menggunakan API terbuka resmi BMKG (`https://api.bmkg.go.id/publik/prakiraan-cuaca?adm4=<ADM4>`) berbasis kode wilayah desa/kelurahan ADM4 Kemendagri (`XX.XX.XX.XXXX`).
- **`weather.service.ts`**: memilih provider, menjalankan fallback terbatas (1 percobaan per provider), membandingkan provider secara terpisah (`compareProviders: true`), menormalisasi output, mencatat `providerAttempts`, dan menjaga atribusi sumber.
- **`weather.controller.ts`**:
  - `GET /api/v1/weather/providers` — daftar provider terdaftar & mode default (terproteksi `SupabaseAuthGuard`).
  - `GET /api/v1/weather/forecast` — mendukung parameter opsional `provider` (`open-meteo | bmkg | auto`), `adm4Code`, `fallback`, `compare`, `latitude`, `longitude`, `orchardId`, `blockId`, `locationLabel`, `locationSource`.
- **`weather.module.ts`**: mendaftarkan provider via token `WEATHER_PROVIDERS` sehingga provider baru dapat ditambahkan dengan mengimplementasikan `WeatherProvider` tanpa mengubah AI Agent Core.

Gemini **tidak** memanggil BMKG atau Open-Meteo secara langsung — tetap melalui tool `get_weather_data` (alias `get_weather_forecast`) di `ToolRegistryService`.

---

## 2. Konfigurasi Environment (`backend/.env`)

```env
# Mode default: open-meteo | bmkg | auto
WEATHER_PROVIDER=open-meteo
# Aktifkan fallback otomatis (true | false)
WEATHER_FALLBACK_ENABLED=true
# Timeout request provider cuaca dalam ms (2000–30000)
WEATHER_TIMEOUT_MS=10000
# Opsional override endpoint API terbuka BMKG
BMKG_API_BASE_URL=
```

Tidak ada API key tambahan yang diperlukan untuk API terbuka BMKG maupun Open-Meteo.

---

## 3. Pemetaan Lokasi Kebun & Kode ADM4

- Entity Firestore `Orchard` dan `Block`, DTO `CreateOrchardDto`/`UpdateOrchardDto`/`CreateBlockDto`/`UpdateBlockDto`, serta `OrchardsService`/`BlocksService` kini mendukung field opsional `adm4Code` (format `XX.XX.XX.XXXX` atau 10 digit angka Kemendagri).
- Saat `orchardId` atau `blockId` dikirim, backend mengambil ADM4 dari data kebun/blok yang dimiliki pengguna; koordinat eksplisit tidak menggantikan identitas kebun. ADM4 eksplisit hanya digunakan untuk permintaan tanpa identitas kebun dan harus lolos validasi.
- Sistem **tidak pernah menebak** kode ADM4 dari koordinat `latitude`/`longitude`. Jika BMKG diminta tetapi ADM4 kebun/profil tidak tersedia, BMKG berstatus `SKIPPED` dan respons menyatakan `MISSING_ADM4`; Open-Meteo tidak dipanggil sebagai fallback untuk provider yang dilewati sebelum request.

---

## 4. Mekanisme Pemilihan Provider & Fallback

| Mode | Urutan Utama | Fallback (jika `WEATHER_FALLBACK_ENABLED=true`) |
| --- | --- | --- |
| `bmkg` | `bmkg` | `open-meteo` hanya setelah request BMKG benar-benar dilakukan lalu gagal, dan koordinat kebun tersedia |
| `open-meteo` | `open-meteo` | `bmkg` (bila `adm4Code` tersedia) |
| `auto` | `bmkg` jika `adm4Code` tersedia, selain itu `open-meteo` | Provider lainnya jika tersedia |

Ketentuan keselamatan:
- Tidak ada retry tak terbatas (maksimal 1 percobaan per provider).
- Kegagalan provider dicatat pada `providerAttempts` (`SUCCESS | FAILED | SKIPPED`).
- Saat fallback terjadi, `fallbackUsed: true` dan sumber aktual tetap dicantumkan pada `provider`/`source` serta `limitations`.
- `SKIPPED` karena ADM4 tidak tersedia dibedakan dari `FAILED` akibat HTTP, timeout, atau respons provider yang tidak valid.
- Jika seluruh provider yang dicoba gagal, backend mengembalikan error `503 ServiceUnavailableException` sehingga AI Agent tidak mengarang rekomendasi berbasis data yang tidak ada.
- Saat `compareProviders: true`, hasil BMKG dan Open-Meteo disimpan terpisah di array `comparison[]` dengan identitas sumber masing-masing (tidak digabung).

---

## 5. Normalisasi Data

Field utama `WeatherForecastResult`:
- `provider`: `'BMKG' | 'OPEN_METEO' | null`
- `source`: `'bmkg' | 'open-meteo' | 'none'`
- `requestedProvider`, `fallbackUsed`, `dataQuality` (`AVAILABLE | PARTIAL | MISSING_LOCATION | MISSING_ADM4 | UNAVAILABLE`)
- `location`: `{ orchardId, blockId, name, adm4Code, coordinates }`
- `timezone`, `forecastTime` (waktu prakiraan), `analysisDate` (waktu pembaruan/analisis BMKG bila tersedia), `fetchedAt` (waktu pengambilan server)
- `current`: `temperatureC` (°C), `relativeHumidityPct` (%), `weatherCode`, `conditionLabel`, `precipitationMm` (mm atau `null`), `rainMm`, `windSpeedKmh` (km/jam), opsional `windDirection` & `cloudCoverPct`
- `daily`, `hourlyPreview`, `providerAttempts`, `missingConfig`, `limitations`, `comparison`

Angka yang tidak dikirim oleh provider (seperti `tp` curah hujan pada respons BMKG tertentu) selalu dinormalisasi menjadi `null`, **bukan `0`**.

---

## 6. Integrasi Gemini Function Calling & Agent Activity

- Tool `get_weather_data` (alias `get_weather_forecast`) menerima parameter opsional `provider`, `adm4Code`, dan `compareProviders` dengan validasi runtime di `ToolRegistryService`.
- `tool-evidence.sanitizer.ts` menampilkan provider aktual (`bmkg` / `open-meteo`), badge `[fallback]`, `rilis` (`analysisDate`), perbandingan (`bmkg vs open-meteo`), serta pesan jujur `MISSING_ADM4`.
- `AgentOrchestratorService` mewajibkan AI memisahkan data kebun Firestore, data cuaca multi-provider, observasi tanah aktual petani, dan analisis AI; menyebut provider & waktu data; serta menjelaskan perbedaan antarprovider bila keduanya tersedia.
- `AgentActivityPanel` / `aiUiHelpers.ts` menampilkan label aktivitas nyata: *Mengambil data cuaca BMKG*, *Mengambil data cuaca Open-Meteo*, *Menggunakan provider alternatif*, atau *Membandingkan data cuaca BMKG dan Open-Meteo*.

---

## 7. Pengujian & Status Live

```powershell
# Backend unit & integration test (mock + sanitizer + ToolRegistry)
cd backend
npm run typecheck
npm run build
npm run lint
npx jest src/weather/weather-multi-provider.spec.ts src/ai/tahap5-hardening.spec.ts src/app.controller.spec.ts

# Frontend test (AgentActivityPanel)
cd frontend
npm run typecheck
npm run build
npm run lint
npm test
```

**Status verifikasi live (30 Desember 2026):**
- **BMKG (`https://api.bmkg.go.id/publik/prakiraan-cuaca?adm4=31.71.01.1001`):** **PASS (LIVE)** — HTTP 200 (`316 ms`), `provider: 'BMKG'`, `26 °C`, `92%`, `Berawan`, angin `7.2 km/jam`, `analysisDate: '2026-12-29T12:00:00'`, `precipitationMm: null` (jujur, tidak dikarang `0`), 3 hari / 19 slot 3-jaman.
- **Open-Meteo (koordinat `-6.1764, 106.8267`):** **PASS (LIVE)** — HTTP 200 (`809 ms`), `provider: 'OPEN_METEO'`, `27.1 °C`, `88%`, `Mendung`, hujan `0 mm`, angin `8.3 km/jam`, 7 hari / 24 jam.

---

## 8. Keterbatasan yang Perlu Diketahui

1. **Pemetaan ADM4 kebun existing:** Data kebun lama maupun `seed-demo.ts` belum memiliki `adm4Code` secara default; pengguna perlu mengisi `adm4Code` resmi Kemendagri pada kebun/blok/profil agar BMKG dapat dipanggil langsung. Tanpa ADM4, BMKG dilewati dan sistem melaporkan `MISSING_ADM4`; Open-Meteo tetap dapat dipilih langsung atau digunakan dalam mode otomatis.
2. **Curah hujan BMKG (`tp`):** Tidak selalu tersedia pada seluruh slot prakiraan BMKG; bila tidak dikirim, Agrowana menyimpannya sebagai `null` dan menandai `dataQuality: 'PARTIAL'`.
3. **Batas akses BMKG:** API terbuka BMKG menerapkan batas akses (~60 permintaan/menit/IP) dan pembaruan berkala (~2x sehari). Tidak ada cache jangka panjang yang menyamarkan data lama sebagai data baru.
4. **Cakupan horizon:** BMKG mengembalikan prakiraan ~3 hari interval 3 jam, sedangkan Open-Meteo mengembalikan 7 hari per jam.
5. **Pengujian browser terautentikasi:** End-to-end UI dengan token akun QA Supabase tetap menunggu akun QA khusus.

---

## 9. Pengujian GPS Otomatis Lokal di HP (HTTPS / Secure Context)

Browser HP (Chrome Android / Safari iOS) menonaktifkan `navigator.geolocation` saat aplikasi dibuka melalui alamat HTTP LAN seperti `http://192.168.1.8:5173` karena bukan *secure context* (`window.isSecureContext === false`).

Untuk menguji GPS otomatis pada perangkat HP secara lokal:

1. **Menggunakan sertifikat lokal (`mkcert`)** — *tanpa mengubah kode*:
   ```powershell
   # Install mkcert (sekali) dan buat CA lokal
   mkcert -install
   # Buat sertifikat untuk localhost & IP LAN Anda (ganti 192.168.1.8 sesuai IP PC)
   mkcert -key-file frontend/.cert/key.pem -cert-file frontend/.cert/cert.pem localhost 127.0.0.1 192.168.1.8

   # Jalankan Vite dev server dengan HTTPS
   cd frontend
   $env:VITE_DEV_SSL_KEY = ".cert/key.pem"
   $env:VITE_DEV_SSL_CERT = ".cert/cert.pem"
   npm run dev
   ```
   Akses dari HP melalui `https://192.168.1.8:5173` (proxy `/api` tetap meneruskan request ke backend HTTP lokal tanpa *mixed content*).
   *(Jangan commit folder `.cert/` ke Git.)*

2. **Alternatif tunnel HTTPS** (mis. `cloudflared tunnel --url http://localhost:5173` atau ngrok HTTPS) untuk pengujian cepat dari HP dengan sertifikat publik tepercaya.

3. **Deployment production**: Vercel/hosting HTTPS sudah memenuhi `window.isSecureContext === true` sehingga GPS otomatis berjalan langsung setelah pengguna login dan memberi izin lokasi.

# Panduan Setup & Capacitor (Android / iOS) — Agrowana

## 1. Kebutuhan Pengembangan Native

### Android (Fokus Awal Mobile)
- **Android Studio** (versi terbaru stabil)
- **Android SDK** & **SDK Platform-Tools** (`adb`)
- **JDK 17** atau versi yang direkomendasikan Android Gradle Plugin
- Variabel environment `ANDROID_HOME` / `ANDROID_SDK_ROOT`

### iOS (Persiapan Tahap Berikutnya)
- Perangkat **macOS**
- **Xcode** beserta Command Line Tools (`xcode-select --install`)
- **CocoaPods** atau Swift Package Manager sesuai kebutuhan Capacitor

## 2. Perintah Standar Ionic & Capacitor

Jalankan dari direktori `frontend/`:

```bash
# Menjalankan server pengembangan lokal
ionic serve

# Membangun bundle produksi Vite ke folder dist/
ionic build

# Menambahkan platform Android (sekali di awal)
npx cap add android

# Menyinkronkan hasil build web (dist/) dan plugin native ke proyek native
npx cap sync

# Membuka proyek Android di Android Studio
npx cap open android

# Persiapan iOS (hanya di macOS)
npx cap add ios
npx cap open ios
```

## 3. Catatan Keamanan
- Konfigurasi Capacitor berada di `frontend/capacitor.config.ts` dengan `appId: "id.tanipilot.app"` dan `webDir: "dist"`.
- Jangan pernah menaruh `GEMINI_API_KEY` atau `SUPABASE_SERVICE_ROLE_KEY` di `frontend/.env` karena akan terbundel ke aplikasi klien.
- Plugin Capacitor yang digunakan mencakup `@capacitor/camera`, `@capacitor/app`, `@capacitor/browser`, `@capacitor/keyboard`, `@capacitor/status-bar`, `@capacitor/haptics`, dan `@capacitor/filesystem`.

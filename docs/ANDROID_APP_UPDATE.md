# Pembaruan Aplikasi Android Agrowana

## Arsitektur

`frontend/package.json` adalah sumber versi aplikasi. Gradle membaca nilai
`version` dari file tersebut untuk menetapkan `versionName` dan menghitung
`versionCode`; pemeriksa pembaruan menggunakan versi terpasang dari
`@capacitor/app` (`App.getInfo()`). Dengan demikian versi web, Android, dan
pemeriksaan pembaruan tidak dikelola sebagai angka terpisah.

Pemeriksaan hanya dijalankan ketika `Capacitor.getPlatform()` bernilai
`android`. Saat aplikasi dibuka dan kembali aktif, aplikasi meminta release
terbaru dari:

`https://api.github.com/repos/fachyipratamaputra/TaniPilot-/releases/latest`

Pemeriksaan memakai timeout 8 detik dan cache lokal 24 jam. Cache yang valid
tetap dapat dipakai ketika API tidak dapat dijangkau. Gangguan jaringan tidak
mengunci login atau fitur aplikasi. Release hanya ditawarkan jika bukan draft,
bukan prerelease, versinya valid dan lebih tinggi daripada versi terpasang,
serta memiliki asset APK dengan nama dan URL resmi yang cocok.

Notifikasi tidak menutupi seluruh layar. **Nanti** menunda notifikasi versi itu
sampai sesi aplikasi berakhir. **Update Sekarang** membuka asset APK melalui
browser Android. Agrowana tidak mengunduh diam-diam atau memasang APK sendiri;
Android menampilkan konfirmasi dan menangani pemasangan.

## Mengubah versi

Ubah versi dari direktori `frontend/` agar `package.json` dan lockfile tetap
selaras:

```powershell
npm version 1.0.1 --no-git-tag-version
```

Gunakan versi stabil `MAJOR.MINOR.PATCH`, misalnya `1.0.1`, `1.1.0`, atau
`2.0.0`. Jangan mengubah `versionName` atau `versionCode` secara manual di
`android/app/build.gradle`; Gradle mengambilnya dari `package.json`.

`versionCode` dihitung sebagai `major * 1.000.000 + minor * 1.000 + patch`.
Nilai `minor` dan `patch` masing-masing harus 0–999 dan hasil harus berada
dalam rentang Android. Skema ini memastikan setiap versi patch, minor, atau
major yang lebih tinggi memiliki `versionCode` yang meningkat. Versi package
yang berlaku saat dokumentasi ini ditulis adalah `0.1.0` (code `1000`).

Setelah mengganti versi, sinkronkan proyek native:

```powershell
npm run cap:sync
```

## Menandatangani APK dan mempertahankan kunci

APK pembaruan harus memiliki `applicationId` `id.tanipilot.app`, versi lebih
tinggi, dan tanda tangan yang kompatibel dengan APK yang sudah dipasang.
Android menolak pembaruan yang ditandatangani dengan sertifikat berbeda.

1. Pastikan terlebih dahulu apakah APK Agrowana pernah didistribusikan.
2. Jika pernah, temukan keystore dan alias yang digunakan saat distribusi
   tersebut. Jangan membuat atau memilih keystore pengganti.
3. Simpan keystore dan kredensialnya secara aman, dengan cadangan terenkripsi
   yang aksesnya terbatas. Jangan menaruh file atau password ke Git, dokumentasi,
   log, atau bundle frontend.
4. Di Android Studio, pilih **Build > Generate Signed Bundle / APK > APK**,
   pilih konfigurasi `release`, lalu gunakan keystore dan alias yang sama.
   Simpan APK hasil tanda tangan di lokasi kerja sementara di luar Git.
5. Periksa nama dan versi APK yang dihasilkan sebelum mengunggahnya.

Release signing memakai konfigurasi lokal yang diabaikan Git di
`frontend/android/keystore.properties`. File lokal saat ini menunjuk ke
keystore Agrowana di bawah direktori home pengguna dan alias `agrowana-release`.
Password store dan key disediakan melalui `AGROWANA_STORE_PASSWORD` dan
`AGROWANA_KEY_PASSWORD`; jangan menyimpan password di source code, dokumentasi,
log, atau repository. Path dan alias dapat dioverride dengan
`AGROWANA_KEYSTORE_PATH` dan `AGROWANA_KEY_ALIAS`.

Sebelum rilis, jalankan `.\gradlew.bat :app:validateSigningRelease` dari
`frontend/android` dan pastikan sertifikat tetap sama dengan APK yang pernah
didistribusikan. Jangan mengganti keystore untuk memperbaiki kegagalan update.

## Membuat GitHub Release

Jangan membuat release dari langkah build/sync. Setelah APK release berhasil
ditandatangani dan diverifikasi:

1. Buat tag yang sama dengan versi, dengan awalan `v`, misalnya `v1.0.1`.
2. Buat release pada repository
   `fachyipratamaputra/TaniPilot-`, bukan draft dan bukan prerelease.
3. Gunakan judul, misalnya `Agrowana Android v1.0.1`.
4. Lampirkan APK bernama tepat `Agrowana-v1.0.1.apk` (huruf besar/kecil harus
   cocok). Jangan mengandalkan source ZIP/TAR.GZ GitHub sebagai APK.
5. Isi changelog dengan perubahan yang relevan bagi pengguna, perbaikan,
   kompatibilitas minimum bila berlaku, dan tindakan khusus bila diperlukan.
6. Terbitkan release. Jangan mengunggah ke repository atau domain unduhan lain.

API akan memberikan `tag_name`, `name`, `body`, `html_url`, dan informasi
assets. Pemeriksa memilih asset APK bernama `Agrowana-v<versi>.apk`, bertipe
APK atau binary (`application/vnd.android.package-archive` atau
`application/octet-stream`), berukuran lebih dari nol, dan memiliki URL asset
HTTPS pada halaman release resmi repository ini.

## Alur pengguna

1. Pengguna membuka aplikasi Android; pemeriksaan berjalan di latar belakang.
2. Jika release stabil yang dapat dipasang lebih baru tersedia, notifikasi
   menampilkan versi saat ini, versi baru, dan changelog.
3. **Nanti** menutup notifikasi tanpa menghentikan penggunaan aplikasi.
4. **Update Sekarang** membuka unduhan resmi. Pengguna mengunduh APK lalu
   menyetujui pemasangan pada dialog Android.
5. Setelah pemasangan selesai, pengguna membuka versi Agrowana yang baru.
   Pemeriksa tidak menyatakan pemasangan berhasil hanya karena browser terbuka.

Data akun yang disimpan di layanan backend tidak dimigrasikan oleh fitur ini.
Konfigurasi Android saat ini menyetel `allowBackup` ke `false`; jangan
mengasumsikan data lokal perangkat dipulihkan melalui backup Android.

## Menguji pembaruan

### Pemeriksaan otomatis

Jalankan dari `frontend/`:

```powershell
npm run typecheck
npm run lint
npm test
npm run build
```

Dengan Android SDK terpasang dan tersedia, jalankan `npm run cap:sync`, lalu
dari `frontend/android/` jalankan:

```powershell
.\gradlew.bat :app:assembleDebug
```

Debug APK tidak digunakan sebagai release APK pengguna.

### Uji end-to-end di perangkat

1. Siapkan dua APK bertanda tangan sama: versi awal dan versi lebih tinggi.
2. Pasang versi awal pada perangkat atau emulator yang mendukungnya.
3. Terbitkan release stabil dengan tag, changelog, dan asset APK bernama tepat.
4. Pastikan versi release lebih tinggi dari versi yang terpasang; hapus data
   aplikasi atau tunggu cache pemeriksaan paling lama 24 jam jika perlu memaksa
   pemeriksaan baru.
5. Buka kembali aplikasi dengan koneksi internet. Pastikan prompt hanya tampil
   di Android dan tidak menghalangi penggunaan login.
6. Uji **Nanti**, tutup/buka aplikasi pada sesi yang sama, lalu pastikan prompt
   versi tersebut tidak muncul lagi.
7. Uji **Update Sekarang**, unduh dan setujui pemasangan Android, lalu verifikasi
   versi terpasang dan data akun pada aplikasi hasil update.
8. Ulangi dengan versi yang sama/lebih rendah, release draft/prerelease, dan
   release tanpa asset APK. Semua kondisi tersebut tidak boleh menawarkan
   pembaruan.

Uji end-to-end ini perlu perangkat Android dan keystore yang cocok; unit test
atau build debug tidak membuktikan bahwa instalasi update berhasil di perangkat.

## Troubleshooting

| Gejala | Pemeriksaan |
| --- | --- |
| Prompt tidak muncul | Pastikan perangkat menjalankan build Android, tag stabil lebih tinggi, release sudah terbit, dan APK memiliki nama `Agrowana-v<versi>.apk`. |
| Asset tidak terdeteksi | Periksa kecocokan huruf besar/kecil pada nama file, ukuran bukan nol, tipe asset APK/binary, dan URL unduhan dari release repository resmi. |
| Versi salah atau Gradle gagal | Pastikan `frontend/package.json` memakai tiga angka stabil `MAJOR.MINOR.PATCH`; `minor` dan `patch` harus 0–999. Jalankan `npm run cap:sync` setelah perubahan. |
| Android menolak APK | Pastikan `applicationId` tetap `id.tanipilot.app`, `versionCode` lebih tinggi, APK utuh, dan APK ditandatangani dengan sertifikat/keystore yang sama. Jangan mengganti keystore untuk memperbaikinya. |
| Android meminta izin instalasi | Android dapat meminta persetujuan pengguna untuk memasang APK dari browser. Tinjau sumber dan file sebelum menyetujui; aplikasi tidak mengubah pengaturan keamanan tersebut. |
| API GitHub tidak dapat diakses | Periksa koneksi, status GitHub, dan batas rate API anonim. Aplikasi tetap dapat dipakai; hasil valid yang tersimpan digunakan selama tersedia dan pemeriksaan jaringan dicoba lagi setelah cache kedaluwarsa. |
| Release baru belum tampak | Pemeriksaan menggunakan cache 24 jam. Tunggu interval tersebut atau bersihkan data aplikasi hanya pada perangkat uji. |

## Batasan

- Hanya Android yang memeriksa pembaruan; web dan platform lain tidak
  menjalankan pemeriksaan ini.
- Sumber yang diperiksa adalah release terbaru GitHub, tanpa token atau secret.
- Hanya release stabil dengan asset APK resmi yang lolos validasi ditawarkan.
- Pemasangan memerlukan tindakan pengguna dan pemeriksaan keamanan Android.
- Pemeriksa tidak membuat release, menandatangani APK, mengelola keystore,
  memaksa upgrade, atau memverifikasi keberhasilan instalasi.
- Kecocokan sertifikat signing dan perilaku instalasi harus diuji pada perangkat
  dengan APK release sungguhan.

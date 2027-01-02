# Panduan Ikon dan Branding AGROWANA

## Sistem ikon

Semua ikon UI dirender melalui komponen terpusat `AppIcon` di
`frontend/src/components/common/AppIcon.tsx`. Komponen tersebut menggunakan
Ionicons, yang sudah menjadi bagian dari dependensi Ionic project. Dengan
demikian, UI memakai satu keluarga ikon vektor yang konsisten dan tidak
memerlukan 62 file gambar ikon terpisah.

Nama ikon yang boleh digunakan UI didaftarkan di
`frontend/src/components/common/appIconRegistry.ts`. Komponen dan halaman
memanggil ikon dengan nama terdaftar, contohnya:

```tsx
<AppIcon name="grid-outline" size={24} alt="Dashboard" />
```

`AppIcon` mendukung ukuran, `className`, warna, dan teks aksesibilitas.
Ikon dekoratif disembunyikan dari pembaca layar; ikon dengan `alt` memiliki
label aksesibel. Nama yang belum terdaftar dirender sebagai placeholder kosong,
bukan ikon acak.

Untuk memakai ikon yang sudah terdaftar, gunakan nama yang sama—tidak perlu
mengubah halaman. Jika perlu menambah nama baru, tambahkan ekspor Ionicons dan
pemetaan satu kali di `appIconRegistry.ts`, lalu gunakan nama tersebut di
`AppIcon`. Jangan menambahkan SVG inline, emoji, atau ikon dari keluarga lain.

## Inventaris nama ikon

Semua 62 nama yang terdaftar saat ini:

```text
add-outline
alert-circle-outline
analytics-outline
arrow-back-outline
arrow-forward-outline
book-outline
calendar
calendar-outline
camera-outline
chatbubble-ellipses-outline
chatbubbles-outline
checkmark-circle-outline
checkmark-done-circle-outline
chevron-down-outline
clipboard-outline
close-outline
cloud-outline
cloud-upload-outline
construct-outline
create-outline
cube-outline
document-text-outline
expand-outline
eye-off-outline
eye-outline
flask-outline
git-compare-outline
grid-outline
help-circle-outline
home
home-outline
image-outline
information-circle-outline
leaf
leaf-outline
location-outline
lock-closed-outline
log-in-outline
log-out-outline
mail-outline
menu-outline
open-outline
person
person-add-outline
person-circle-outline
person-outline
rainy-outline
refresh-outline
remove-outline
save-outline
search-outline
send-outline
settings-outline
shield-checkmark-outline
sparkles
sparkles-outline
speedometer-outline
swap-vertical-outline
time-outline
trash-outline
warning-outline
water-outline
```

## Logo aplikasi, Android, dan PWA

Komponen `AgrowanaLogo` memusatkan logo UI dan mengimpor satu sumber utama:
`frontend/src/assets/branding/agrowana-logo.png`. File tersebut adalah logo
resmi/final Agrowana yang telah disetujui pemilik proyek. UI mengimpor file
ini langsung; script regenerasi launcher Android juga membaca file yang sama,
sehingga hanya satu file sumber logo yang perlu dipelihara.

Lokasi pemakaian `AgrowanaLogo` yang sudah diaudit: splash, login, registrasi,
lupa kata sandi, onboarding, header/sidebar, profil, pengaturan, dan fallback
loading route. Ikon/ilustrasi Asisten AI bukan komponen logo.

Logo UI dan resource launcher adalah implementasi terpisah. Satu script
PowerShell menghasilkan semua turunan dari PNG sumber. Dari root repository,
jalanin:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\frontend\scripts\generate-agrowana-branding-assets.ps1
```

Script memakai `System.Drawing` bawaan Windows, tidak memasang dependency,
tidak mengubah artwork sumber, dan mempertahankan rasio aspek dengan
`contain`. Ia membuat ikon PWA, ikon density Android, adaptive foreground,
dan splash Android. Background launcher tetap warna AGROWANA `#245B35`;
splash memakai latar pucat yang sudah digunakan. Adaptive foreground memakai
58% kanvas, launcher round legacy 68%, dan PWA maskable 54% untuk menyediakan
ruang mask. Logo penuh tidak dipotong, termasuk tulisan bila ada. Pada ukuran
launcher kecil, tulisan dari logo kombinasi simbol+wordmark dapat tampak
kecil; script tidak menghilangkan atau memotongnya diam-diam.

AndroidManifest memakai `@mipmap/ic_launcher` dan
`@mipmap/ic_launcher_round`; Android 8+ menggunakan adaptive icon:

- `frontend/android/app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml`
- `frontend/android/app/src/main/res/mipmap-anydpi-v26/ic_launcher_round.xml`
- Foreground raster: `ic_launcher_foreground.png` pada folder
  `mipmap-mdpi`, `mipmap-hdpi`, `mipmap-xhdpi`, `mipmap-xxhdpi`, dan
  `mipmap-xxxhdpi`.
- Launcher raster untuk versi Android lama: `ic_launcher.png` dan
  `ic_launcher_round.png` pada lima folder density tersebut.
- Background adaptive saat ini berupa warna pada
  `frontend/android/app/src/main/res/values/ic_launcher_background.xml`.

Ikon web/PWA saat ini berada di `frontend/public/assets/`:
`agrowana-icon-192.png`, `agrowana-icon-512.png`,
`agrowana-icon-maskable-512.png`, dan `agrowana-icon-192-apple.png`.
`frontend/index.html` dan `frontend/public/manifest.webmanifest` mengacu pada
ikon-ikon tersebut. Layar splash Android memakai resource
`splash.png` di folder `drawable*` sesuai orientasi dan density.

Format sumber yang disarankan adalah PNG persegi transparan 1024×1024, dengan
logo lengkap berada di dalam kanvas dan margin yang cukup. Setelah mengganti
sumber, jalankan kembali perintah di atas; tidak perlu mengedit file mipmap
satu per satu atau menyediakan file launcher terpisah.
`applicationId` tetap `id.tanipilot.app`.

## Cakupan dan pemeriksaan

`AppIcon` digunakan untuk ikon navigasi dan kontrol UI di dashboard, halaman
kebun/blok, inventaris dan stok, jadwal/operasi, persetujuan, laporan, fitur
AI, cuaca, profil, pengaturan, autentikasi, onboarding, notifikasi, serta
empty/error state. Tes komponen memeriksa jumlah nama terdaftar, atribut
aksesibilitas, styling, dan placeholder untuk nama yang belum dikenal.

Untuk menginventarisasi pemakaian di source:

```powershell
rg "<AppIcon" frontend/src
```

Nama yang dipakai UI harus ada pada `APP_ICON_REGISTRY`. Penambahan ikon
library langsung di halaman tidak diperlukan dan akan membuat keluarga ikon
tidak konsisten. Registry gambar lama `iconAssetRegistry.ts` tidak ada lagi
dan tidak ada referensi `import.meta.glob`; folder
`frontend/src/assets/icons/` saat ini hanya berisi `.gitkeep`, jadi tidak ada
ketergantungan pada 62 gambar JPG/JPEG.

Saat ini frontend menandai skema warna sebagai `light`; audit ini tidak
menemukan theme switching atau stylesheet dark mode yang aktif. Warna ikon
mewarisi warna teks Ionic/Tailwind atau menggunakan warna semantik pada
komponen, tetapi dark mode belum dapat dinyatakan teruji.

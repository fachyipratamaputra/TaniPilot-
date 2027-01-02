# AGROWANA Branding dan Ikon

Panduan utama untuk sumber logo, ikon UI, dan resource launcher/splash ada di
[AGROWANA_CUSTOM_ICONS.md](./AGROWANA_CUSTOM_ICONS.md). Dokumen tersebut
mencatat sistem `AppIcon` berbasis Ionicons, seluruh nama ikon yang terdaftar,
serta lokasi turunan aset AGROWANA untuk Android dan PWA.

Logo resmi/final Agrowana yang disetujui pemilik proyek memiliki satu sumber
di `frontend/src/assets/branding/agrowana-logo.png`. UI mengimpor langsung
file itu lewat `AgrowanaLogo`; script launcher membaca sumber yang sama.
Jalankan
`powershell -NoProfile -ExecutionPolicy Bypass -File .\frontend\scripts\generate-agrowana-branding-assets.ps1`
dari root repository untuk memperbarui turunan launcher Android, PWA, dan
splash. Identitas paket Android tetap `id.tanipilot.app`.

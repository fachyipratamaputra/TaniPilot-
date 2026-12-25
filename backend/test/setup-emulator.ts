/** Menjamin test integrasi tidak pernah menyentuh Firebase live atau layanan cloud lain. */
if (!process.env.FIRESTORE_EMULATOR_HOST) {
  throw new Error('Jalankan lewat `npm run test:emulator` (FIRESTORE_EMULATOR_HOST belum di-set).');
}
process.env.FIREBASE_PROJECT_ID = 'demo-tanipilot';
process.env.JWT_SECRET = 'test-only-secret';
// Diisi kosong lebih dulu agar dotenv tidak memuat nilai asli dari backend/.env.
for (const key of [
  'GOOGLE_APPLICATION_CREDENTIALS',
  'DATABASE_URL',
  'DIRECT_URL',
  'SUPABASE_URL',
  'SUPABASE_PUBLISHABLE_KEY',
  'SUPABASE_SECRET_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
  'SUPABASE_ANON_KEY',
  'GEMINI_API_KEY',
]) {
  process.env[key] = '';
}

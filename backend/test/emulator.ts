export async function clearFirestore(): Promise<void> {
  const host = process.env.FIRESTORE_EMULATOR_HOST;
  if (!host) throw new Error('FIRESTORE_EMULATOR_HOST belum di-set.');
  const response = await fetch(
    `http://${host}/emulator/v1/projects/demo-tanipilot/databases/(default)/documents`,
    { method: 'DELETE' },
  );
  if (!response.ok) throw new Error(`Gagal membersihkan emulator: HTTP ${response.status}`);
}

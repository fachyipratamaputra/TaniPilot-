// Node.js 22. Context comes from Firestore and the Open-Meteo step, not from the model.
export const diseaseDeclaration = {
  name: 'prediksi_penyakit',
  description: 'Pakai model agronomi jeruk untuk menyaring kandidat, lalu konfirmasi ke pengguna.',
  parameters: {
    type: 'OBJECT',
    properties: {
      gejala: { type: 'STRING', description: 'Gejala yang benar-benar disebut pengguna. Kosong jika belum tersedia.' },
    },
  },
};

export async function predictDisease({ gejala = '' } = {}, orchard, env = process.env) {
  if (typeof gejala !== 'string' || gejala.length > 240) {
    throw new Error('Format gejala tidak valid.');
  }
  if (!env.TANIPILOT_MODEL_URL) throw new Error('Alamat layanan model belum diatur.');
  const endpoint = new URL('/v1/prediksi-penyakit', env.TANIPILOT_MODEL_URL);
  const headers = { 'content-type': 'application/json' };
  if (env.TANIPILOT_MODEL_TOKEN) headers.authorization = `Bearer ${env.TANIPILOT_MODEL_TOKEN}`;
  const response = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      tanaman: orchard.tanaman,
      suhu_c: orchard.suhu_c,
      kelembapan_pct: orchard.kelembapan_pct,
      musim: orchard.musim ?? 'tidak diketahui',
      fase: orchard.fase ?? 'tidak diketahui',
      malam_hangat_lembap_berulang: orchard.malam_hangat_lembap_berulang === true,
      gejala,
    }),
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw new Error(`Layanan model merespons HTTP ${response.status}.`);
  return response.json();
}

export async function makeDiseaseFunctionResponse(call, orchard) {
  if (call.name !== diseaseDeclaration.name) throw new Error('Nama tool tidak didukung.');
  const result = await predictDisease(call.args, orchard);
  const functionResponse = { name: call.name, response: { result } };
  if (call.id) functionResponse.id = call.id;
  return { functionResponse };
}

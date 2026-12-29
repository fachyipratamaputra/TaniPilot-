import assert from 'node:assert/strict';
import { makeDiseaseFunctionResponse } from './tanipilot-tool.mjs';

const orchard = { tanaman: 'jeruk', suhu_c: 27, kelembapan_pct: 92, musim: 'hujan', fase: 'vegetatif' };
const call = { name: 'prediksi_penyakit', id: 'smoke-1', args: {
  gejala: 'bagian bawah daun dewasa punya bintil hitam menonjol dan bagian atas menguning',
} };
const { functionResponse } = await makeDiseaseFunctionResponse(call, orchard);
assert.equal(functionResponse.name, call.name);
assert.equal(functionResponse.id, call.id);
assert.ok(Array.isArray(functionResponse.response.result.kandidat));
const uncertain = await makeDiseaseFunctionResponse({ ...call, args: {} }, orchard);
assert.equal(uncertain.functionResponse.response.result.status, 'informasi_belum_cukup');
assert.equal(uncertain.functionResponse.response.result.kandidat.length, 0);
console.log(JSON.stringify(functionResponse.response.result, null, 2));

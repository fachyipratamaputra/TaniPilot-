// Optional live Gemini example. Install @google/genai, then set GEMINI_API_KEY,
// GEMINI_MODEL, and TANIPILOT_MODEL_URL in the backend environment.
import { GoogleGenAI } from '@google/genai';
import { diseaseDeclaration, makeDiseaseFunctionResponse } from './tanipilot-tool.mjs';

if (!process.env.GEMINI_API_KEY || !process.env.GEMINI_MODEL) {
  throw new Error('Atur GEMINI_API_KEY dan GEMINI_MODEL sebelum menjalankan contoh Gemini.');
}
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
const orchard = { tanaman: 'jeruk', suhu_c: 27, kelembapan_pct: 92, musim: 'hujan', fase: 'vegetatif' };
const tools = [{ functionDeclarations: [diseaseDeclaration] }];
const contents = [{ role: 'user', parts: [{ text: (
  'Periksa kandidat penyakit jeruk. Daun dewasa berbercak gelap timbul di sisi bawah.'
) }] }];
const first = await ai.models.generateContent({
  model: process.env.GEMINI_MODEL,
  contents,
  config: { tools, toolConfig: { functionCallingConfig: { mode: 'ANY',
    allowedFunctionNames: ['prediksi_penyakit'] } } },
});
const candidate = first.candidates?.[0]?.content;
const calls = first.functionCalls ?? [];
if (!candidate || !calls.length) throw new Error('Gemini tidak mengembalikan pemanggilan tool.');
const parts = await Promise.all(calls.map((call) => makeDiseaseFunctionResponse(call, orchard)));
const second = await ai.models.generateContent({
  model: process.env.GEMINI_MODEL,
  contents: [...contents, candidate, { role: 'user', parts }],
  config: { tools, toolConfig: { functionCallingConfig: { mode: 'NONE' } },
    systemInstruction: 'Sebut kandidat dari tool beserta sumber, nyatakan perlu konfirmasi, dan ajukan pertanyaan dari tool. Jangan memberi diagnosis pasti atau dosis pestisida.' },
});
console.log(second.text);

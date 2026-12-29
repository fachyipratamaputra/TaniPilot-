import type { AiToolExecution, WorkScheduleStatus } from '../../types';

/**
 * Mengubah pesan error teknis menjadi bahasa Indonesia yang ramah pengelola kebun.
 * Menghindari kebocoran nama environment, kredensial, database, atau istilah server internal.
 */
export function toFriendlyAiError(raw: unknown, fallback = 'Maaf, permintaan belum dapat diproses saat ini. Silakan coba lagi beberapa saat lagi.'): string {
  const text = raw instanceof Error ? raw.message : typeof raw === 'string' ? raw : '';
  const lower = text.toLowerCase();

  if (!text.trim()) {
    return fallback;
  }

  if (lower.includes('429') || lower.includes('terlalu banyak permintaan') || lower.includes('kuota') || lower.includes('rate limit')) {
    return 'Permintaan sedang cukup padat. Mohon tunggu sebentar sebelum mencoba kembali.';
  }

  if (
    lower.includes('503') ||
    lower.includes('high demand') ||
    lower.includes('overloaded') ||
    lower.includes('sedang sibuk') ||
    lower.includes('gangguan sementara') ||
    lower.includes('service unavailable')
  ) {
    return 'Layanan asisten AI sedang sibuk karena tingginya permintaan. Pesan Anda tetap tersimpan—silakan tekan Coba Lagi beberapa saat lagi.';
  }

  if (lower.includes('timeout') || lower.includes('batas waktu') || lower.includes('aborted')) {
    return 'Asisten membutuhkan waktu lebih lama dari biasanya. Silakan coba kirim ulang pertanyaan Anda.';
  }

  if (
    lower.includes('gemini_api_key') ||
    lower.includes('backend/.env') ||
    lower.includes('supabase') ||
    lower.includes('service_role') ||
    lower.includes('secret_key') ||
    lower.includes('postgresql') ||
    lower.includes('prisma') ||
    lower.includes('firebase') ||
    lower.includes('neon') ||
    lower.includes('belum dikonfigurasi') ||
    lower.includes('tidak valid atau tidak memiliki izin') ||
    lower.includes('model gemini') ||
    lower.includes('fail closed')
  ) {
    return 'Layanan asisten sementara belum siap digunakan. Anda tetap dapat membuka riwayat percakapan atau mencoba kembali beberapa saat lagi.';
  }

  if (lower.includes('failed to fetch') || lower.includes('networkerror') || lower.includes('network')) {
    return 'Koneksi sedang terganggu. Periksa jaringan internet Anda lalu coba kembali.';
  }

  if (lower.includes('format gambar') || lower.includes('ukuran file')) {
    return text;
  }

  if (lower.includes('tidak memiliki akses') || lower.includes('tidak ditemukan')) {
    return text;
  }

  return text;
}

/**
 * Label status draft rencana kerja yang bersih untuk pengelola kebun (tanpa istilah teknis/tahap).
 */
export function getFriendlyDraftStatusLabel(status: WorkScheduleStatus): string {
  switch (status) {
    case 'DRAFT':
      return 'Draft • Menunggu Persetujuan';
    case 'PENDING_APPROVAL':
      return 'Menunggu Persetujuan';
    case 'APPROVED':
      return 'Disetujui';
    case 'REJECTED':
      return 'Ditolak';
    case 'COMPLETED':
      return 'Selesai';
    case 'CANCELLED':
      return 'Dibatalkan';
  }
}

export const AI_STARTER_PROMPTS = [
  {
    label: 'Cek kondisi kebun',
    prompt: 'Bagaimana ringkasan kondisi kebun dan blok tanaman saya saat ini?',
  },
  {
    label: 'Prakiraan cuaca',
    prompt: 'Bagaimana prakiraan cuaca kebun saya beberapa hari ke depan untuk rencana perawatan?',
  },
  {
    label: 'Cek stok bahan',
    prompt: 'Periksa stok pupuk dan pestisida saya saat ini. Apakah ada bahan yang menipis?',
  },
  {
    label: 'Susun draft inspeksi',
    prompt: 'Bantu buatkan draft rencana inspeksi kebun untuk minggu depan berdasarkan data yang ada.',
  },
];

export const AI_PROCESSING_PHASES = [
  'Memahami pertanyaan Anda...',
  'Memeriksa data kebun yang relevan...',
  'Menyusun analisis dan saran perawatan...',
];

export const ALLOWED_PLANT_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
] as const;

export const MAX_PLANT_IMAGE_SIZE_BYTES = 4 * 1024 * 1024; // 4 MB (sesuai validasi backend & batas request Vercel)

export function validatePlantImageFile(file: {
  type: string;
  size: number;
  name?: string;
}): { ok: boolean; error?: string } {
  const rawType = file.type.trim().toLowerCase();
  const ext = file.name?.split('.').pop()?.trim().toLowerCase() ?? '';
  const hasAllowedMime = (ALLOWED_PLANT_IMAGE_MIME_TYPES as readonly string[]).includes(rawType);
  const hasAllowedExt = ['jpg', 'jpeg', 'png', 'webp'].includes(ext);

  if (!hasAllowedMime && !(rawType === '' && hasAllowedExt)) {
    return {
      ok: false,
      error: 'Format gambar tidak didukung. Gunakan file JPG, JPEG, PNG, atau WEBP.',
    };
  }

  if (file.size <= 0) {
    return {
      ok: false,
      error: 'File gambar kosong atau tidak terbaca. Silakan pilih foto lain.',
    };
  }

  if (file.size > MAX_PLANT_IMAGE_SIZE_BYTES) {
    return {
      ok: false,
      error: 'Ukuran gambar terlalu besar. Maksimal ukuran file adalah 4 MB.',
    };
  }

  return { ok: true };
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const [header, base64] = dataUrl.split(',');
  const mimeMatch = header.match(/data:(.*?);base64/);
  const mimeType = mimeMatch?.[1] || 'image/jpeg';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

export function formatRelativeTime(dateInput: string): string {
  const date = new Date(dateInput);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  const diffMs = Date.now() - date.getTime();
  const diffMin = Math.floor(diffMs / 60_000);
  if (diffMin < 1) return 'Baru saja';
  if (diffMin < 60) return `${diffMin} mnt lalu`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} jam lalu`;
  return date.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
}

export type FarmerActivityCategory =
  | 'orchard'
  | 'weather'
  | 'knowledge'
  | 'image_search'
  | 'plant_analysis'
  | 'inventory'
  | 'dose'
  | 'schedule'
  | 'approval'
  | 'report'
  | 'general';

export type FarmerActivityTone = 'success' | 'warning' | 'medium' | 'danger' | 'primary';

export interface FarmerActivityItem {
  id: string;
  title: string;
  category: FarmerActivityCategory;
  statusLabel: string;
  tone: FarmerActivityTone;
  sourceLabel?: string;
  summary?: string;
  errorMessage?: string;
}

const TOOL_ACTIVITY_META: Record<
  string,
  { title: string; category: FarmerActivityCategory; defaultSource?: string }
> = {
  get_orchard_data: {
    title: 'Memeriksa data kebun',
    category: 'orchard',
    defaultSource: 'Data Kebun Anda',
  },
  get_block_data: {
    title: 'Memeriksa data blok tanaman',
    category: 'orchard',
    defaultSource: 'Data Blok Anda',
  },
  create_orchard: {
    title: 'Menyimpan data kebun baru',
    category: 'orchard',
    defaultSource: 'Data Kebun Anda',
  },
  update_orchard_data: {
    title: 'Memperbarui data kebun',
    category: 'orchard',
    defaultSource: 'Data Kebun Anda',
  },
  create_block: {
    title: 'Menyimpan data blok tanaman baru',
    category: 'orchard',
    defaultSource: 'Data Blok Anda',
  },
  update_block_data: {
    title: 'Memperbarui data blok tanaman',
    category: 'orchard',
    defaultSource: 'Data Blok Anda',
  },
  get_weather_data: {
    title: 'Mengambil informasi cuaca',
    category: 'weather',
    defaultSource: 'BMKG / Open-Meteo',
  },
  retrieve_agricultural_knowledge: {
    title: 'Mencari referensi pertanian',
    category: 'knowledge',
    defaultSource: 'Referensi Pertanian',
  },
  search_plantation_images: {
    title: 'Mencari foto referensi tanaman',
    category: 'image_search',
    defaultSource: 'Referensi Visual Pertanian',
  },
  analyze_plant_image: {
    title: 'Menganalisis kondisi tanaman',
    category: 'plant_analysis',
    defaultSource: 'Foto Tanaman Anda',
  },
  get_recent_detections: {
    title: 'Memeriksa riwayat pemeriksaan tanaman',
    category: 'plant_analysis',
    defaultSource: 'Riwayat Foto Tanaman',
  },
  get_inventory_data: {
    title: 'Memeriksa stok bahan',
    category: 'inventory',
    defaultSource: 'Stok Bahan Anda',
  },
  create_inventory_item: {
    title: 'Menyimpan stok bahan baru',
    category: 'inventory',
    defaultSource: 'Stok Bahan Anda',
  },
  update_inventory_item: {
    title: 'Memperbarui data stok bahan',
    category: 'inventory',
    defaultSource: 'Stok Bahan Anda',
  },
  adjust_inventory_stock: {
    title: 'Menyesuaikan stok bahan',
    category: 'inventory',
    defaultSource: 'Stok Bahan Anda',
  },
  get_dose_rules: {
    title: 'Memeriksa aturan dosis terverifikasi',
    category: 'dose',
    defaultSource: 'Aturan Dosis Terverifikasi',
  },
  create_dose_rule: {
    title: 'Menyimpan aturan dosis baru',
    category: 'dose',
    defaultSource: 'Aturan Dosis',
  },
  get_work_schedule: {
    title: 'Memeriksa jadwal kerja',
    category: 'schedule',
    defaultSource: 'Jadwal Kerja Anda',
  },
  create_draft_work_plan: {
    title: 'Menyiapkan rencana kerja untuk ditinjau',
    category: 'schedule',
    defaultSource: 'Draft Rencana Kerja',
  },
  update_draft_work_plan: {
    title: 'Memperbarui draft rencana kerja',
    category: 'schedule',
    defaultSource: 'Draft Rencana Kerja',
  },
  submit_for_approval: {
    title: 'Mengajukan rencana kerja untuk persetujuan',
    category: 'approval',
    defaultSource: 'Persetujuan Rencana',
  },
  get_approval_status: {
    title: 'Memeriksa status persetujuan',
    category: 'approval',
    defaultSource: 'Persetujuan Rencana',
  },
  generate_work_report: {
    title: 'Menyusun ringkasan laporan kerja',
    category: 'report',
    defaultSource: 'Laporan Kerja',
  },
};

/**
 * Membersihkan teks bukti aktivitas sebelum ditampilkan pada UI pengguna biasa.
 * Menyensor kredensial, token, JWT, private key, stack trace, dan nama internal class/service/repository.
 */
export function redactFarmerFacingText(raw: string, maxLen = 240): string {
  const cleaned = raw
    .replace(
      /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z0-9 ]*PRIVATE KEY-----|$)/gi,
      '[disembunyikan]',
    )
    .replace(/AIza[0-9A-Za-z_-]{10,}/g, '[disembunyikan]')
    .replace(/\bya29\.[0-9A-Za-z._-]{10,}/g, '[disembunyikan]')
    .replace(/\b(?:ghp|gho|ghu|ghs|ghr)_[0-9A-Za-z]{20,}/g, '[disembunyikan]')
    .replace(/\bAKIA[0-9A-Z]{16}\b/g, '[disembunyikan]')
    .replace(/\bxox[baprs]-[0-9A-Za-z-]{10,}/g, '[disembunyikan]')
    .replace(/\b(?:sk|pk|rk|sbp|sb_secret)_[0-9A-Za-z_-]{10,}/gi, '[disembunyikan]')
    .replace(/\bsk-[0-9A-Za-z_-]{16,}/g, '[disembunyikan]')
    .replace(/\bBearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [disembunyikan]')
    .replace(/\bBasic\s+[A-Za-z0-9+/=]{8,}/gi, 'Basic [disembunyikan]')
    .replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{5,}/g, '[disembunyikan]')
    .replace(
      /("(?:private_?key(?:_?id)?|client_?secret|service_?account|api_?key|access_?token|refresh_?token|id_?token|token|secret|password|passwd|authorization|cookie|credential|thoughtSignature|thought_signature|traceId|trace_id)"\s*:\s*)"[^"]*"/gi,
      '$1"[disembunyikan]"',
    )
    .replace(
      /(\b(?:api[-_]?key|access[-_]?token|refresh[-_]?token|id[-_]?token|password|passwd|client[-_]?secret|service[-_]?account|private[-_]?key(?:[-_]?id)?|authorization|cookie|credential|secret|token|thoughtSignature|thought_signature|traceId|trace_id)\s*[=:]\s*)([^\s,;'"}\]]+)/gi,
      '$1[disembunyikan]',
    )
    .replace(/\bat\s+[A-Za-z0-9_.$<>]+\s*\([^)]+\)/g, '')
    .replace(/\b[A-Za-z0-9_]*(?:Service|Repository|Controller|Adapter|Guard|Interceptor|Filter|Module)\b/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  return cleaned.length > maxLen ? `${cleaned.slice(0, maxLen)}…` : cleaned;
}

function sanitizeSourceLabel(rawSource?: string, fallback?: string): string | undefined {
  const candidate = (rawSource ?? '').trim();
  if (candidate) {
    // Hindari menampilkan nama internal tool (snake_case) atau nama teknis class/server.
    const looksInternal =
      /^[a-z0-9]+_[a-z0-9_]+$/.test(candidate) ||
      /(?:Service|Repository|Controller|Adapter|Guard|Supabase|Prisma|PostgreSQL|Firestore|Gemini)/i.test(
        candidate,
      );
    if (!looksInternal) {
      const cleaned = redactFarmerFacingText(candidate, 80);
      if (cleaned) return cleaned;
    }
  }
  return fallback;
}

function toFriendlyActivityStatus(exec: AiToolExecution): {
  statusLabel: string;
  tone: FarmerActivityTone;
} {
  if (exec.status === 'CONFIRMATION_REQUIRED') {
    return { statusLabel: 'Menunggu konfirmasi Anda', tone: 'warning' };
  }
  if (exec.status === 'NOT_INTEGRATED') {
    return { statusLabel: 'Belum tersedia', tone: 'medium' };
  }
  if (exec.status === 'BLOCKED') {
    return { statusLabel: 'Memerlukan informasi tambahan', tone: 'warning' };
  }
  if (exec.status === 'SUCCESS' || (!exec.status && exec.ok)) {
    return { statusLabel: 'Selesai', tone: 'success' };
  }
  return { statusLabel: 'Belum dapat dilakukan', tone: 'danger' };
}

function toFarmerFriendlyActivityError(exec: AiToolExecution): string | undefined {
  if (exec.status === 'NOT_INTEGRATED') {
    return 'Layanan ini belum tersedia saat ini sehingga belum dijalankan.';
  }
  if (exec.status === 'CONFIRMATION_REQUIRED') {
    return 'Perlu konfirmasi Anda terlebih dahulu sebelum dijalankan.';
  }
  if (exec.ok && exec.status !== 'ERROR' && exec.status !== 'BLOCKED') {
    return undefined;
  }

  const raw = (exec.error ?? '').trim();
  if (!raw) {
    return exec.status === 'BLOCKED'
      ? 'Mohon lengkapi informasi kebun terlebih dahulu agar langkah ini bisa dijalankan.'
      : 'Langkah ini belum dapat diselesaikan saat ini.';
  }

  const lower = raw.toLowerCase();
  if (
    lower.includes('stack') ||
    lower.includes('exception') ||
    lower.includes('econnrefused') ||
    lower.includes('timeout') ||
    lower.includes('supabase') ||
    lower.includes('firestore') ||
    lower.includes('firebase') ||
    lower.includes('postgresql') ||
    lower.includes('prisma') ||
    lower.includes('gemini') ||
    lower.includes('api_key') ||
    lower.includes('bearer') ||
    lower.includes('jwt') ||
    lower.includes('secret') ||
    lower.includes('repository') ||
    lower.includes('service') ||
    lower.includes('controller') ||
    lower.includes('adapter') ||
    lower.includes('backend/.env') ||
    lower.includes('http 5') ||
    /\b50[0-9]\b/.test(lower)
  ) {
    return toFriendlyAiError(
      raw,
      'Langkah ini belum dapat diselesaikan saat ini. Silakan coba beberapa saat lagi.',
    );
  }

  const cleaned = redactFarmerFacingText(raw, 180);
  return cleaned || 'Langkah ini belum dapat diselesaikan saat ini.';
}

/**
 * Mengubah bukti eksekusi alat aktual menjadi daftar aktivitas ramah petani.
 * Tidak pernah mengarang langkah yang tidak benar-benar tercatat pada `toolExecutions`.
 * Tidak pernah mengekspos traceId, model, iterasi, durasi, thought signature, raw args, atau nama internal alat.
 */
export function buildFarmerActivityItems(
  toolExecutions?: AiToolExecution[] | null,
): FarmerActivityItem[] {
  if (!Array.isArray(toolExecutions) || toolExecutions.length === 0) {
    return [];
  }

  return toolExecutions.map((exec, index) => {
    const meta = TOOL_ACTIVITY_META[exec.toolName] ?? {
      title: 'Memeriksa informasi terkait',
      category: 'general' as FarmerActivityCategory,
    };
    const { statusLabel, tone } = toFriendlyActivityStatus(exec);
    let activityTitle = meta.title;
    let sourceLabel = sanitizeSourceLabel(exec.sourceLabel, meta.defaultSource);

    if (exec.toolName === 'get_weather_data' || exec.toolName === 'get_weather_forecast') {
      const summaryText = exec.resultSummary ?? '';
      const hasBmkg = /\bbmkg\b/i.test(summaryText);
      const hasOpenMeteo = /\bopen-meteo\b/i.test(summaryText);
      const isFallback = /\[fallback\]/i.test(summaryText);
      if (hasBmkg && hasOpenMeteo) {
        activityTitle = 'Membandingkan data cuaca BMKG dan Open-Meteo';
        sourceLabel = 'BMKG & Open-Meteo';
      } else if (hasBmkg) {
        activityTitle = isFallback
          ? 'Menggunakan provider alternatif BMKG'
          : 'Mengambil data cuaca BMKG';
        sourceLabel = isFallback ? 'BMKG (alternatif)' : 'BMKG';
      } else if (hasOpenMeteo) {
        activityTitle = isFallback
          ? 'Menggunakan provider alternatif Open-Meteo'
          : 'Mengambil data cuaca Open-Meteo';
        sourceLabel = isFallback ? 'Open-Meteo (alternatif)' : 'Open-Meteo';
      } else if (exec.args?.provider === 'bmkg') {
        activityTitle = 'Mengambil data cuaca BMKG';
        sourceLabel = 'BMKG';
      } else if (exec.args?.provider === 'open-meteo') {
        activityTitle = 'Mengambil data cuaca Open-Meteo';
        sourceLabel = 'Open-Meteo';
      }
    }

    let summary: string | undefined;
    if (
      exec.resultSummary &&
      (exec.ok || exec.status === 'CONFIRMATION_REQUIRED') &&
      exec.status !== 'NOT_INTEGRATED' &&
      exec.status !== 'ERROR'
    ) {
      const cleanedSummary = redactFarmerFacingText(exec.resultSummary, 220);
      if (cleanedSummary) {
        summary = cleanedSummary;
      }
    }

    return {
      id: `${meta.category}-${index}`,
      title: activityTitle,
      category: meta.category,
      statusLabel,
      tone,
      sourceLabel,
      summary,
      errorMessage: toFarmerFriendlyActivityError(exec),
    };
  });
}

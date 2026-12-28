import type { WorkScheduleStatus } from '../../types';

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

import type { ToolExecutionResult } from './tool-registry.types';

const SENSITIVE_KEY_PATTERN =
  /(?:api[-_]?key|access[-_]?token|refresh[-_]?token|id[-_]?token|token|password|passwd|secret|authorization|cookie|private[-_]?key|service[-_]?account|client[-_]?secret|credential|bearer|signature)/i;

const REDACTED_VALUE = '[REDACTED]';

export interface PublicToolExecutionEvidence {
  toolName: string;
  args: Record<string, unknown>;
  ok: boolean;
  status: ToolExecutionResult['status'];
  ownerModule: ToolExecutionResult['ownerModule'];
  integrationStatus: ToolExecutionResult['integrationStatus'];
  sourceLabel: string;
  durationMs: number;
  resultSummary: string;
  error?: string;
}

/**
 * Menyensor pola kredensial, token, JWT, header authorization, atau private key
 * pada teks bebas sebelum dikirim ke UI atau disimpan di metadata publik.
 */
export function redactSensitiveText(input: string, maxLength = 320): string {
  const redacted = input
    .replace(
      /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z0-9 ]*PRIVATE KEY-----|$)/gi,
      '[REDACTED_PRIVATE_KEY]',
    )
    .replace(/AIza[0-9A-Za-z_-]{10,}/g, '[REDACTED_KEY]')
    .replace(/\bya29\.[0-9A-Za-z._-]{10,}/g, '[REDACTED_TOKEN]')
    .replace(/\b(?:ghp|gho|ghu|ghs|ghr)_[0-9A-Za-z]{20,}/g, '[REDACTED_KEY]')
    .replace(/\bAKIA[0-9A-Z]{16}\b/g, '[REDACTED_KEY]')
    .replace(/\bxox[baprs]-[0-9A-Za-z-]{10,}/g, '[REDACTED_TOKEN]')
    .replace(/\b(?:sk|pk|rk|sbp|sb_secret)_[0-9A-Za-z_-]{10,}/gi, '[REDACTED_KEY]')
    .replace(/\bsk-[0-9A-Za-z_-]{16,}/g, '[REDACTED_KEY]')
    .replace(/\bBearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED_TOKEN]')
    .replace(/\bBasic\s+[A-Za-z0-9+/=]{8,}/gi, 'Basic [REDACTED_TOKEN]')
    .replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{5,}/g, '[REDACTED_JWT]')
    .replace(
      /("(?:private_?key(?:_?id)?|client_?secret|service_?account|api_?key|access_?token|refresh_?token|id_?token|token|secret|password|passwd|authorization|cookie|credential)"\s*:\s*)"[^"]*"/gi,
      '$1"[REDACTED]"',
    )
    .replace(
      /(\b(?:api[-_]?key|access[-_]?token|refresh[-_]?token|id[-_]?token|password|passwd|client[-_]?secret|service[-_]?account|private[-_]?key(?:[-_]?id)?|authorization|cookie|credential|secret)\s*[=:]\s*)([^\s,;'"}\]]+)/gi,
      '$1[REDACTED]',
    );

  return redacted.length > maxLength ? `${redacted.slice(0, maxLength)}…` : redacted;
}

/**
 * Menyensor parameter tool secara rekursif berdasarkan nama key sensitif dan pola nilai.
 */
export function sanitizeToolArgs(
  value: unknown,
  depth = 0,
): unknown {
  if (depth > 3) {
    return '[RINGKASAN]';
  }
  if (value === null || value === undefined) {
    return value;
  }
  if (typeof value === 'string') {
    return redactSensitiveText(value, 160);
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.slice(0, 5).map((item) => sanitizeToolArgs(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        out[key] = REDACTED_VALUE;
      } else {
        out[key] = sanitizeToolArgs(entry, depth + 1);
      }
    }
    return out;
  }
  return String(value);
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function summarizeArrayNames(items: unknown, nameKey: string, maxItems = 3): string {
  if (!Array.isArray(items) || items.length === 0) return '';
  const names = items
    .map((item) => {
      const rec = asRecord(item);
      const raw = rec?.[nameKey];
      return typeof raw === 'string' && raw.trim() ? redactSensitiveText(raw.trim(), 50) : null;
    })
    .filter((n): n is string => Boolean(n));
  if (names.length === 0) return '';
  const suffix = items.length > maxItems ? `, +${items.length - maxItems} lainnya` : '';
  return ` (${names.slice(0, maxItems).join(', ')}${suffix})`;
}

/**
 * Menghasilkan ringkasan hasil eksekusi tool yang aman dan informatif untuk UI
 * TANPA mengirim atau menampilkan raw `exec.data` maupun chain-of-thought.
 */
export function buildToolResultSummary(exec: ToolExecutionResult): string {
  if (exec.status === 'CONFIRMATION_REQUIRED') {
    return exec.pendingConfirmation?.summary
      ? redactSensitiveText(exec.pendingConfirmation.summary, 240)
      : 'Menunggu konfirmasi eksplisit pengelola sebelum dijalankan.';
  }
  if (exec.status === 'NOT_INTEGRATED') {
    return 'Layanan belum terintegrasi saat ini.';
  }
  if (exec.status === 'BLOCKED') {
    return exec.error ? redactSensitiveText(exec.error, 200) : 'Diblokir oleh kebijakan keamanan.';
  }
  if (!exec.ok) {
    return exec.error ? `Gagal: ${redactSensitiveText(exec.error, 200)}` : 'Eksekusi gagal.';
  }

  const data = asRecord(exec.data);
  if (!data) {
    return 'Eksekusi berhasil.';
  }

  switch (exec.toolName) {
    case 'get_orchard_data': {
      const single = asRecord(data.orchard);
      if (single) {
        const name = typeof single.name === 'string' ? redactSensitiveText(single.name, 80) : 'Kebun';
        const hasCoords =
          typeof single.latitude === 'number' && typeof single.longitude === 'number';
        return `1 kebun dibaca: ${name}${hasCoords ? ' (koordinat tersedia)' : ' (koordinat belum diisi)'}.`;
      }
      const count = typeof data.count === 'number' ? data.count : Array.isArray(data.orchards) ? data.orchards.length : 0;
      return `${count} kebun dibaca${summarizeArrayNames(data.orchards, 'name')}.`;
    }

    case 'get_block_data':
    case 'get_block_details': {
      const single = asRecord(data.block);
      if (single) {
        const name = typeof single.name === 'string' ? redactSensitiveText(single.name, 80) : 'Blok';
        const crop = typeof single.cropType === 'string' ? single.cropType : '-';
        const area = typeof single.areaHa === 'number' ? `${single.areaHa} ha` : '';
        return `1 blok dibaca: ${name} (${crop}${area ? `, ${area}` : ''}).`;
      }
      const count = typeof data.count === 'number' ? data.count : Array.isArray(data.blocks) ? data.blocks.length : 0;
      return `${count} blok dibaca${summarizeArrayNames(data.blocks, 'name')}.`;
    }

    case 'get_inventory_data':
    case 'get_inventory_status': {
      const count = typeof data.count === 'number' ? data.count : Array.isArray(data.items) ? data.items.length : 0;
      const low = typeof data.lowStockCount === 'number' ? data.lowStockCount : 0;
      return `${count} item inventaris diperiksa (${low} stok rendah).`;
    }

    case 'get_weather_data':
    case 'get_weather_forecast': {
      if (data.available === false || data.needsLocation === true) {
        if (data.dataQuality === 'MISSING_ADM4') {
          return 'Data cuaca BMKG belum tersedia: kode wilayah desa/kelurahan (ADM4) belum dikonfigurasi.';
        }
        return 'Data cuaca belum tersedia: lokasi atau koordinat belum terkonfirmasi.';
      }
      const current = asRecord(data.current);
      const source = typeof data.source === 'string' && data.source.trim() ? data.source.trim() : 'open-meteo';
      const fallbackNote = data.fallbackUsed === true ? ' [fallback]' : '';
      const loc =
        typeof data.locationName === 'string' && data.locationName.trim()
          ? redactSensitiveText(data.locationName.trim(), 80)
          : 'lokasi terverifikasi';
      const tz = typeof data.timezone === 'string' ? ` (${data.timezone})` : '';
      const time =
        typeof current?.time === 'string'
          ? current.time.replace('T', ' ')
          : typeof data.forecastTime === 'string'
            ? data.forecastTime.replace('T', ' ')
            : '';
      const fetchedAt =
        typeof data.fetchedAt === 'string' && data.fetchedAt.trim()
          ? data.fetchedAt.trim()
          : '';
      const analysisDate =
        typeof data.analysisDate === 'string' && data.analysisDate.trim()
          ? data.analysisDate.trim().replace('T', ' ')
          : '';
      const parts: string[] = [];
      if (typeof current?.conditionLabel === 'string') parts.push(current.conditionLabel);
      if (typeof current?.temperatureC === 'number') parts.push(`${current.temperatureC} °C`);
      if (typeof current?.relativeHumidityPct === 'number')
        parts.push(`kelembapan ${current.relativeHumidityPct}%`);
      if (typeof current?.precipitationMm === 'number')
        parts.push(`hujan ${current.precipitationMm} mm`);
      if (typeof current?.windSpeedKmh === 'number')
        parts.push(`angin ${current.windSpeedKmh} km/jam`);
      const compareItems = Array.isArray(data.comparison)
        ? data.comparison
            .map((item) => {
              const rec = asRecord(item);
              return typeof rec?.source === 'string' ? rec.source : null;
            })
            .filter((s): s is string => Boolean(s))
        : [];
      const compareNote =
        compareItems.length > 1 ? ` • perbandingan: ${compareItems.join(' vs ')}` : '';
      const analysisNote = analysisDate ? ` • rilis ${analysisDate}` : '';
      const timeSuffix = time
        ? ` • pengamatan ${time}${tz}${analysisNote}`
        : fetchedAt
          ? ` • diambil ${fetchedAt}${tz}${analysisNote}`
          : '';
      return redactSensitiveText(
        `Cuaca ${source}${fallbackNote} • ${loc}: ${parts.length > 0 ? parts.join(', ') : 'tersedia'}${timeSuffix}${compareNote}.`,
        320,
      );
    }

    case 'get_dose_rules':
    case 'get_verified_dose_rules': {
      const count = typeof data.count === 'number' ? data.count : Array.isArray(data.rules) ? data.rules.length : 0;
      return `${count} aturan dosis terverifikasi ditemukan.`;
    }

    case 'get_work_schedule': {
      const count =
        typeof data.count === 'number'
          ? data.count
          : Array.isArray(data.schedules)
            ? data.schedules.length
            : 0;
      return `${count} jadwal/draft pekerjaan dibaca.`;
    }

    case 'create_draft_work_plan': {
      const draft = asRecord(data.createdDraft);
      const title = typeof draft?.title === 'string' ? redactSensitiveText(draft.title, 90) : 'Draft';
      const status = typeof draft?.status === 'string' ? draft.status : 'DRAFT';
      const id = typeof draft?.id === 'string' ? draft.id : '-';
      return `Draft tersimpan: "${title}" (status: ${status}, ID: ${id}).`;
    }

    case 'update_draft_work_plan': {
      const draft = asRecord(data.updatedDraft);
      const title = typeof draft?.title === 'string' ? redactSensitiveText(draft.title, 90) : 'Draft';
      const status = typeof draft?.status === 'string' ? draft.status : 'DRAFT';
      const id = typeof draft?.id === 'string' ? draft.id : '-';
      return `Draft diperbarui: "${title}" (status: ${status}, ID: ${id}).`;
    }

    case 'submit_for_approval': {
      const id = typeof data.scheduleId === 'string' ? data.scheduleId : '-';
      const status = typeof data.status === 'string' ? data.status : 'PENDING_APPROVAL';
      return `Diajukan untuk persetujuan manusia (status: ${status}, ID: ${id}).`;
    }

    case 'get_approval_status': {
      const count = typeof data.count === 'number' ? data.count : Array.isArray(data.items) ? data.items.length : 0;
      return `${count} status persetujuan dibaca (read-only).`;
    }

    case 'retrieve_agricultural_knowledge':
    case 'plantation_knowledge_search': {
      const items = Array.isArray(data.items) ? data.items : [];
      const count = typeof data.count === 'number' ? data.count : items.length;
      if (count === 0) {
        return '0 referensi agronomi ditemukan untuk topik/komoditas ini (keterbatasan harus disampaikan).';
      }
      const provenance = items
        .slice(0, 2)
        .map((item) => {
          const rec = asRecord(item);
          const title = typeof rec?.title === 'string' ? rec.title.trim() : '';
          const source = typeof rec?.sourceName === 'string' ? rec.sourceName.trim() : '';
          const hasUrl = typeof rec?.sourceUrl === 'string' && /^https?:\/\//i.test(rec.sourceUrl);
          if (!title) return null;
          return `${redactSensitiveText(title, 60)}${source ? ` — ${redactSensitiveText(source, 45)}` : ''}${hasUrl ? ' [URL]' : ''}`;
        })
        .filter((v): v is string => Boolean(v));
      const suffix = count > 2 ? `, +${count - 2} lainnya` : '';
      return provenance.length > 0
        ? `${count} referensi agronomi ditemukan (${provenance.join('; ')}${suffix}).`
        : `${count} referensi agronomi ditemukan.`;
    }

    case 'search_plantation_images':
    case 'search_agricultural_images': {
      const count = typeof data.count === 'number' ? data.count : Array.isArray(data.items) ? data.items.length : 0;
      return `${count} gambar referensi ditemukan.`;
    }

    case 'analyze_plant_image': {
      const issue =
        typeof data.suspectedIssue === 'string'
          ? redactSensitiveText(data.suspectedIssue, 120)
          : 'indikasi visual awal tersedia';
      return `Indikasi awal: ${issue} (bukan diagnosis pasti).`;
    }

    case 'get_recent_detections': {
      const count =
        typeof data.count === 'number'
          ? data.count
          : Array.isArray(data.detections)
            ? data.detections.length
            : 0;
      return `${count} riwayat deteksi foto dibaca.`;
    }

    case 'get_care_rules': {
      const count =
        typeof data.count === 'number'
          ? data.count
          : Array.isArray(data.rules)
            ? data.rules.length
            : 0;
      const query = asRecord(data.query);
      const crop =
        typeof query?.cropType === 'string' ? redactSensitiveText(query.cropType, 40) : '';
      const type = typeof query?.type === 'string' ? redactSensitiveText(query.type, 30) : '';
      const hasSim =
        Array.isArray(data.rules) &&
        data.rules.some((item) => asRecord(item)?.isSimulation === true);
      const filters = [crop, type].filter(Boolean).join(' • ');
      return `${count} aturan perawatan dibaca${filters ? ` (${filters})` : ''}${hasSim ? ' [data contoh]' : ''}.`;
    }

    case 'prediksi_penyakit': {
      const result = asRecord(data.result);
      const status =
        typeof result?.status === 'string' ? redactSensitiveText(result.status, 40) : 'selesai';
      const candidates = Array.isArray(result?.kandidat) ? result.kandidat : [];
      if (candidates.length === 0) {
        return `Pemeriksaan model penyakit jeruk (${status}): 0 kandidat (bukan diagnosis pasti).`;
      }
      const names =
        summarizeArrayNames(candidates, 'nama', 2) || summarizeArrayNames(candidates, 'id', 2);
      return `Model penyakit jeruk (${status}): ${candidates.length} kandidat awal${names} — perlu konfirmasi.`;
    }

    case 'save_recommendation': {
      const id = typeof data.sessionId === 'string' ? redactSensitiveText(data.sessionId, 80) : '-';
      const status =
        typeof data.status === 'string'
          ? redactSensitiveText(data.status, 40)
          : 'WAITING_FEEDBACK';
      const replayed = data.replayed === true ? ' (idempoten)' : '';
      const predStatus =
        typeof data.diseasePredictionStatus === 'string' ? data.diseasePredictionStatus : '';
      const predNote =
        predStatus === 'skipped'
          ? ' • model penyakit belum aktif/dilewati'
          : predStatus === 'error'
            ? ' • model penyakit gagal dipanggil'
            : predStatus === 'ok'
              ? ' • termasuk hasil model penyakit'
              : '';
      return `Rekomendasi awal tersimpan (status: ${status}, ID: ${id})${replayed}${predNote}.`;
    }

    case 'finalize_recommendation': {
      const id = typeof data.sessionId === 'string' ? redactSensitiveText(data.sessionId, 80) : '-';
      const status =
        typeof data.status === 'string' ? redactSensitiveText(data.status, 40) : 'COMPLETED';
      const fbType =
        typeof data.feedbackType === 'string' ? redactSensitiveText(data.feedbackType, 20) : '';
      const replayed = data.replayed === true ? ' (idempoten)' : '';
      return `Rekomendasi akhir tersimpan (status: ${status}${fbType ? `, ${fbType}` : ''}, ID: ${id})${replayed}.`;
    }

    case 'create_orchard':
    case 'update_orchard_data':
    case 'create_block':
    case 'update_block_data':
    case 'create_inventory_item':
    case 'update_inventory_item':
    case 'adjust_inventory_stock':
    case 'create_dose_rule': {
      const mutated = asRecord(data.mutatedRecord);
      if (mutated && typeof mutated.label === 'string' && typeof mutated.id === 'string') {
        const action = typeof mutated.action === 'string' ? mutated.action : 'UPDATED';
        return `${redactSensitiveText(mutated.label, 80)} (${action}, ID: ${mutated.id}).`;
      }
      if (typeof data.notice === 'string') {
        return redactSensitiveText(data.notice, 200);
      }
      return 'Data berhasil diperbarui.';
    }

    default:
      return 'Eksekusi berhasil.';
  }
}

/**
 * Mengubah hasil eksekusi internal tool menjadi bukti publik yang aman untuk
 * disimpan pada metadata pesan ASSISTANT dan dikirim ke frontend.
 * Raw `exec.data` SENGAJA tidak disertakan agar tidak membocorkan payload sensitif.
 */
export function toPublicToolExecutionEvidence(
  exec: ToolExecutionResult,
): PublicToolExecutionEvidence {
  const sanitizedArgs = sanitizeToolArgs(exec.args);
  return {
    toolName: exec.toolName,
    args:
      sanitizedArgs && typeof sanitizedArgs === 'object' && !Array.isArray(sanitizedArgs)
        ? (sanitizedArgs as Record<string, unknown>)
        : {},
    ok: exec.ok,
    status: exec.status,
    ownerModule: exec.ownerModule,
    integrationStatus: exec.integrationStatus,
    sourceLabel: redactSensitiveText(exec.sourceLabel, 100),
    durationMs: exec.durationMs,
    resultSummary: redactSensitiveText(buildToolResultSummary(exec), 320),
    ...(exec.error ? { error: redactSensitiveText(exec.error, 240) } : {}),
  };
}

/**
 * Menyaring entri `toolExecutions` yang sudah tersimpan di database (termasuk
 * percakapan lama sebelum Tahap 5) agar raw `data`, `thought`, dan secret
 * tidak pernah bocor saat riwayat percakapan dibaca ulang.
 */
export function sanitizePersistedToolExecution(
  raw: unknown,
): PublicToolExecutionEvidence | null {
  const rec = asRecord(raw);
  if (!rec || typeof rec.toolName !== 'string' || !rec.toolName.trim()) {
    return null;
  }

  const ok = Boolean(rec.ok);
  const allowedStatuses = new Set<ToolExecutionResult['status']>([
    'SUCCESS',
    'ERROR',
    'NOT_INTEGRATED',
    'BLOCKED',
    'CONFIRMATION_REQUIRED',
  ]);
  const rawStatus = rec.status;
  const status: ToolExecutionResult['status'] =
    typeof rawStatus === 'string' && allowedStatuses.has(rawStatus as ToolExecutionResult['status'])
      ? (rawStatus as ToolExecutionResult['status'])
      : ok
        ? 'SUCCESS'
        : 'ERROR';

  const ownerModule = (
    typeof rec.ownerModule === 'string' ? rec.ownerModule : 'LEGACY_BRIDGE'
  ) as ToolExecutionResult['ownerModule'];
  const integrationStatus = (
    typeof rec.integrationStatus === 'string' ? rec.integrationStatus : 'INTEGRATED_BRIDGE'
  ) as ToolExecutionResult['integrationStatus'];
  const sourceLabel =
    typeof rec.sourceLabel === 'string' && rec.sourceLabel.trim()
      ? redactSensitiveText(rec.sourceLabel, 100)
      : redactSensitiveText(rec.toolName, 100);
  const durationMs =
    typeof rec.durationMs === 'number' && Number.isFinite(rec.durationMs) && rec.durationMs >= 0
      ? rec.durationMs
      : 0;
  const error =
    typeof rec.error === 'string' && rec.error.trim()
      ? redactSensitiveText(rec.error, 240)
      : undefined;

  const sanitizedArgs = sanitizeToolArgs(rec.args);
  const safeArgs =
    sanitizedArgs && typeof sanitizedArgs === 'object' && !Array.isArray(sanitizedArgs)
      ? (sanitizedArgs as Record<string, unknown>)
      : {};

  const summary =
    typeof rec.resultSummary === 'string' && rec.resultSummary.trim()
      ? redactSensitiveText(rec.resultSummary, 320)
      : redactSensitiveText(
          buildToolResultSummary({
            toolName: rec.toolName,
            args: safeArgs,
            ok,
            status,
            ownerModule,
            integrationStatus,
            sourceLabel,
            durationMs,
            data: rec.data,
            error,
          }),
          320,
        );

  return {
    toolName: rec.toolName,
    args: safeArgs,
    ok,
    status,
    ownerModule,
    integrationStatus,
    sourceLabel,
    durationMs,
    resultSummary: summary,
    ...(error ? { error } : {}),
  };
}

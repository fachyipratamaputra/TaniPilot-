import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { ConversationContextState } from './contracts/conversation-persistence.port';
import { detectPlantationCommodity } from './knowledge/plantation-commodities.registry';

export type AgentIntent =
  | 'PLANT_HEALTH_ASSESSMENT'
  | 'ACTION_RECOMMENDATION'
  | 'WEATHER_CHECK'
  | 'INVENTORY_CHECK'
  | 'DOSE_RULE_LOOKUP'
  | 'ORCHARD_OVERVIEW'
  | 'DATA_MANAGEMENT'
  | 'IMAGE_REFERENCE_SEARCH'
  | 'DRAFT_PLANNING'
  | 'APPROVAL_STATUS'
  | 'USER_CORRECTION'
  | 'FOLLOW_UP_CONTEXT'
  | 'GENERAL_QUESTION';

export interface PlannedStep {
  id: string;
  label: string;
  reason: string;
  suggestedTools: string[];
  required: boolean;
}

export interface AgentExecutionPlan {
  traceId: string;
  intent: AgentIntent;
  complexity: 'SIMPLE' | 'MULTI_STEP';
  knownContext: string[];
  informationNeeds: string[];
  steps: PlannedStep[];
  clarificationCandidates: string[];
  detectedCommodity?: string | null;
  requiresHumanApprovalNotice: boolean;
  requestsReferences: boolean;
  createdAt: string;
}

@Injectable()
export class TaskPlannerService {
  private readonly logger = new Logger(TaskPlannerService.name);

  createPlan(params: {
    userMessage: string;
    context?: ConversationContextState | null;
    hasCorrection?: boolean;
    hasAttachedPhoto?: boolean;
  }): AgentExecutionPlan {
    const traceId = randomUUID();
    const text = params.userMessage.toLowerCase();
    const ctx = params.context ?? null;
    const detectedCommodity = detectPlantationCommodity(
      `${params.userMessage} ${ctx?.activeBlockName ?? ''} ${ctx?.activeOrchardName ?? ''}`,
    );

    const knownContext: string[] = [];
    if (ctx?.activeOrchardName || ctx?.activeOrchardId) {
      knownContext.push(
        `Kebun aktif dalam percakapan: ${ctx.activeOrchardName ?? ctx.activeOrchardId}`,
      );
    }
    if (ctx?.activeBlockName || ctx?.activeBlockId) {
      knownContext.push(`Blok aktif dalam percakapan: ${ctx.activeBlockName ?? ctx.activeBlockId}`);
    }
    if (ctx?.lastPhotoReference) {
      knownContext.push(
        `Referensi foto sebelumnya tersedia (${ctx.lastPhotoReference.blockName ?? 'blok belum tercatat'})`,
      );
    }
    if (ctx?.lastAnalysisResult) {
      knownContext.push(
        `Hasil analisis visual sebelumnya: ${ctx.lastAnalysisResult.suspectedIssue}`,
      );
    }
    if (ctx?.activeDrafts && ctx.activeDrafts.length > 0) {
      knownContext.push(`${ctx.activeDrafts.length} draft rencana kerja aktif dalam percakapan`);
    }

    const asksHealth =
      Boolean(params.hasAttachedPhoto) ||
      /(sehat|sakit|penyakit|hama|daun|buah|bercak|menggulung|kuning|menguning|klorosis|layu|gejala|defisiensi|kekurangan hara|unsur hara|cvpd|hlb|huanglongbing|greening|akar|busuk|kutu|tungau|kondisi tanaman)/i.test(
        text,
      );
    const asksPhotoOrDetectionHistory =
      Boolean(params.hasAttachedPhoto) ||
      /(foto|gambar|deteksi|riwayat pemeriksaan|hasil pemeriksaan|hasil deteksi|scan)/i.test(text);
    const asksAction =
      /(apa yang harus|lakukan|tindakan|rekomendasi|solusi|saran|penanganan|menangani|tangani|cara mengatasi|mengatasi|langkah|cocok untuk|waktu yang baik)/i.test(
        text,
      );
    const asksIrrigation =
      /(siram|disiram|menyiram|penyiraman|irigasi|pengairan|tanah(?:\s+\w+){0,2}\s+kering|kering\s+sekali|kelembapan\s+tanah|kebutuhan\s+air)/i.test(
        text,
      );
    const asksWeather =
      asksIrrigation ||
      /(cuaca|hujan|suhu|angin|lembap|kelembapan|prakiraan|semprot|penyemprotan|hari ini|besok|minggu depan|kapan waktu|waktu yang baik|cuaca di lokasi)/i.test(
        text,
      );
    const asksStock =
      /(stok|gudang|inventaris|habis|tersedia|ketersediaan|bahan|tidak punya|tidak ada stok)/i.test(
        text,
      );
    const mentionsFertilizerOrPesticide = /(pupuk|pemupukan|pestisida|fungisida|insektisida|herbisida)/i.test(
      text,
    );
    const asksDose = /(dosis|takaran|aturan pakai|konsentrasi|resep)/i.test(text);
    const asksFertilizerChoice = /(pupuk|pemupukan).*(cocok|tepat|bagus|disarankan)|(cocok|tepat|bagus).*(pupuk|pemupukan)/i.test(
      text,
    );
    const asksReferences =
      /(sertakan sumber|berikan referensi|sumber referensi|sumber ilmiah|bukti ilmiah|dasar informasinya|tunjukkan sumber|daftar pustaka|referensi ilmiah|rujukan|jurnal|penelitian|sumbernya)/i.test(
        text,
      );
    const asksIrrigationOrCareRules =
      /(pengairan|penyiraman|irigasi|aturan perawatan|aturan pengairan|aturan pemupukan|care_rules)/i.test(
        text,
      );
    const asksDiseaseModel =
      /(prediksi penyakit|kandidat penyakit|model penyakit|kemungkinan penyakit|skrining penyakit|greasy spot|melanose|antraknosa|anthracnose|postbloom)/i.test(
        text,
      );
    const asksSaveRecommendationHistory =
      /(simpan rekomendasi|riwayat rekomendasi|catat rekomendasi)/i.test(text);
    const asksOrchardData =
      /(data kebun|daftar kebun|blok|lahan|jumlah pohon|ringkasan kebun|kondisi kebun|tanaman saya|kebun saya)/i.test(
        text,
      ) &&
      !(asksWeather && !/(blok|lahan|jumlah pohon|ringkasan kebun|data kebun)/i.test(text)) &&
      !(asksStock && !/(blok|lahan|jumlah pohon|ringkasan kebun|data kebun)/i.test(text));
    const asksDraftRaw =
      /(draft|rencana kerja|rencana perawatan|program perawatan|susun rencana|buatkan rencana|buat rencana|simpan(?:\s+\w+){0,3}\s+(?:sebagai\s+)?(?:draft|rencana)|jadwal(?:\s+pekerjaan|\s+perawatan|\s+kebun)?|jadwalkan|usulan)/i.test(
        text,
      );
    const asksApprovalDecision =
      /\b(setujui|menyetujui|tolak|menolak|approve|reject|batalkan\s+(?:persetujuan|approval))\b/i.test(
        text,
      );
    const asksApprovalSubmit =
      /\b(ajukan|mengajukan|kirim\s+untuk\s+persetujuan|submit)\b/i.test(text) &&
      !asksApprovalDecision;
    const asksApproval =
      asksApprovalDecision ||
      asksApprovalSubmit ||
      /(persetujuan|approval|disetujui|ditolak|status draft|pending)/i.test(text);
    const asksCreateDraftAction =
      /(buatkan|buat|susun|simpan|jadwalkan|program perawatan|usulan)/i.test(text) &&
      !asksApprovalDecision;
    const asksDraft = asksDraftRaw && !(asksApproval && !asksCreateDraftAction);

    // Deteksi permintaan pencarian GAMBAR REFERENSI (berbeda dari upload foto user / analyze_plant_image)
    const asksImageReference =
      !params.hasAttachedPhoto &&
      /(?:tampilkan|berikan|lihat|melihat|carikan|cari|contoh|perlihatkan|seperti apa)\s+(?:\w+\s+){0,4}(?:gambar|foto|visualisasi|bentuk|perbandingan)/i.test(
        text,
      ) &&
      !/(?:riwayat|hasil)\s+(?:deteksi|pemeriksaan|foto)/i.test(text);

    // Deteksi permintaan CREATE / UPDATE master data (kebun, blok, inventaris, aturan dosis)
    const hasMutateVerb =
      /(buatkan|buat|bikin|daftarkan|tambah|tambahkan|masukkan|simpan|siapkan|registrasi|ubah|ganti|perbarui|update|edit|sesuaikan|koreksi|catat)/i.test(
        text,
      );
    const mentionsOrchardEntity = /\bkebun(?:\s+baru)?\b/i.test(text);
    const mentionsBlockEntity = /\bblok\b/i.test(text);
    const mentionsInventoryEntity =
      /\b(inventaris|pupuk|pestisida|fungisida|insektisida|herbisida|stok|bahan)\b/i.test(text);
    const mentionsDoseRuleEntity = /\baturan dosis\b/i.test(text);
    const isStockAdjustPhrase =
      /(tambah|tambahkan|kurangi|koreksi|sesuaikan|update|ubah|catat)\s+(?:\w+\s+){0,3}(stok|barang masuk)/i.test(
        text,
      ) ||
      /(?:stok|barang masuk)\s+(?:\w+\s+){0,4}(tambah|kurang|masuk|koreksi|sesuaikan)/i.test(text);
    const hasQuantityUnit = /\b\d+(?:[.,]\d+)?\s*(?:kg|gram|g|liter|l|ml|botol|karung|sak|ha|hektar|hektare)\b/i.test(
      text,
    );
    const isRecommendationPhrasing =
      /(?:buatkan|buat|bikin)\s+(?:rekomendasi|saran|analisis|ringkasan|evaluasi|panduan)/i.test(
        text,
      ) &&
      !/(?:kebun\s+baru|blok\s+baru|(?:tambah|tambahkan|daftarkan|ubah|ganti|perbarui|update|edit)\s+(?:\w+\s+){0,2}(?:kebun|blok|stok|inventaris|item|produk|pupuk|pestisida|aturan\s+dosis))/i.test(
        text,
      );
    const isMasterDataCreateOrUpdate =
      !asksDraft &&
      !asksApproval &&
      !isRecommendationPhrasing &&
      hasMutateVerb &&
      (mentionsOrchardEntity ||
        mentionsBlockEntity ||
        mentionsDoseRuleEntity ||
        isStockAdjustPhrase ||
        (mentionsInventoryEntity &&
          (hasQuantityUnit || /\b(inventaris|item|produk|pupuk|pestisida)\b/i.test(text)) &&
          !/(rekomendasi|cocok|tepat|penyebab|menguning|dosis)/i.test(text)));

    // Jangan salah klasifikasikan koreksi rekomendasi AI atau kondisi tanah lapangan sebagai DATA_MANAGEMENT
    const isRecommendationCorrection =
      Boolean(params.hasCorrection) ||
      /(rekomendasi tadi|sulit diterapkan|tidak sesuai|kurang cocok|ubah rekomendasi|terlalu mahal|tidak punya|tidak ada stok|tanah(?:\s+\w+){0,3}\s+kering|ternyata\s+(?:tanah|kondisi|daun|cuaca))/i.test(
        text,
      );
    const isCorrection =
      isRecommendationCorrection || (!isMasterDataCreateOrUpdate && /\b(koreksi|ganti)\b/i.test(text));

    const refersToPrevious =
      /(ini|tadi|tersebut|sebelumnya|itu|lanjut|lalu|selanjutnya|tanaman ini|foto ini|draft ini)/i.test(
        text,
      );

    // Evaluasi kebun menyeluruh ("Bagaimana kondisi tanaman saya dan apa yang harus dilakukan?")
    // tetap memakai beberapa tool sekaligus karena pengguna meminta rencana menyeluruh berbasis data kebun.
    const isBroadFarmAssessment =
      asksAction &&
      asksOrchardData &&
      /(kondisi tanaman saya|kondisi kebun|ringkasan kebun)/i.test(text);

    // Apakah konteks foto sebelumnya benar-benar sedang dirujuk kembali?
    const usesPriorPhotoContext =
      Boolean(ctx?.lastAnalysisResult || ctx?.lastPhotoReference) && refersToPrevious;

    let intent: AgentIntent = 'GENERAL_QUESTION';
    if (isCorrection) {
      intent = 'USER_CORRECTION';
    } else if (asksDraft) {
      intent = 'DRAFT_PLANNING';
    } else if (asksApproval) {
      intent = 'APPROVAL_STATUS';
    } else if (asksImageReference && !/(?:buatkan kebun|tambah(?:kan)? blok|inventaris|pupuk\s+\d|aturan dosis baru)/i.test(text)) {
      intent = 'IMAGE_REFERENCE_SEARCH';
    } else if (isMasterDataCreateOrUpdate) {
      intent = 'DATA_MANAGEMENT';
    } else if (asksAction && (asksHealth || asksOrchardData || usesPriorPhotoContext || asksFertilizerChoice)) {
      intent = 'ACTION_RECOMMENDATION';
    } else if (asksHealth) {
      intent = 'PLANT_HEALTH_ASSESSMENT';
    } else if (asksWeather && !asksAction && !asksOrchardData && !asksStock && !asksDose) {
      intent = 'WEATHER_CHECK';
    } else if (asksStock && !asksDose && !asksDraft && !asksAction) {
      intent = 'INVENTORY_CHECK';
    } else if (asksDose && !asksStock && !asksDraft) {
      intent = 'DOSE_RULE_LOOKUP';
    } else if (asksOrchardData) {
      intent = 'ORCHARD_OVERVIEW';
    } else if (refersToPrevious && knownContext.length > 0) {
      intent = 'FOLLOW_UP_CONTEXT';
    }

    const steps: PlannedStep[] = [];
    const informationNeeds: string[] = [];
    const clarificationCandidates: string[] = [];

    const hasBlockInContext = Boolean(ctx?.activeBlockId);

    // 0. Permintaan CREATE / UPDATE master data & penyesuaian stok terkonfirmasi
    if (intent === 'DATA_MANAGEMENT') {
      steps.push({
        id: 'step_check_existing_data',
        label: 'Memeriksa data yang sudah ada untuk mencegah duplikasi',
        reason: 'Memverifikasi kebun, blok, inventaris, atau aturan dosis milik pengelola sebelum menulis perubahan.',
        suggestedTools: [
          ...(mentionsOrchardEntity || mentionsBlockEntity ? ['get_orchard_data', 'get_block_data'] : []),
          ...(mentionsInventoryEntity || isStockAdjustPhrase ? ['get_inventory_data'] : []),
          ...(mentionsDoseRuleEntity ? ['get_dose_rules'] : []),
        ],
        required: true,
      });
      if (mentionsOrchardEntity) {
        const isUpdate = /(ubah|ganti|perbarui|update|edit)/i.test(text) && !/(buatkan|buat baru|kebun baru|siapkan|daftarkan|tambah)/i.test(text);
        steps.push({
          id: 'step_manage_orchard',
          label: isUpdate ? 'Memperbarui data kebun' : 'Membuat dan menyimpan kebun baru',
          reason: 'Menyimpan data kebun ke Firestore milik pengelola dan mendapatkan orchardId.',
          suggestedTools: [isUpdate ? 'update_orchard_data' : 'create_orchard'],
          required: true,
        });
      }
      if (mentionsBlockEntity) {
        const isUpdate = /(ubah|ganti|perbarui|update|edit)/i.test(text) && !/(buat|buatkan|tambahkan|tambah|daftarkan|siapkan)/i.test(text);
        steps.push({
          id: 'step_manage_block',
          label: isUpdate ? 'Memperbarui data blok kebun' : 'Membuat blok tanaman terhubung ke kebun',
          reason: 'Menggunakan orchardId terverifikasi agar relasi kebun-blok konsisten di Firestore.',
          suggestedTools: [isUpdate ? 'update_block_data' : 'create_block'],
          required: true,
        });
      }
      if (mentionsInventoryEntity || isStockAdjustPhrase) {
        const invTools: string[] = [];
        if (/(tambahkan|tambah|masukkan|buat|daftarkan|simpan|siapkan)/i.test(text) && !isStockAdjustPhrase) {
          invTools.push('create_inventory_item');
        }
        if (/(ubah|ganti|perbarui|update|edit)/i.test(text) && !isStockAdjustPhrase) {
          invTools.push('update_inventory_item');
        }
        if (isStockAdjustPhrase || (/(tambah|tambahkan|kurangi|koreksi|sesuaikan)/i.test(text) && mentionsInventoryEntity)) {
          invTools.push('adjust_inventory_stock');
        }
        steps.push({
          id: 'step_manage_inventory',
          label: isStockAdjustPhrase
            ? 'Menyiapkan konfirmasi penyesuaian stok bahan'
            : 'Menyimpan atau memperbarui data inventaris',
          reason:
            'Pendaftaran item baru disimpan langsung ke Firestore; perubahan stok item yang sudah ada wajib dikonfirmasi pengguna.',
          suggestedTools: Array.from(new Set(invTools.length > 0 ? invTools : ['create_inventory_item'])),
          required: true,
        });
      }
      if (mentionsDoseRuleEntity) {
        steps.push({
          id: 'step_manage_dose_rule',
          label: 'Menyimpan aturan dosis (status PENDING_REVIEW)',
          reason: 'Aturan dosis baru dari AI selalu berstatus PENDING_REVIEW hingga diverifikasi pengelola.',
          suggestedTools: ['create_dose_rule'],
          required: true,
        });
      }

      if (mentionsOrchardEntity && !/(lokasi|di |kecamatan|kabupaten|kota|desa|malang|batu|kediri|blitar|jember|banyuwangi|garut|bandung|bogor|medan|surabaya|jakarta|yogyakarta|solo|semarang|bali|lampung)/i.test(text)) {
        clarificationCandidates.push('Di mana lokasi kebun baru tersebut?');
      }

      const plan: AgentExecutionPlan = {
        traceId,
        intent,
        complexity: steps.length >= 2 ? 'MULTI_STEP' : 'SIMPLE',
        knownContext,
        informationNeeds: ['Konfirmasi nama, lokasi/relasi, dan nilai wajib sebelum penyimpanan'],
        steps,
        clarificationCandidates,
        requiresHumanApprovalNotice: isStockAdjustPhrase || mentionsDoseRuleEntity,
        requestsReferences: asksReferences,
        createdAt: new Date().toISOString(),
      };

      this.logger.log(
        `[AGENT-PLAN trace=${traceId}] intent=${intent} complexity=${plan.complexity} steps=${steps.length} known=${knownContext.length} clarifications=${clarificationCandidates.length}`,
      );
      return plan;
    }

    // 0b. Permintaan pencarian GAMBAR REFERENSI (search_plantation_images ≠ analyze_plant_image)
    if (intent === 'IMAGE_REFERENCE_SEARCH') {
      const imageClarifications: string[] = [];
      if (!detectedCommodity) {
        imageClarifications.push(
          'Jenis komoditas perkebunan apa yang ingin Anda lihat gambar referensinya (mis. kelapa sawit, karet, kopi, kakao, teh, kelapa, tebu, atau jeruk)?',
        );
      }
      steps.push({
        id: 'step_search_reference_images',
        label: 'Mencari gambar referensi dari sumber ilmiah perkebunan',
        reason:
          'Mengambil gambar referensi nyata per komoditas (bukan analisis foto unggahan dan bukan gambar AI generatif) beserta sumber dan keterangannya.',
        suggestedTools: ['search_plantation_images'],
        required: true,
      });
      if (asksHealth) {
        steps.push({
          id: 'step_knowledge_context',
          label: 'Mengambil penjelasan agronomi sesuai komoditas',
          reason: 'Menjelaskan ciri visual yang tampak pada gambar referensi serta keterbatasan cakupan komoditas bila belum terkurasi.',
          suggestedTools: ['retrieve_agricultural_knowledge'],
          required: false,
        });
      }
      const plan: AgentExecutionPlan = {
        traceId,
        intent,
        complexity: steps.length >= 2 ? 'MULTI_STEP' : 'SIMPLE',
        knownContext,
        informationNeeds: ['Gambar referensi terverifikasi sesuai komoditas perkebunan'],
        steps,
        clarificationCandidates: imageClarifications,
        detectedCommodity: detectedCommodity?.code ?? null,
        requiresHumanApprovalNotice: false,
        requestsReferences: asksReferences,
        createdAt: new Date().toISOString(),
      };
      this.logger.log(
        `[AGENT-PLAN trace=${traceId}] intent=${intent} commodity=${detectedCommodity?.code ?? 'UNSPECIFIED'} complexity=${plan.complexity} steps=${steps.length} known=${knownContext.length} clarifications=${imageClarifications.length}`,
      );
      return plan;
    }

    // 1. Data Kebun / Blok diprioritaskan PERTAMA untuk DRAFT_PLANNING
    //    agar blockId nyata dari Firestore selalu diambil/diverifikasi sebelum membuat draft.
    if (asksDraft) {
      steps.push({
        id: 'step_orchard_block',
        label: 'Mengidentifikasi kebun dan blok terkait',
        reason:
          'Memastikan blockId UUID nyata milik pengelola diambil dan diverifikasi dari database sebelum menyusun draft.',
        suggestedTools: hasBlockInContext
          ? ['get_block_data']
          : ['get_orchard_data', 'get_block_data'],
        required: true,
      });
      informationNeeds.push('Data kebun/blok (blockId UUID, komoditas, jumlah pohon, usia)');
    }

    // 2. Foto / Riwayat Deteksi: HANYA bila ada foto baru, diminta riwayat deteksi,
    //    merujuk foto sebelumnya, atau evaluasi kebun menyeluruh.
    if (
      asksPhotoOrDetectionHistory ||
      usesPriorPhotoContext ||
      isBroadFarmAssessment
    ) {
      steps.push({
        id:
          params.hasAttachedPhoto || usesPriorPhotoContext
            ? 'step_photo_context'
            : 'step_recent_detections',
        label: params.hasAttachedPhoto
          ? 'Menganalisis foto tanaman yang dilampirkan'
          : usesPriorPhotoContext
            ? 'Meninjau hasil analisis foto tanaman sebelumnya'
            : 'Memeriksa riwayat pemeriksaan foto tanaman',
        reason: params.hasAttachedPhoto
          ? 'Mengamati gejala visual awal dari foto tanaman yang dikirim.'
          : usesPriorPhotoContext
            ? 'Menggunakan konteks foto dan indikasi visual yang sedang dibahas.'
            : 'Mengecek riwayat hasil pemeriksaan foto sesuai permintaan pengguna.',
        suggestedTools: params.hasAttachedPhoto
          ? ['analyze_plant_image']
          : ['get_recent_detections'],
        required: Boolean(params.hasAttachedPhoto),
      });
      informationNeeds.push('Indikasi visual awal tanaman dan keterbatasan analisis');
    }

    // 3. Data Kebun / Blok (untuk non-draft yang relevan dengan lahan/evaluasi luas)
    if (
      !asksDraft &&
      (asksOrchardData ||
        (isBroadFarmAssessment && (ctx?.activeBlockId || ctx?.activeOrchardId)))
    ) {
      steps.push({
        id: 'step_orchard_block',
        label: 'Mengidentifikasi kebun dan blok terkait',
        reason: 'Memastikan saran mengacu pada data kebun/blok nyata milik pengelola bila relevan.',
        suggestedTools: hasBlockInContext
          ? ['get_block_data']
          : ['get_orchard_data', 'get_block_data'],
        required: asksOrchardData,
      });
      informationNeeds.push('Data kebun/blok (komoditas, jumlah pohon, usia, catatan kondisi)');
    }

    // 3. Pengetahuan Agronomi: WAJIB untuk rekomendasi agronomi (penyiraman/irigasi,
    //    pemupukan, pengendalian hama, penyakit tanaman), gejala, koreksi agronomi,
    //    kombinasi cuaca+pemupukan/semprot, atau pemilihan/dosis pupuk.
    const isAgronomicRecommendation =
      (asksIrrigation && !isCorrection) ||
      asksHealth ||
      asksFertilizerChoice ||
      (asksAction && mentionsFertilizerOrPesticide) ||
      (asksWeather && mentionsFertilizerOrPesticide) ||
      isBroadFarmAssessment;
    const needsKnowledge =
      isAgronomicRecommendation ||
      isCorrection ||
      (asksDose && mentionsFertilizerOrPesticide) ||
      (asksAction && (usesPriorPhotoContext || !asksWeather));
    if (needsKnowledge) {
      steps.push({
        id: 'step_knowledge',
        label: 'Mencari referensi agronomi terverifikasi',
        reason:
          'Wajib menyelaraskan rekomendasi penyiraman, pemupukan, hama, atau penyakit dengan bukti agronomi resmi sebelum jawaban final.',
        suggestedTools: ['retrieve_agricultural_knowledge'],
        required: isAgronomicRecommendation,
      });
      informationNeeds.push('Referensi agronomi terkait gejala atau praktik perawatan');
    }

    // 4. Cuaca Real-Time: HANYA bila terkait cuaca/waktu kegiatan, draft jadwal, atau evaluasi menyeluruh.
    if (asksWeather || asksDraft || isBroadFarmAssessment) {
      steps.push({
        id: 'step_weather',
        label: 'Memeriksa kondisi cuaca terkini (BMKG / Open-Meteo)',
        reason: 'Menilai suhu, kelembapan, angin, dan curah hujan dari provider cuaca aktual sesuai ketersediaan lokasi/ADM4.',
        suggestedTools: ['get_weather_data'],
        required: asksWeather,
      });
      informationNeeds.push('Cuaca terkini berdasarkan kode ADM4 (BMKG) atau koordinat/GPS (Open-Meteo)');
    }

    // 5. Stok / Inventaris: HANYA bila menanyakan ketersediaan stok/bahan, membuat draft,
    //    koreksi terkait bahan, atau evaluasi kebun menyeluruh.
    if (asksStock || asksDraft || isCorrection || isBroadFarmAssessment) {
      steps.push({
        id: 'step_inventory',
        label: 'Memeriksa ketersediaan stok bahan',
        reason: 'Memastikan saran tidak bertentangan dengan stok pupuk atau pestisida yang tersedia.',
        suggestedTools: ['get_inventory_data'],
        required: asksStock,
      });
      informationNeeds.push('Stok pupuk/pestisida/bahan perawatan saat ini');
    }

    // 6. Aturan Dosis Terverifikasi: HANYA bila menanyakan dosis, pemilihan pupuk spesifik,
    //    membuat draft kerja, atau evaluasi kebun menyeluruh.
    if (asksDose || asksFertilizerChoice || asksDraft || isBroadFarmAssessment) {
      steps.push({
        id: 'step_dose_rules',
        label: 'Memeriksa aturan dosis terverifikasi',
        reason: 'Menghindari saran dosis yang tidak memiliki dasar aturan resmi terverifikasi.',
        suggestedTools: ['get_dose_rules'],
        required: asksDose,
      });
      informationNeeds.push('Aturan dosis terverifikasi (non-simulasi)');
    }

    // 6b. Aturan Pengairan & Pemupukan (Firestore care_rules)
    if (asksIrrigationOrCareRules) {
      steps.push({
        id: 'step_care_rules',
        label: 'Memeriksa aturan pengairan dan pemupukan kebun',
        reason: 'Mengambil aturan perawatan berbasis tanaman, kondisi cuaca, dan fase pertumbuhan.',
        suggestedTools: ['get_care_rules'],
        required: true,
      });
      informationNeeds.push('Aturan pengairan/pemupukan dari care_rules');
    }

    // 6c. Model Prediksi Penyakit Jeruk (LoRA)
    if (asksDiseaseModel) {
      steps.push({
        id: 'step_disease_prediction',
        label: 'Menyaring kandidat penyakit jeruk dengan model LoRA',
        reason: 'Menggabungkan cuaca aktual kebun dan gejala pengguna untuk kandidat yang perlu dikonfirmasi.',
        suggestedTools: ['prediksi_penyakit'],
        required: false,
      });
      informationNeeds.push('Kandidat penyakit jeruk beserta sumber dan pertanyaan konfirmasi');
    }

    // 6d. Pencatatan Riwayat Rekomendasi Awal / Akhir
    if (asksSaveRecommendationHistory && !isCorrection) {
      steps.push({
        id: 'step_save_recommendation',
        label: 'Menyimpan rekomendasi awal ke riwayat',
        reason: 'Mencatat konteks cuaca, aturan, dan rekomendasi awal sebelum konfirmasi pengguna.',
        suggestedTools: ['save_recommendation'],
        required: false,
      });
    }

    // 7. Status Persetujuan / Pengajuan Persetujuan (tanpa menyetujui/menolak otomatis)
    if (asksApproval) {
      steps.push({
        id: 'step_approval_status',
        label: asksApprovalSubmit
          ? 'Mengajukan draft untuk ditinjau pengelola'
          : 'Memeriksa status persetujuan rencana kerja',
        reason: asksApprovalDecision
          ? 'AI tidak boleh menyetujui/menolak/membatalkan persetujuan secara otomatis; AI hanya memeriksa status dan mengarahkan pengguna ke tindakan persetujuan manusia.'
          : asksApprovalSubmit
            ? 'AI boleh mengajukan draft (DRAFT → PENDING_APPROVAL), tetapi keputusan persetujuan akhir tetap di tangan pengelola kebun.'
            : 'Mengetahui apakah draft sudah disetujui, diubah, atau ditolak oleh pengelola.',
        suggestedTools: asksApprovalSubmit
          ? ['get_work_schedule', 'submit_for_approval', 'get_approval_status']
          : ['get_approval_status', 'get_work_schedule'],
        required: true,
      });
      informationNeeds.push('Status persetujuan dan jadwal pekerjaan');
      if (asksApprovalDecision) {
        clarificationCandidates.push(
          'Persetujuan, penolakan, atau pembatalan persetujuan hanya dapat dilakukan langsung oleh pengelola kebun melalui menu Persetujuan/Approval.',
        );
      }
    }

    // 8. Sintesis Draft / Penyesuaian Koreksi
    //    create_draft_work_plan HANYA direncanakan jika informasi blockId sudah tersedia di konteks.
    if (asksDraft && hasBlockInContext) {
      steps.push({
        id: 'step_draft_synthesis',
        label: 'Menyusun dan menyimpan usulan draft rencana pekerjaan',
        reason:
          'Rencana hanya disimpan sebagai DRAFT melalui create_draft_work_plan untuk ditinjau dan disetujui pengelola kebun.',
        suggestedTools: ['create_draft_work_plan'],
        required: false,
      });
    } else if (isCorrection) {
      const hasActiveDrafts = Boolean(ctx?.activeDrafts && ctx.activeDrafts.length > 0);
      steps.push({
        id: 'step_draft_synthesis',
        label: hasActiveDrafts
          ? 'Meninjau ulang dan memperbarui draft serta rekomendasi berdasarkan koreksi pengelola'
          : 'Menyesuaikan rekomendasi berdasarkan masukan pengelola',
        reason: hasActiveDrafts
          ? 'Memperbarui draft yang sama melalui update_draft_work_plan (status kembali DRAFT) tanpa membuat duplikat, serta memperbarui riwayat rekomendasi bila ada sesi menunggu konfirmasi.'
          : 'Rencana hanya disimpan sebagai DRAFT untuk ditinjau dan disetujui pengelola kebun; riwayat rekomendasi diperbarui bila ada sesi menunggu konfirmasi.',
        suggestedTools: hasActiveDrafts
          ? ['get_work_schedule', 'update_draft_work_plan', 'finalize_recommendation']
          : ['get_work_schedule', 'finalize_recommendation'],
        required: false,
      });
    }

    // Klarifikasi bila draft belum memiliki blockId aktif di konteks, atau evaluasi kebun luas tanpa foto
    if (asksDraft && !hasBlockInContext) {
      clarificationCandidates.push(
        'Blok kebun mana yang ingin digunakan untuk menyimpan draft rencana pekerjaan?',
      );
    }
    if (
      (asksHealth || isBroadFarmAssessment) &&
      !detectedCommodity &&
      !ctx?.activeBlockId &&
      !ctx?.activeOrchardId
    ) {
      clarificationCandidates.push(
        'Jenis komoditas perkebunan apa yang sedang diamati (mis. kelapa sawit, karet, kopi, kakao, teh, kelapa, tebu, atau jeruk)?',
      );
    }
    if (
      (asksHealth || isBroadFarmAssessment) &&
      !ctx?.lastPhotoReference &&
      !params.hasAttachedPhoto
    ) {
      clarificationCandidates.push(
        'Apakah Anda ingin melampirkan foto daun/buah terbaru agar indikasi awal lebih tepat?',
      );
    }

    const complexity = steps.length >= 2 ? 'MULTI_STEP' : 'SIMPLE';
    const requiresHumanApprovalNotice =
      asksDraft ||
      asksApprovalDecision ||
      asksDose ||
      asksFertilizerChoice ||
      isCorrection ||
      isBroadFarmAssessment;

    const plan: AgentExecutionPlan = {
      traceId,
      intent,
      complexity,
      knownContext,
      informationNeeds,
      steps,
      clarificationCandidates,
      detectedCommodity: detectedCommodity?.code ?? null,
      requiresHumanApprovalNotice,
      requestsReferences: asksReferences,
      createdAt: new Date().toISOString(),
    };

    // Internal structured trace logging (tidak dikirim sebagai noise teknis ke UI pengguna)
    this.logger.log(
      `[AGENT-PLAN trace=${traceId}] intent=${intent} complexity=${complexity} steps=${steps.length} known=${knownContext.length} clarifications=${clarificationCandidates.length}`,
    );
    for (const step of steps) {
      this.logger.debug(
        `  - [trace=${traceId}] ${step.id}: ${step.label} (tools: ${step.suggestedTools.join(', ')})`,
      );
    }

    return plan;
  }

  /**
   * Menghasilkan label progres ramah pengguna dalam Bahasa Indonesia.
   */
  toFriendlyProgressLabels(plan: AgentExecutionPlan): string[] {
    const labels = ['Memahami pertanyaan Anda'];
    for (const step of plan.steps) {
      labels.push(step.label);
    }
    labels.push('Menyusun jawaban dan saran');
    return Array.from(new Set(labels));
  }
}

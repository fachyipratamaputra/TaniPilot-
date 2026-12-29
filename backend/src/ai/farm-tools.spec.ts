import { FarmToolsService } from './farm-tools.service';
import type { RegisteredToolDefinition } from './tools/tool-registry.types';

const ORCHARD_ID = '11111111-1111-4111-8111-111111111111';
const BLOCK_ID = '22222222-2222-4222-8222-222222222222';

function createMocks() {
  const registered = new Map<string, RegisteredToolDefinition>();
  const registry = {
    registerTool: jest.fn((def: RegisteredToolDefinition) => {
      registered.set(def.name, def);
    }),
  };
  const data = {
    getOrchard: jest.fn().mockResolvedValue({
      id: ORCHARD_ID,
      primaryCrop: 'CITRUS',
    }),
    listCareRules: jest.fn().mockResolvedValue([
      {
        id: 'rule-1',
        sourceUrl: 'https://example.org/care-rule',
        isSimulation: true,
      },
    ]),
    startRecommendation: jest.fn().mockResolvedValue({
      session: { id: 's1', status: 'WAITING_FEEDBACK' },
      replayed: false,
    }),
    listRecommendations: jest.fn().mockResolvedValue([
      { id: 's1', orchardId: ORCHARD_ID, status: 'WAITING_FEEDBACK', feedback: null },
    ]),
    getRecommendation: jest.fn().mockResolvedValue({
      id: 's-exact',
      orchardId: ORCHARD_ID,
      status: 'WAITING_FEEDBACK',
      feedback: null,
    }),
    submitRecommendationFeedback: jest.fn().mockResolvedValue({
      session: { id: 's1', status: 'FEEDBACK_RECEIVED' },
      replayed: false,
    }),
    reassessRecommendation: jest.fn().mockResolvedValue({
      session: {
        id: 's1',
        status: 'COMPLETED',
        feedback: { type: 'CONFIRM', note: 'benar' },
      },
      replayed: false,
    }),
  };
  const weather = {
    getForecastForOwner: jest.fn().mockResolvedValue({
      available: true,
      source: 'open-meteo',
      fetchedAt: '2026-12-29T07:00:00.000Z',
      current: { temperatureC: 27, relativeHumidityPct: 92 },
    }),
  };
  const service = new FarmToolsService(
    registry as never,
    data as never,
    weather as never,
  );
  return { registered, registry, data, weather, service };
}

describe('FarmToolsService', () => {
  afterEach(() => {
    delete process.env.TANIPILOT_MODEL_URL;
    delete process.env.TANIPILOT_MODEL_TOKEN;
    jest.restoreAllMocks();
  });

  it('mendaftarkan 4 tool lengkap beserta validator saat onModuleInit', () => {
    const { registered, service } = createMocks();
    service.onModuleInit();

    expect([...registered.keys()].sort()).toEqual([
      'finalize_recommendation',
      'get_care_rules',
      'prediksi_penyakit',
      'save_recommendation',
    ]);

    const predictDef = registered.get('prediksi_penyakit')!;
    expect(predictDef.safetyLevel).toBe('READ_ONLY');
    expect(predictDef.validate!({ orchardId: 'not-a-uuid' }).ok).toBe(false);
    expect(
      predictDef.validate!({
        orchardId: ORCHARD_ID,
        gejala: 'x'.repeat(241),
      }).ok,
    ).toBe(false);
    expect(
      predictDef.validate!({
        orchardId: ORCHARD_ID,
        gejala: 'bercak gelap',
        fase: 'vegetatif',
      }),
    ).toEqual({
      ok: true,
      normalizedArgs: {
        orchardId: ORCHARD_ID,
        blockId: undefined,
        gejala: 'bercak gelap',
        fase: 'vegetatif',
      },
    });

    const finalizeDef = registered.get('finalize_recommendation')!;
    expect(finalizeDef.safetyLevel).toBe('WRITE_DATA');
    expect(
      finalizeDef.validate!({
        orchardId: ORCHARD_ID,
        type: 'INVALID',
        userNote: 'ok',
        summary: 'ringkasan',
      }).ok,
    ).toBe(false);
  });

  it('mengambil aturan perawatan dari koleksi care_rules dengan filter opsional', async () => {
    const { data, service } = createMocks();
    const res = await service.careRules('owner-1', {
      orchardId: ORCHARD_ID,
      type: 'IRRIGATION',
      weatherCondition: 'RAIN_EXPECTED',
      growthPhase: 'INVALID_IGNORED',
    });

    expect(data.listCareRules).toHaveBeenCalledWith('owner-1', {
      cropType: 'CITRUS',
      type: 'IRRIGATION',
      weatherCondition: 'RAIN_EXPECTED',
    });
    expect(res.query).toEqual({
      collection: 'care_rules',
      cropType: 'CITRUS',
      type: 'IRRIGATION',
      weatherCondition: 'RAIN_EXPECTED',
    });
    expect(res.count).toBe(1);
  });

  it('jujur bila model belum diatur, tanaman non-jeruk, atau cuaca kosong', async () => {
    const { data, weather, service } = createMocks();
    await expect(
      service.predict('owner-1', { orchardId: ORCHARD_ID }),
    ).rejects.toThrow('belum tersedia');

    process.env.TANIPILOT_MODEL_URL = 'http://model.test';
    data.getOrchard.mockResolvedValueOnce({
      id: ORCHARD_ID,
      primaryCrop: 'MANGO',
    });
    await expect(
      service.predict('owner-1', { orchardId: ORCHARD_ID }),
    ).rejects.toThrow('hanya untuk tanaman jeruk');

    weather.getForecastForOwner.mockResolvedValueOnce({
      available: false,
      current: null,
    });
    await expect(
      service.predict('owner-1', { orchardId: ORCHARD_ID }),
    ).rejects.toThrow('suhu atau kelembapan');
  });

  it('mengirim cuaca asli dan token ke model tanpa membocorkan token di output', async () => {
    const { service } = createMocks();
    process.env.TANIPILOT_MODEL_URL = 'http://model.test';
    process.env.TANIPILOT_MODEL_TOKEN = 'secret-token';
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          status: 'perlu_konfirmasi',
          kandidat: [{ id: 'greasy_spot', url: 'https://gd.eppo.int/taxon/MYCOCI' }],
        }),
      ),
    );

    const out = await service.predict('owner-1', {
      orchardId: ORCHARD_ID,
      gejala: 'bercak gelap',
      fase: 'vegetatif',
    });

    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe('http://model.test/v1/prediksi-penyakit');
    expect((init?.headers as Record<string, string>).authorization).toBe(
      'Bearer secret-token',
    );
    expect(JSON.parse(init?.body as string)).toEqual({
      tanaman: 'jeruk',
      suhu_c: 27,
      kelembapan_pct: 92,
      musim: 'tidak diketahui',
      fase: 'vegetatif',
      gejala: 'bercak gelap',
      malam_hangat_lembap_berulang: false,
    });
    expect(out.request).toEqual({
      method: 'POST',
      path: '/v1/prediksi-penyakit',
      input: {
        tanaman: 'jeruk',
        suhu_c: 27,
        kelembapan_pct: 92,
        musim: 'tidak diketahui',
        fase: 'vegetatif',
        gejala: 'bercak gelap',
        malam_hangat_lembap_berulang: false,
      },
    });
    expect(JSON.stringify(out)).not.toContain('secret-token');
  });

  it('menolak respons HTTP error atau format jawaban model tidak valid', async () => {
    const { service } = createMocks();
    process.env.TANIPILOT_MODEL_URL = 'http://model.test';
    jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(new Response('fail', { status: 503 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true })));

    await expect(
      service.predict('owner-1', { orchardId: ORCHARD_ID }),
    ).rejects.toThrow('HTTP 503');
    await expect(
      service.predict('owner-1', { orchardId: ORCHARD_ID }),
    ).rejects.toThrow('Format jawaban model tidak dikenali');
  });

  it('saveRecommendation memakai ulang cuaca sekali dan mencatat error model secara jujur', async () => {
    const { data, weather, service } = createMocks();
    process.env.TANIPILOT_MODEL_URL = 'http://model.test';
    jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            status: 'perlu_konfirmasi',
            kandidat: [{ id: 'greasy_spot' }],
          }),
        ),
      )
      .mockResolvedValueOnce(new Response('down', { status: 500 }));

    const okRes = await service.saveRecommendation('owner-1', {
      orchardId: ORCHARD_ID,
      blockId: BLOCK_ID,
      requestId: 'req-1',
      summary: 'Ringkasan awal',
      gejala: 'bintil hitam',
    });

    expect(weather.getForecastForOwner).toHaveBeenCalledTimes(1);
    expect(weather.getForecastForOwner).toHaveBeenCalledWith('owner-1', {
      orchardId: ORCHARD_ID,
      blockId: BLOCK_ID,
    });
    expect(okRes).toMatchObject({
      sessionId: 's1',
      status: 'WAITING_FEEDBACK',
      requestId: 'req-1',
      diseasePredictionStatus: 'ok',
      referenceIds: [
        'citrus-greasy-spot-eppo',
        'https://example.org/care-rule',
      ],
    });
    expect(data.startRecommendation).toHaveBeenCalledWith(
      'owner-1',
      expect.objectContaining({
        requestId: 'req-1',
        orchardId: ORCHARD_ID,
        blockId: BLOCK_ID,
        isSimulation: true,
      }),
    );

    const errRes = await service.saveRecommendation('owner-1', {
      orchardId: ORCHARD_ID,
      summary: 'Ringkasan saat model mati',
    });
    expect(errRes.diseasePredictionStatus).toBe('error');
    expect(errRes.diseasePredictionError).toContain('HTTP 500');
  });

  it('saveRecommendation tetap berjalan saat cuaca tidak tersedia', async () => {
    const { data, weather, service } = createMocks();
    weather.getForecastForOwner.mockResolvedValueOnce({
      available: false,
      source: 'open-meteo',
      fetchedAt: '2026-12-29T07:00:00.000Z',
      current: null,
    });
    process.env.TANIPILOT_MODEL_URL = 'http://model.test';
    const fetchMock = jest.spyOn(global, 'fetch');

    const res = await service.saveRecommendation('owner-1', {
      orchardId: ORCHARD_ID,
      summary: 'Tanpa koordinat cuaca',
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(res.diseasePredictionStatus).toBe('skipped');
    expect(data.startRecommendation).toHaveBeenCalledWith(
      'owner-1',
      expect.objectContaining({
        context: expect.not.objectContaining({ weather: expect.anything() }),
      }),
    );
  });

  it('finalizeRecommendation mewajibkan balasan, mendukung sessionId tepat, dan tidak menimpa feedback existing', async () => {
    const { data, service } = createMocks();

    await expect(
      service.finalizeRecommendation('owner-1', {
        orchardId: ORCHARD_ID,
        type: 'CONFIRM',
        summary: 'x',
      }),
    ).rejects.toThrow('Balasan pengguna');

    const normal = await service.finalizeRecommendation('owner-1', {
      orchardId: ORCHARD_ID,
      type: 'CONFIRM',
      userNote: 'benar',
      summary: 'akhir',
    });
    expect(normal).toEqual({
      sessionId: 's1',
      status: 'COMPLETED',
      replayed: false,
      feedbackType: 'CONFIRM',
    });
    expect(data.submitRecommendationFeedback).toHaveBeenCalledTimes(1);

    // Feedback sudah diterima sebelumnya lewat POST /recommendations/:id/feedback
    data.submitRecommendationFeedback.mockClear();
    data.getRecommendation.mockResolvedValueOnce({
      id: 's-received',
      orchardId: ORCHARD_ID,
      status: 'FEEDBACK_RECEIVED',
      feedback: { feedbackId: 'fb-api', type: 'CORRECTION', note: 'mendung' },
    });
    data.reassessRecommendation.mockResolvedValueOnce({
      session: {
        id: 's-received',
        status: 'COMPLETED',
        feedback: { feedbackId: 'fb-api', type: 'CORRECTION', note: 'mendung' },
      },
      replayed: false,
    });

    const withExistingFeedback = await service.finalizeRecommendation(
      'owner-1',
      {
        orchardId: ORCHARD_ID,
        sessionId: 's-received',
        type: 'CORRECTION',
        userNote: 'mendung',
        summary: 'akhir disesuaikan',
      },
    );
    expect(data.submitRecommendationFeedback).not.toHaveBeenCalled();
    expect(withExistingFeedback).toEqual({
      sessionId: 's-received',
      status: 'COMPLETED',
      replayed: false,
      feedbackType: 'CORRECTION',
    });

    // sessionId milik kebun lain ditolak
    data.getRecommendation.mockResolvedValueOnce({
      id: 's-other',
      orchardId: '99999999-9999-4999-8999-999999999999',
      status: 'WAITING_FEEDBACK',
      feedback: null,
    });
    await expect(
      service.finalizeRecommendation('owner-1', {
        orchardId: ORCHARD_ID,
        sessionId: 's-other',
        type: 'CONFIRM',
        userNote: 'ok',
        summary: 'x',
      }),
    ).rejects.toThrow('tidak berada di kebun tersebut');
  });
});

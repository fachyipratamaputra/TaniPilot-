import { BadRequestException } from '@nestjs/common';
import { WeatherReverseGeocodeService } from './weather-reverse-geocode.service';

describe('WeatherReverseGeocodeService', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('resolves Indonesian administrative area without fabricating ADM4 code', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        display_name: 'Sumbersekar, Dau, Kabupaten Malang, Jawa Timur, Indonesia',
        address: {
          village: 'Sumbersekar',
          district: 'Dau',
          county: 'Kabupaten Malang',
          state: 'Jawa Timur',
          country: 'Indonesia',
        },
      }),
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const service = new WeatherReverseGeocodeService();
    const res = await service.reverseGeocode(-7.9123, 112.5678);

    expect(res.resolved).toBe(true);
    expect(res.village).toBe('Sumbersekar');
    expect(res.district).toBe('Dau');
    expect(res.city).toBe('Kabupaten Malang');
    expect(res.province).toBe('Jawa Timur');
    expect(res.label).toBe('Dau, Kabupaten Malang, Jawa Timur');
    expect(res.adm4Code).toBeNull();
    expect(res.cached).toBe(false);

    // Permintaan kedua di sekitar lokasi yang sama harus mengambil dari cache
    const cachedRes = await service.reverseGeocode(-7.9124, 112.5677);
    expect(cachedRes.cached).toBe(true);
    expect(cachedRes.label).toBe('Dau, Kabupaten Malang, Jawa Timur');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('returns unresolved result gracefully on provider error without fabricating names', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 503,
    }) as unknown as typeof fetch;

    const service = new WeatherReverseGeocodeService();
    const res = await service.reverseGeocode(-6.88, 109.67);

    expect(res.resolved).toBe(false);
    expect(res.label).toBeNull();
    expect(res.adm4Code).toBeNull();
    expect(res.source).toBe('none');
  });

  it('rejects out-of-range coordinates with BadRequestException', async () => {
    const service = new WeatherReverseGeocodeService();
    await expect(service.reverseGeocode(120, 112)).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.reverseGeocode(-7, 250)).rejects.toBeInstanceOf(BadRequestException);
  });
});

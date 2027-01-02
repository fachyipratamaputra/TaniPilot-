import {
  BadRequestException,
  Controller,
  Get,
  ParseBoolPipe,
  ParseFloatPipe,
  ParseUUIDPipe,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/current-user.decorator';
import { AuthenticatedUser, SupabaseAuthGuard } from '../common/supabase-auth.guard';
import { WeatherReverseGeocodeService } from './weather-reverse-geocode.service';
import { WeatherService } from './weather.service';
import { parseWeatherProviderMode } from './weather.types';

@ApiTags('Weather')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard)
@Controller('weather')
export class WeatherController {
  constructor(
    private readonly weatherService: WeatherService,
    private readonly reverseGeocodeService: WeatherReverseGeocodeService,
  ) {}

  @Get('providers')
  @ApiOperation({ summary: 'Daftar provider cuaca yang terdaftar dan mode default backend' })
  getProviders() {
    return this.weatherService.getProviderCatalog();
  }

  @Get('reverse-geocode')
  @ApiQuery({ name: 'latitude', required: true, type: Number })
  @ApiQuery({ name: 'longitude', required: true, type: Number })
  @ApiOperation({
    summary:
      'Identifikasi nama wilayah (desa/kecamatan/kota/provinsi) dari koordinat GPS tanpa mengarang kode ADM4 BMKG',
  })
  reverseGeocode(
    @Query('latitude', new ParseFloatPipe()) latitude: number,
    @Query('longitude', new ParseFloatPipe()) longitude: number,
  ) {
    return this.reverseGeocodeService.reverseGeocode(latitude, longitude);
  }

  @Get('forecast')
  @ApiQuery({ name: 'latitude', required: false, type: Number })
  @ApiQuery({ name: 'longitude', required: false, type: Number })
  @ApiQuery({
    name: 'adm4Code',
    required: false,
    type: String,
    description: 'Kode wilayah desa/kelurahan ADM4 Kemendagri untuk BMKG (contoh: 31.71.01.1001).',
  })
  @ApiQuery({
    name: 'provider',
    required: false,
    enum: ['open-meteo', 'bmkg', 'auto'],
    description: 'Pemilihan provider cuaca. Kosongkan untuk mengikuti konfigurasi default server.',
  })
  @ApiQuery({
    name: 'fallback',
    required: false,
    type: Boolean,
    description: 'Izinkan fallback ke provider alternatif jika provider utama gagal atau tidak mendukung lokasi.',
  })
  @ApiQuery({
    name: 'compare',
    required: false,
    type: Boolean,
    description: 'Jika true, ambil data dari BMKG dan Open-Meteo secara terpisah untuk perbandingan.',
  })
  @ApiQuery({ name: 'locationLabel', required: false, type: String })
  @ApiQuery({ name: 'locationSource', required: false, enum: ['device_gps', 'profile_location', 'manual'] })
  @ApiQuery({ name: 'orchardId', required: false, type: String })
  @ApiQuery({ name: 'blockId', required: false, type: String })
  @ApiOperation({
    summary:
      'Ambil cuaca terkini & prakiraan multi-provider (BMKG / Open-Meteo / AUTO) berdasarkan lokasi GPS, profil, atau kebun/blok yang dipilih',
  })
  getForecast(
    @CurrentUser() user: AuthenticatedUser,
    @Query('latitude', new ParseFloatPipe({ optional: true })) latitude?: number,
    @Query('longitude', new ParseFloatPipe({ optional: true })) longitude?: number,
    @Query('adm4Code') adm4Code?: string,
    @Query('provider') provider?: string,
    @Query('fallback', new ParseBoolPipe({ optional: true })) fallback?: boolean,
    @Query('compare', new ParseBoolPipe({ optional: true })) compare?: boolean,
    @Query('locationLabel') locationLabel?: string,
    @Query('locationSource') locationSource?: string,
    @Query('orchardId', new ParseUUIDPipe({ optional: true })) orchardId?: string,
    @Query('blockId', new ParseUUIDPipe({ optional: true })) blockId?: string,
  ) {
    const validSource =
      locationSource === 'device_gps' ||
      locationSource === 'profile_location' ||
      locationSource === 'manual'
        ? locationSource
        : undefined;

    let parsedProvider = undefined;
    if (provider !== undefined && provider.trim() !== '') {
      parsedProvider = parseWeatherProviderMode(provider);
      if (!parsedProvider) {
        throw new BadRequestException(
          'Parameter provider tidak valid. Gunakan open-meteo, bmkg, atau auto.',
        );
      }
    }

    return this.weatherService.getForecastForOwner(user.id, {
      latitude,
      longitude,
      adm4Code,
      provider: parsedProvider,
      fallback,
      compareProviders: compare,
      locationLabel,
      locationSource: validSource,
      orchardId,
      blockId,
    });
  }
}

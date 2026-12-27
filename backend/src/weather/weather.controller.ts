import { Controller, Get, ParseFloatPipe, ParseUUIDPipe, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/current-user.decorator';
import { AuthenticatedUser, SupabaseAuthGuard } from '../common/supabase-auth.guard';
import { WeatherService } from './weather.service';

@ApiTags('Weather')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard)
@Controller('weather')
export class WeatherController {
  constructor(private readonly weatherService: WeatherService) {}

  @Get('forecast')
  @ApiQuery({ name: 'latitude', required: false, type: Number })
  @ApiQuery({ name: 'longitude', required: false, type: Number })
  @ApiQuery({ name: 'locationLabel', required: false, type: String })
  @ApiQuery({ name: 'locationSource', required: false, enum: ['device_gps', 'profile_location', 'manual'] })
  @ApiQuery({ name: 'orchardId', required: false, type: String })
  @ApiQuery({ name: 'blockId', required: false, type: String })
  @ApiOperation({
    summary:
      'Ambil cuaca terkini & prakiraan berdasarkan lokasi GPS Pengelola Kebun, lokasi profil, atau kebun/blok yang dipilih',
  })
  getForecast(
    @CurrentUser() user: AuthenticatedUser,
    @Query('latitude', new ParseFloatPipe({ optional: true })) latitude?: number,
    @Query('longitude', new ParseFloatPipe({ optional: true })) longitude?: number,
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

    return this.weatherService.getForecastForOwner(user.id, {
      latitude,
      longitude,
      locationLabel,
      locationSource: validSource,
      orchardId,
      blockId,
    });
  }
}

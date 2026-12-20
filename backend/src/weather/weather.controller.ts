import { Controller, Get, ParseUUIDPipe, Query, UseGuards } from '@nestjs/common';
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
  @ApiQuery({ name: 'orchardId', required: false, type: String })
  @ApiQuery({ name: 'blockId', required: false, type: String })
  @ApiOperation({
    summary:
      'Ambil prakiraan cuaca Open-Meteo berdasarkan koordinat kebun atau blok milik pengelola',
  })
  getForecast(
    @CurrentUser() user: AuthenticatedUser,
    @Query('orchardId', new ParseUUIDPipe({ optional: true })) orchardId?: string,
    @Query('blockId', new ParseUUIDPipe({ optional: true })) blockId?: string,
  ) {
    return this.weatherService.getForecastForOwner(user.id, { orchardId, blockId });
  }
}

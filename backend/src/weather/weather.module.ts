import { Module } from '@nestjs/common';
import { BmkgWeatherProvider } from './providers/bmkg.provider';
import { OpenMeteoWeatherProvider } from './providers/open-meteo.provider';
import { WeatherController } from './weather.controller';
import { WeatherService } from './weather.service';
import { WEATHER_PROVIDERS } from './weather.types';

@Module({
  controllers: [WeatherController],
  providers: [
    OpenMeteoWeatherProvider,
    BmkgWeatherProvider,
    {
      provide: WEATHER_PROVIDERS,
      useFactory: (openMeteo: OpenMeteoWeatherProvider, bmkg: BmkgWeatherProvider) => [
        openMeteo,
        bmkg,
      ],
      inject: [OpenMeteoWeatherProvider, BmkgWeatherProvider],
    },
    WeatherService,
  ],
  exports: [WeatherService, OpenMeteoWeatherProvider, BmkgWeatherProvider],
})
export class WeatherModule {}

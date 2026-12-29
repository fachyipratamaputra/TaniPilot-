import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { AppController } from './app.controller';
import { SupabaseService } from './common/supabase.service';
import { FirestoreService } from './database/firestore/firestore.service';
import { ActivityRepository } from './database/repositories/activity.repository';
import { FarmRepository } from './database/repositories/farm.repository';
import { InventoryRepository } from './database/repositories/inventory.repository';
import { WorkRepository } from './database/repositories/work.repository';
import { UsersService } from './users/users.service';
import { WeatherService } from './weather/weather.service';

describe('AppController', () => {
  let appController: AppController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [
        {
          provide: FirestoreService,
          useValue: {
            isConfigured: false,
            isConnected: () => false,
          },
        },
        { provide: FarmRepository, useValue: {} },
        { provide: InventoryRepository, useValue: {} },
        { provide: WorkRepository, useValue: {} },
        { provide: ActivityRepository, useValue: {} },
        {
          provide: SupabaseService,
          useValue: {
            getStatus: () => ({
              configured: false,
              hasServiceRole: false,
              storageBucket: 'plant-detections',
            }),
          },
        },
        {
          provide: ConfigService,
          useValue: {
            get: (key: string) => (key === 'GEMINI_MODEL' ? 'gemini-2.5-flash' : undefined),
          },
        },
        {
          provide: UsersService,
          useValue: {
            ensureProfile: jest.fn(),
          },
        },
        {
          provide: WeatherService,
          useValue: {
            getDefaultProviderMode: () => 'open-meteo',
            isFallbackEnabled: () => true,
            getProviderCatalog: () => ({
              defaultMode: 'open-meteo',
              fallbackEnabled: true,
              availableProviders: [
                { id: 'open-meteo', canonicalName: 'OPEN_METEO', displayName: 'Open-Meteo' },
                { id: 'bmkg', canonicalName: 'BMKG', displayName: 'BMKG' },
              ],
            }),
          },
        },
      ],
    }).compile();

    appController = module.get<AppController>(AppController);
  });

  it('returns honest health status in Stage 1 without fake DB connection', () => {
    const result = appController.getHealth();
    expect(result.status).toBe('ok');
    expect(result.service).toBe('tanipilot-backend');
    expect(result.integrations.database.configured).toBe(false);
    expect(result.integrations.database.connected).toBe(false);
    expect(result.integrations.weather.availableProviders).toEqual(['open-meteo', 'bmkg']);
  });

  it('returns clearly labeled simulation preview separated from operational data', () => {
    const preview = appController.getCitrusSimulationPreview();
    expect(preview.label).toBe('DATA SIMULASI');
    expect(preview.orchard.isSimulation).toBe(true);
    expect(preview.doseRuleSample.verificationStatus).toBe('SIMULATION_ONLY');
  });
});

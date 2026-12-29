import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import { CurrentUser } from './common/current-user.decorator';
import { CITRUS_SIMULATION_PREVIEW } from './common/simulation-data';
import { AuthenticatedUser, SupabaseAuthGuard } from './common/supabase-auth.guard';
import { SupabaseService } from './common/supabase.service';
import { FirestoreService } from './database/firestore/firestore.service';
import { ActivityRepository } from './database/repositories/activity.repository';
import { FarmRepository } from './database/repositories/farm.repository';
import { InventoryRepository } from './database/repositories/inventory.repository';
import { WorkRepository } from './database/repositories/work.repository';
import { WeatherService } from './weather/weather.service';

@ApiTags('System')
@Controller()
export class AppController {
  constructor(
    private readonly firestore: FirestoreService,
    private readonly farm: FarmRepository,
    private readonly inventory: InventoryRepository,
    private readonly work: WorkRepository,
    private readonly activity: ActivityRepository,
    private readonly supabase: SupabaseService,
    private readonly config: ConfigService,
    private readonly weather: WeatherService,
  ) {}

  @Get('health')
  @ApiOperation({ summary: 'Cek status layanan backend, database, Supabase, dan konfigurasi AI' })
  getHealth() {
    const supabaseStatus = this.supabase.getStatus();
    const geminiConfigured = Boolean(this.config.get<string>('GEMINI_API_KEY')?.trim());

    return {
      status: 'ok',
      service: 'tanipilot-backend',
      stage: 'TAHAP_3_GEMINI_AI_AGENT',
      timestamp: new Date().toISOString(),
      integrations: {
        database: {
          configured: this.firestore.isConfigured,
          connected: this.firestore.isConnected(),
        },
        supabase: supabaseStatus,
        auth: {
          provider: 'supabase',
          fallbackJwtEnabled: false,
          ready: supabaseStatus.configured,
        },
        gemini: {
          configured: geminiConfigured,
          model: this.config.get<string>('GEMINI_MODEL') ?? 'gemini-3.5-flash-lite',
        },
        weather: {
          provider: this.weather.getDefaultProviderMode(),
          fallbackEnabled: this.weather.isFallbackEnabled(),
          availableProviders: this.weather
            .getProviderCatalog()
            .availableProviders.map((p) => p.id),
        },
      },
    };
  }

  @Get('demo/citrus-simulation')
  @ApiOperation({ summary: 'Pratinjau DATA SIMULASI perkebunan jeruk (terpisah dari data operasional)' })
  getCitrusSimulationPreview() {
    return CITRUS_SIMULATION_PREVIEW;
  }

  @Get('dashboard/overview')
  @UseGuards(SupabaseAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Ringkasan dashboard aktual milik pengelola kebun' })
  async getDashboardOverview(@CurrentUser() user: AuthenticatedUser) {
    if (!this.firestore.isConfigured || !this.firestore.isConnected()) {
      return {
        dataSource: 'database_not_connected',
        connected: false,
        message:
          'Database Firestore belum terhubung. Konfigurasikan FIREBASE_PROJECT_ID dan kredensial backend untuk menampilkan data operasional aktual.',
        metrics: null,
      };
    }

    const [orchardCount, blockCount, items, pendingApprovalCount, activeScheduleCount, recentDetections, recentAuditLogs] =
      await Promise.all([
        this.farm.countOrchards(user.id),
        this.farm.countBlocks(user.id),
        this.inventory.listItems(user.id),
        this.work.countSchedules(user.id, ['DRAFT', 'PENDING_APPROVAL']),
        this.work.countSchedules(user.id, ['APPROVED']),
        this.activity.listDetections(user.id, { limit: 5 }),
        this.activity.listAuditLogs(user.id, 5),
      ]);

    const lowStockItems = items
      .filter((item) => item.currentStock <= item.minimumStock)
      .map(({ id, productName, currentStock, minimumStock, unit, category }) => ({
        id,
        productName,
        currentStock,
        minimumStock,
        unit,
        category,
      }));

    return {
      // Nilai dipertahankan demi kontrak tipe frontend; sumber sebenarnya Firestore.
      dataSource: 'postgresql',
      connected: true,
      metrics: {
        orchardCount,
        blockCount,
        inventoryCount: items.length,
        lowStockCount: lowStockItems.length,
        pendingApprovalCount,
        activeScheduleCount,
        lowStockItems,
        recentDetections,
        recentAuditLogs,
      },
    };
  }
}

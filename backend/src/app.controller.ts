import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import { CurrentUser } from './common/current-user.decorator';
import { CITRUS_SIMULATION_PREVIEW } from './common/simulation-data';
import { AuthenticatedUser, SupabaseAuthGuard } from './common/supabase-auth.guard';
import { SupabaseService } from './common/supabase.service';
import { PrismaService } from './database/prisma.service';

@ApiTags('System')
@Controller()
export class AppController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly supabase: SupabaseService,
    private readonly config: ConfigService,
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
          configured: this.prisma.isConfigured,
          connected: this.prisma.isConnected(),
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
          provider: this.config.get<string>('WEATHER_PROVIDER') ?? 'open-meteo',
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
  @ApiOperation({ summary: 'Ringkasan dashboard aktual milik pengelola kebun dari PostgreSQL' })
  async getDashboardOverview(@CurrentUser() user: AuthenticatedUser) {
    if (!this.prisma.isConfigured || !this.prisma.isConnected()) {
      return {
        dataSource: 'database_not_connected',
        connected: false,
        message:
          'Database PostgreSQL belum terhubung. Konfigurasikan DATABASE_URL dan jalankan migrasi pada Tahap 2 untuk menampilkan data operasional aktual.',
        metrics: null,
      };
    }

    const [orchardCount, blockCount, inventoryItems, pendingApprovalCount, activeScheduleCount, recentDetections, recentAuditLogs] =
      await Promise.all([
        this.prisma.orchard.count({ where: { ownerId: user.id, isSimulation: false } }),
        this.prisma.block.count({ where: { ownerId: user.id, isSimulation: false } }),
        this.prisma.inventoryItem.findMany({
          where: { ownerId: user.id, isSimulation: false },
          select: { id: true, productName: true, currentStock: true, minimumStock: true, unit: true, category: true },
        }),
        this.prisma.workSchedule.count({
          where: { ownerId: user.id, isSimulation: false, status: { in: ['DRAFT', 'PENDING_APPROVAL'] } },
        }),
        this.prisma.workSchedule.count({
          where: { ownerId: user.id, isSimulation: false, status: 'APPROVED' },
        }),
        this.prisma.detection.findMany({
          where: { ownerId: user.id, isSimulation: false },
          orderBy: { createdAt: 'desc' },
          take: 5,
        }),
        this.prisma.auditLog.findMany({
          where: { ownerId: user.id },
          orderBy: { createdAt: 'desc' },
          take: 5,
        }),
      ]);

    const lowStockItems = inventoryItems.filter((item) => item.currentStock <= item.minimumStock);

    return {
      dataSource: 'postgresql',
      connected: true,
      metrics: {
        orchardCount,
        blockCount,
        inventoryCount: inventoryItems.length,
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

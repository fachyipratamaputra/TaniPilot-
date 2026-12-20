import 'dotenv/config';
import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import { PrismaClient } from '../generated/prisma/client';

/**
 * PrismaService wraps Prisma 7 Client with @prisma/adapter-pg.
 * Supports booting locally in Stage 1 even before DATABASE_URL is configured.
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);
  private readonly pool: Pool | null;
  public readonly isConfigured: boolean;
  private connected = false;

  constructor() {
    const databaseUrl = process.env.DATABASE_URL?.trim();
    const isConfigured = Boolean(databaseUrl && databaseUrl.startsWith('postgres'));
    const pool = isConfigured ? new Pool({ connectionString: databaseUrl }) : null;
    const adapter = pool ? new PrismaPg(pool) : new PrismaPg(new Pool({ connectionString: 'postgresql://unconfigured:unconfigured@127.0.0.1:5432/tanipilot' }));

    super({ adapter });
    this.pool = pool;
    this.isConfigured = isConfigured;
  }

  async onModuleInit(): Promise<void> {
    if (!this.isConfigured) {
      this.logger.warn(
        'DATABASE_URL belum dikonfigurasi. Backend berjalan dalam mode fondasi lokal tanpa koneksi PostgreSQL.',
      );
      return;
    }

    try {
      await this.$connect();
      await this.$queryRaw`SELECT 1`;
      this.connected = true;
      this.logger.log('Terhubung ke PostgreSQL melalui Prisma 7.');
    } catch (error) {
      this.connected = false;
      this.logger.error(
        `Gagal terhubung ke PostgreSQL saat startup: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.connected) {
      await this.$disconnect();
    }
    if (this.pool) {
      await this.pool.end();
    }
  }

  isConnected(): boolean {
    return this.connected;
  }
}

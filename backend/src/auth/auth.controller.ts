import { Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { CurrentUser } from '../common/current-user.decorator';
import { AuthenticatedUser, SupabaseAuthGuard } from '../common/supabase-auth.guard';
import { UsersService } from '../users/users.service';
import { DemoAuthService } from './demo-auth.service';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly usersService: UsersService,
    private readonly demoAuthService: DemoAuthService,
  ) {}

  @Get('session')
  @UseGuards(SupabaseAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Validasi sesi JWT dan sinkronisasi UserProfile pengelola kebun' })
  async getSession(@CurrentUser() user: AuthenticatedUser) {
    const profile = await this.usersService.ensureProfile(user);
    return {
      authenticated: true,
      role: 'ORCHARD_MANAGER',
      isDemo: this.demoAuthService.isDemoUser(user),
      user,
      profile,
    };
  }

  @Get('demo/status')
  @ApiOperation({
    summary: 'Cek status kesiapan mode demo secara non-rahasia (tanpa email/password/token)',
  })
  getDemoStatus() {
    return this.demoAuthService.getDemoStatus();
  }

  @Post('demo')
  @ApiOperation({
    summary:
      'Buat sesi Supabase Auth untuk akun Demo resmi (kredensial disimpan hanya di server, default nonaktif)',
  })
  async startDemoSession(@Req() req: Request) {
    const forwarded = req.headers['x-forwarded-for'];
    const clientKey =
      (Array.isArray(forwarded) ? forwarded[0] : forwarded)?.split(',')[0]?.trim() ||
      req.ip ||
      'unknown';
    return this.demoAuthService.createDemoSession(clientKey);
  }

  @Post('demo/reset')
  @UseGuards(SupabaseAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Mulai ulang data demo (hanya menghapus data milik ownerId akun demo terverifikasi)',
  })
  async resetDemoData(@CurrentUser() user: AuthenticatedUser) {
    return this.demoAuthService.resetDemoData(user);
  }
}

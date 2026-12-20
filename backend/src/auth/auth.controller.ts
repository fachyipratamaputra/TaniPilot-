import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/current-user.decorator';
import { AuthenticatedUser, SupabaseAuthGuard } from '../common/supabase-auth.guard';
import { UsersService } from '../users/users.service';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly usersService: UsersService) {}

  @Get('session')
  @UseGuards(SupabaseAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Validasi sesi JWT dan sinkronisasi UserProfile pengelola kebun' })
  async getSession(@CurrentUser() user: AuthenticatedUser) {
    const profile = await this.usersService.ensureProfile(user);
    return {
      authenticated: true,
      role: 'ORCHARD_MANAGER',
      user,
      profile,
    };
  }
}

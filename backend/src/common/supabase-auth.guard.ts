import {
  CanActivate,
  ExecutionContext,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { Request } from 'express';
import { UsersService } from '../users/users.service';
import { SupabaseService } from './supabase.service';

export interface AuthenticatedUser {
  id: string;
  email: string;
  fullName?: string;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser;
}

@Injectable()
export class SupabaseAuthGuard implements CanActivate {
  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly usersService: UsersService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const authHeader = request.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('Token autentikasi Bearer tidak ditemukan.');
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      throw new UnauthorizedException('Token autentikasi Bearer kosong.');
    }

    const supabaseStatus = this.supabaseService.getStatus();
    if (!supabaseStatus.configured) {
      // Fail closed: never accept locally signed JWT_SECRET tokens for cloud-protected endpoints
      throw new ServiceUnavailableException(
        'Autentikasi Supabase belum dikonfigurasi di server backend. Lengkapi SUPABASE_URL dan SUPABASE_PUBLISHABLE_KEY (atau SUPABASE_SECRET_KEY) di backend/.env. Fallback JWT_SECRET lokal telah dinonaktifkan.',
      );
    }

    const verifiedUser = await this.supabaseService.verifyAccessToken(token);
    if (!verifiedUser || !verifiedUser.id || !verifiedUser.email) {
      throw new UnauthorizedException(
        'Token Supabase tidak valid, sudah kedaluwarsa, atau ditolak oleh Supabase Auth.',
      );
    }

    const resolvedUser: AuthenticatedUser = {
      id: verifiedUser.id,
      email: verifiedUser.email,
      fullName: verifiedUser.fullName,
    };

    await this.usersService.ensureProfile(resolvedUser);
    request.user = resolvedUser;

    return true;
  }
}

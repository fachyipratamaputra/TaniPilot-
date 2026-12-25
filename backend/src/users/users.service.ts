import { Injectable } from '@nestjs/common';
import { UsersRepository } from '../database/repositories/users.repository';
import { UpdateProfileDto } from './dto/update-profile.dto';

export interface SyncUserIdentity {
  id: string;
  email: string;
  fullName?: string;
}

@Injectable()
export class UsersService {
  constructor(private readonly users: UsersRepository) {}

  async ensureProfile(identity: SyncUserIdentity) {
    if (!this.users.isConnected) {
      return null;
    }

    const fallbackName =
      identity.fullName?.trim() || identity.email.split('@')[0] || 'Pengelola Kebun';

    return this.users.upsertFromIdentity({ ...identity, fallbackName });
  }

  getProfile(userId: string) {
    return this.users.getProfile(userId);
  }

  updateProfile(userId: string, dto: UpdateProfileDto) {
    return this.users.updateProfile(userId, {
      fullName: dto.fullName?.trim(),
      phone: dto.phone === undefined ? undefined : dto.phone.trim() || null,
      avatarUrl: dto.avatarUrl === undefined ? undefined : dto.avatarUrl.trim() || null,
      preferences: dto.preferences,
    });
  }
}

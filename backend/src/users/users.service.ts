import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../database/prisma.service';
import { UpdateProfileDto } from './dto/update-profile.dto';

export interface SyncUserIdentity {
  id: string;
  email: string;
  fullName?: string;
}

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async ensureProfile(identity: SyncUserIdentity) {
    if (!this.prisma.isConnected()) {
      return null;
    }

    const fallbackName =
      identity.fullName?.trim() || identity.email.split('@')[0] || 'Pengelola Kebun';

    return this.prisma.userProfile.upsert({
      where: { id: identity.id },
      update: {
        email: identity.email,
        ...(identity.fullName?.trim() ? { fullName: identity.fullName.trim() } : {}),
      },
      create: {
        id: identity.id,
        email: identity.email,
        fullName: fallbackName,
        role: 'ORCHARD_MANAGER',
      },
    });
  }

  async getProfile(userId: string) {
    const profile = await this.prisma.userProfile.findUnique({
      where: { id: userId },
    });
    if (!profile) {
      throw new NotFoundException('Profil pengelola kebun tidak ditemukan.');
    }
    return profile;
  }

  async updateProfile(userId: string, dto: UpdateProfileDto) {
    await this.getProfile(userId);
    return this.prisma.userProfile.update({
      where: { id: userId },
      data: {
        ...(dto.fullName !== undefined ? { fullName: dto.fullName.trim() } : {}),
        ...(dto.phone !== undefined ? { phone: dto.phone.trim() || null } : {}),
        ...(dto.avatarUrl !== undefined ? { avatarUrl: dto.avatarUrl.trim() || null } : {}),
        ...(dto.preferences !== undefined
          ? { preferences: dto.preferences as Prisma.InputJsonValue }
          : {}),
      },
    });
  }
}

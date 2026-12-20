import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { CreateBlockDto, UpdateBlockDto } from './dto/block.dto';

@Injectable()
export class BlocksService {
  constructor(private readonly prisma: PrismaService) {}

  private async assertOrchardOwned(ownerId: string, orchardId: string) {
    const orchard = await this.prisma.orchard.findUnique({
      where: { id: orchardId },
      select: { id: true, ownerId: true },
    });
    if (!orchard) {
      throw new NotFoundException('Kebun induk tidak ditemukan.');
    }
    if (orchard.ownerId !== ownerId) {
      throw new ForbiddenException('Anda tidak memiliki akses ke kebun ini.');
    }
  }

  async findAllByOwner(ownerId: string, orchardId?: string) {
    if (orchardId) {
      await this.assertOrchardOwned(ownerId, orchardId);
    }

    return this.prisma.block.findMany({
      where: {
        ownerId,
        isSimulation: false,
        ...(orchardId ? { orchardId } : {}),
      },
      include: {
        orchard: {
          select: { id: true, name: true, location: true, primaryCrop: true },
        },
      },
      orderBy: [{ orchardId: 'asc' }, { name: 'asc' }],
    });
  }

  async create(ownerId: string, dto: CreateBlockDto) {
    await this.assertOrchardOwned(ownerId, dto.orchardId);

    return this.prisma.block.create({
      data: {
        ownerId,
        orchardId: dto.orchardId,
        name: dto.name.trim(),
        areaHa: dto.areaHa,
        cropType: dto.cropType ?? 'CITRUS',
        plantCount: dto.plantCount,
        plantAgeMonths: dto.plantAgeMonths,
        plantedAt: dto.plantedAt ? new Date(dto.plantedAt) : undefined,
        latitude: dto.latitude,
        longitude: dto.longitude,
        conditionNotes: dto.conditionNotes?.trim() || null,
        isSimulation: false,
      },
      include: {
        orchard: {
          select: { id: true, name: true, location: true, primaryCrop: true },
        },
      },
    });
  }

  async findOneOwned(ownerId: string, id: string) {
    const block = await this.prisma.block.findUnique({
      where: { id },
      include: {
        orchard: {
          select: { id: true, name: true, location: true, primaryCrop: true },
        },
      },
    });

    if (!block) {
      throw new NotFoundException('Data blok tidak ditemukan.');
    }

    if (block.ownerId !== ownerId) {
      throw new ForbiddenException('Anda tidak memiliki akses ke blok ini.');
    }

    return block;
  }

  async update(ownerId: string, id: string, dto: UpdateBlockDto) {
    await this.findOneOwned(ownerId, id);
    if (dto.orchardId) {
      await this.assertOrchardOwned(ownerId, dto.orchardId);
    }

    return this.prisma.block.update({
      where: { id },
      data: {
        ...(dto.orchardId !== undefined ? { orchardId: dto.orchardId } : {}),
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.areaHa !== undefined ? { areaHa: dto.areaHa } : {}),
        ...(dto.cropType !== undefined ? { cropType: dto.cropType } : {}),
        ...(dto.plantCount !== undefined ? { plantCount: dto.plantCount } : {}),
        ...(dto.plantAgeMonths !== undefined ? { plantAgeMonths: dto.plantAgeMonths } : {}),
        ...(dto.plantedAt !== undefined ? { plantedAt: new Date(dto.plantedAt) } : {}),
        ...(dto.latitude !== undefined ? { latitude: dto.latitude } : {}),
        ...(dto.longitude !== undefined ? { longitude: dto.longitude } : {}),
        ...(dto.conditionNotes !== undefined
          ? { conditionNotes: dto.conditionNotes.trim() || null }
          : {}),
      },
      include: {
        orchard: {
          select: { id: true, name: true, location: true, primaryCrop: true },
        },
      },
    });
  }

  async remove(ownerId: string, id: string) {
    await this.findOneOwned(ownerId, id);
    await this.prisma.block.delete({ where: { id } });
    return { deleted: true, id };
  }
}

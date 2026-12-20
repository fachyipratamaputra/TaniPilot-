import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { CreateOrchardDto, UpdateOrchardDto } from './dto/orchard.dto';

@Injectable()
export class OrchardsService {
  constructor(private readonly prisma: PrismaService) {}

  async findAllByOwner(ownerId: string) {
    return this.prisma.orchard.findMany({
      where: { ownerId, isSimulation: false },
      include: {
        _count: {
          select: { blocks: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async create(ownerId: string, dto: CreateOrchardDto) {
    return this.prisma.orchard.create({
      data: {
        ownerId,
        name: dto.name.trim(),
        location: dto.location.trim(),
        latitude: dto.latitude,
        longitude: dto.longitude,
        totalAreaHa: dto.totalAreaHa,
        primaryCrop: dto.primaryCrop ?? 'CITRUS',
        conditionNotes: dto.conditionNotes?.trim() || null,
        isSimulation: false,
      },
      include: {
        _count: {
          select: { blocks: true },
        },
      },
    });
  }

  async findOneOwned(ownerId: string, id: string) {
    const orchard = await this.prisma.orchard.findUnique({
      where: { id },
      include: {
        blocks: {
          where: { isSimulation: false },
          orderBy: { name: 'asc' },
        },
        _count: {
          select: { blocks: true },
        },
      },
    });

    if (!orchard) {
      throw new NotFoundException('Data kebun tidak ditemukan.');
    }

    if (orchard.ownerId !== ownerId) {
      throw new ForbiddenException('Anda tidak memiliki akses ke kebun ini.');
    }

    return orchard;
  }

  async update(ownerId: string, id: string, dto: UpdateOrchardDto) {
    await this.findOneOwned(ownerId, id);

    return this.prisma.orchard.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.location !== undefined ? { location: dto.location.trim() } : {}),
        ...(dto.latitude !== undefined ? { latitude: dto.latitude } : {}),
        ...(dto.longitude !== undefined ? { longitude: dto.longitude } : {}),
        ...(dto.totalAreaHa !== undefined ? { totalAreaHa: dto.totalAreaHa } : {}),
        ...(dto.primaryCrop !== undefined ? { primaryCrop: dto.primaryCrop } : {}),
        ...(dto.conditionNotes !== undefined
          ? { conditionNotes: dto.conditionNotes.trim() || null }
          : {}),
      },
      include: {
        _count: {
          select: { blocks: true },
        },
      },
    });
  }

  async remove(ownerId: string, id: string) {
    await this.findOneOwned(ownerId, id);
    await this.prisma.orchard.delete({ where: { id } });
    return { deleted: true, id };
  }
}

import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CropType, VerificationStatus } from '../generated/prisma/client';
import { PrismaService } from '../database/prisma.service';
import { CreateDoseRuleDto, UpdateDoseRuleDto } from './dto/dose-rule.dto';

@Injectable()
export class DoseRulesService {
  constructor(private readonly prisma: PrismaService) {}

  async findAllByOwner(ownerId: string, targetCrop?: CropType, verifiedOnly?: boolean) {
    return this.prisma.doseRule.findMany({
      where: {
        ownerId,
        ...(targetCrop ? { targetCrop } : {}),
        ...(verifiedOnly
          ? { verificationStatus: VerificationStatus.VERIFIED, isSimulation: false }
          : {}),
      },
      orderBy: [{ verificationStatus: 'asc' }, { updatedAt: 'desc' }],
    });
  }

  async create(ownerId: string, dto: CreateDoseRuleDto) {
    const isSimulation = dto.isSimulation ?? false;
    let verificationStatus = dto.verificationStatus ?? VerificationStatus.PENDING_REVIEW;

    if (isSimulation) {
      if (verificationStatus === VerificationStatus.VERIFIED) {
        throw new BadRequestException(
          'Aturan dosis DATA SIMULASI tidak boleh berstatus VERIFIED.',
        );
      }
      verificationStatus = VerificationStatus.SIMULATION_ONLY;
    } else if (verificationStatus === VerificationStatus.SIMULATION_ONLY) {
      throw new BadRequestException(
        'Status SIMULATION_ONLY hanya berlaku untuk aturan dengan isSimulation = true.',
      );
    }

    return this.prisma.doseRule.create({
      data: {
        ownerId,
        targetCrop: dto.targetCrop,
        targetPestOrDisease: dto.targetPestOrDisease.trim(),
        productName: dto.productName.trim(),
        activeIngredient: dto.activeIngredient?.trim() || null,
        doseAmount: dto.doseAmount,
        doseUnit: dto.doseUnit.trim(),
        applicationMethod: dto.applicationMethod.trim(),
        sourceReference: dto.sourceReference.trim(),
        safetyNotes: dto.safetyNotes?.trim() || null,
        verificationStatus,
        isSimulation,
      },
    });
  }

  async findOneOwned(ownerId: string, id: string) {
    const rule = await this.prisma.doseRule.findUnique({ where: { id } });
    if (!rule) {
      throw new NotFoundException('Aturan dosis tidak ditemukan.');
    }
    if (rule.ownerId !== ownerId) {
      throw new ForbiddenException('Anda tidak memiliki akses ke aturan dosis ini.');
    }
    return rule;
  }

  async update(ownerId: string, id: string, dto: UpdateDoseRuleDto) {
    const existing = await this.findOneOwned(ownerId, id);
    const nextIsSimulation = dto.isSimulation ?? existing.isSimulation;
    let nextStatus = dto.verificationStatus ?? existing.verificationStatus;

    if (nextIsSimulation) {
      if (dto.verificationStatus === VerificationStatus.VERIFIED) {
        throw new BadRequestException(
          'Aturan dosis DATA SIMULASI tidak boleh diubah menjadi VERIFIED.',
        );
      }
      if (
        dto.verificationStatus !== undefined &&
        dto.verificationStatus !== VerificationStatus.SIMULATION_ONLY
      ) {
        throw new BadRequestException(
          'Aturan dosis DATA SIMULASI harus berstatus SIMULATION_ONLY.',
        );
      }
      nextStatus = VerificationStatus.SIMULATION_ONLY;
    } else if (dto.verificationStatus === VerificationStatus.SIMULATION_ONLY) {
      throw new BadRequestException(
        'Status SIMULATION_ONLY hanya berlaku untuk aturan dengan isSimulation = true.',
      );
    } else if (existing.isSimulation && dto.isSimulation === false && dto.verificationStatus === undefined) {
      nextStatus = VerificationStatus.PENDING_REVIEW;
    }

    return this.prisma.doseRule.update({
      where: { id },
      data: {
        ...(dto.targetCrop !== undefined ? { targetCrop: dto.targetCrop } : {}),
        ...(dto.targetPestOrDisease !== undefined
          ? { targetPestOrDisease: dto.targetPestOrDisease.trim() }
          : {}),
        ...(dto.productName !== undefined ? { productName: dto.productName.trim() } : {}),
        ...(dto.activeIngredient !== undefined
          ? { activeIngredient: dto.activeIngredient.trim() || null }
          : {}),
        ...(dto.doseAmount !== undefined ? { doseAmount: dto.doseAmount } : {}),
        ...(dto.doseUnit !== undefined ? { doseUnit: dto.doseUnit.trim() } : {}),
        ...(dto.applicationMethod !== undefined
          ? { applicationMethod: dto.applicationMethod.trim() }
          : {}),
        ...(dto.sourceReference !== undefined
          ? { sourceReference: dto.sourceReference.trim() }
          : {}),
        ...(dto.safetyNotes !== undefined
          ? { safetyNotes: dto.safetyNotes.trim() || null }
          : {}),
        verificationStatus: nextStatus,
        isSimulation: nextIsSimulation,
      },
    });
  }

  async remove(ownerId: string, id: string) {
    await this.findOneOwned(ownerId, id);
    await this.prisma.doseRule.delete({ where: { id } });
    return { deleted: true, id };
  }
}

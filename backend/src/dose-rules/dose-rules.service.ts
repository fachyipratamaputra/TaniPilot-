import { BadRequestException, Injectable } from '@nestjs/common';
import { CropType, VerificationStatus } from '../common/domain.enums';
import { DoseRulesRepository } from '../database/repositories/dose-rules.repository';
import { CreateDoseRuleDto, UpdateDoseRuleDto } from './dto/dose-rule.dto';

@Injectable()
export class DoseRulesService {
  constructor(private readonly doseRules: DoseRulesRepository) {}

  async findAllByOwner(ownerId: string, targetCrop?: CropType, verifiedOnly?: boolean) {
    const rules = await this.doseRules.listRules(ownerId, { targetCrop, verifiedOnly });
    // PostgreSQL mengurutkan enum menurut urutan deklarasi, bukan abjad.
    const statusOrder = Object.values(VerificationStatus);
    return rules.sort(
      (a, b) =>
        statusOrder.indexOf(a.verificationStatus) - statusOrder.indexOf(b.verificationStatus) ||
        b.updatedAt.getTime() - a.updatedAt.getTime(),
    );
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

    return this.doseRules.createRule(ownerId, {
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
    });
  }

  findOneOwned(ownerId: string, id: string) {
    return this.doseRules.getRule(ownerId, id);
  }

  update(ownerId: string, id: string, dto: UpdateDoseRuleDto) {
    return this.doseRules.updateRule(ownerId, id, (existing) => {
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
      } else if (
        existing.isSimulation &&
        dto.isSimulation === false &&
        dto.verificationStatus === undefined
      ) {
        nextStatus = VerificationStatus.PENDING_REVIEW;
      }

      return {
        targetCrop: dto.targetCrop,
        targetPestOrDisease: dto.targetPestOrDisease?.trim(),
        productName: dto.productName?.trim(),
        activeIngredient:
          dto.activeIngredient === undefined ? undefined : dto.activeIngredient.trim() || null,
        doseAmount: dto.doseAmount,
        doseUnit: dto.doseUnit?.trim(),
        applicationMethod: dto.applicationMethod?.trim(),
        sourceReference: dto.sourceReference?.trim(),
        safetyNotes: dto.safetyNotes === undefined ? undefined : dto.safetyNotes.trim() || null,
        verificationStatus: nextStatus,
        isSimulation: nextIsSimulation,
      };
    });
  }

  async remove(ownerId: string, id: string) {
    await this.doseRules.deleteRule(ownerId, id);
    return { deleted: true, id };
  }
}

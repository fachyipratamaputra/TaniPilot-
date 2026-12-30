import { Injectable } from '@nestjs/common';
import type { Block } from '../database/firestore/entities';
import {
  compareText,
  FarmRepository,
  orchardRef,
  PARENT_ORCHARD_MESSAGES,
} from '../database/repositories/farm.repository';
import { normalizeAdm4Code } from '../weather/weather.types';
import { getCommodityDefinition } from '../ai/knowledge/plantation-commodities.registry';
import { CreateBlockDto, UpdateBlockDto } from './dto/block.dto';

@Injectable()
export class BlocksService {
  constructor(private readonly farm: FarmRepository) {}

  private async withOrchard(ownerId: string, blocks: Block[]) {
    const orchards = await this.farm.getOrchardsByIds(
      ownerId,
      blocks.map((b) => b.orchardId),
    );
    return blocks.map((block) => {
      const orchard = orchards.get(block.orchardId);
      const commodity = getCommodityDefinition(block.cropType);
      return {
        ...block,
        commodity: commodity
          ? {
              code: commodity.code,
              name: commodity.labelId,
              scientificName: commodity.scientificGroup ?? null,
              knowledgeStatus: commodity.knowledgeStatus,
              visionStatus: commodity.visionStatus,
            }
          : null,
        growthStage: block.growthStage ?? null,
        activeStatus: block.activeStatus ?? 'ACTIVE',
        orchard: orchard ? orchardRef(orchard) : null,
      };
    });
  }

  async findAllByOwner(ownerId: string, orchardId?: string) {
    if (orchardId) {
      await this.farm.getOrchard(ownerId, orchardId, PARENT_ORCHARD_MESSAGES);
    }
    const blocks = await this.farm.listBlocks(ownerId, orchardId);
    blocks.sort((a, b) =>
      a.orchardId === b.orchardId
        ? compareText(a.name, b.name)
        : a.orchardId < b.orchardId
          ? -1
          : 1,
    );
    return this.withOrchard(ownerId, blocks);
  }

  async create(ownerId: string, dto: CreateBlockDto) {
    const block = await this.farm.createBlock(ownerId, {
      orchardId: dto.orchardId,
      name: dto.name.trim(),
      areaHa: dto.areaHa,
      cropType: dto.cropType ?? 'CITRUS',
      variety: dto.variety?.trim() || null,
      growthStage: dto.growthStage ?? null,
      activeStatus: dto.activeStatus ?? 'ACTIVE',
      soilCondition: dto.soilCondition?.trim() || null,
      plantCount: dto.plantCount ?? null,
      plantAgeMonths: dto.plantAgeMonths ?? null,
      plantedAt: dto.plantedAt ? new Date(dto.plantedAt) : null,
      latitude: dto.latitude ?? null,
      longitude: dto.longitude ?? null,
      adm4Code: normalizeAdm4Code(dto.adm4Code) ?? null,
      conditionNotes: dto.conditionNotes?.trim() || null,
      isSimulation: false,
    });
    return (await this.withOrchard(ownerId, [block]))[0];
  }

  async findOneOwned(ownerId: string, id: string) {
    const block = await this.farm.getBlock(ownerId, id);
    return (await this.withOrchard(ownerId, [block]))[0];
  }

  async update(ownerId: string, id: string, dto: UpdateBlockDto) {
    const block = await this.farm.updateBlock(ownerId, id, {
      orchardId: dto.orchardId,
      name: dto.name?.trim(),
      areaHa: dto.areaHa,
      cropType: dto.cropType,
      variety: dto.variety === undefined ? undefined : dto.variety.trim() || null,
      growthStage: dto.growthStage,
      activeStatus: dto.activeStatus,
      soilCondition:
        dto.soilCondition === undefined ? undefined : dto.soilCondition.trim() || null,
      plantCount: dto.plantCount,
      plantAgeMonths: dto.plantAgeMonths,
      plantedAt: dto.plantedAt === undefined ? undefined : new Date(dto.plantedAt),
      latitude: dto.latitude,
      longitude: dto.longitude,
      adm4Code:
        dto.adm4Code === undefined ? undefined : normalizeAdm4Code(dto.adm4Code) ?? null,
      conditionNotes:
        dto.conditionNotes === undefined ? undefined : dto.conditionNotes.trim() || null,
    });
    return (await this.withOrchard(ownerId, [block]))[0];
  }

  async remove(ownerId: string, id: string) {
    await this.farm.deleteBlock(ownerId, id);
    return { deleted: true, id };
  }
}

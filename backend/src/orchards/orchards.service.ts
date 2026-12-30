import { Injectable } from '@nestjs/common';
import type { Orchard } from '../database/firestore/entities';
import { compareText, FarmRepository } from '../database/repositories/farm.repository';
import { getCommodityDefinition } from '../ai/knowledge/plantation-commodities.registry';
import { normalizeAdm4Code } from '../weather/weather.types';
import { CreateOrchardDto, UpdateOrchardDto } from './dto/orchard.dto';

@Injectable()
export class OrchardsService {
  constructor(private readonly farm: FarmRepository) {}

  private async withCount(ownerId: string, orchard: Orchard) {
    return {
      ...orchard,
      _count: { blocks: await this.farm.countBlocksInOrchard(ownerId, orchard.id) },
    };
  }

  async findAllByOwner(ownerId: string) {
    const orchards = await this.farm.listOrchards(ownerId);
    return Promise.all(orchards.map((orchard) => this.withCount(ownerId, orchard)));
  }

  async create(ownerId: string, dto: CreateOrchardDto) {
    const orchard = await this.farm.createOrchard(ownerId, {
      name: dto.name.trim(),
      location: dto.location.trim(),
      latitude: dto.latitude ?? null,
      longitude: dto.longitude ?? null,
      adm4Code: normalizeAdm4Code(dto.adm4Code) ?? null,
      totalAreaHa: dto.totalAreaHa ?? null,
      primaryCrop: dto.primaryCrop ?? 'CITRUS',
      conditionNotes: dto.conditionNotes?.trim() || null,
      isSimulation: false,
    });
    return { ...orchard, _count: { blocks: 0 } };
  }

  async findOneOwned(ownerId: string, id: string) {
    const orchard = await this.farm.getOrchard(ownerId, id);
    const blocks = await this.farm.listBlocks(ownerId, orchard.id);
    return {
      ...(await this.withCount(ownerId, orchard)),
      blocks: blocks.sort((a, b) => compareText(a.name, b.name)).map((block) => {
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
        };
      }),
    };
  }

  async update(ownerId: string, id: string, dto: UpdateOrchardDto) {
    const orchard = await this.farm.updateOrchard(ownerId, id, {
      name: dto.name?.trim(),
      location: dto.location?.trim(),
      latitude: dto.latitude,
      longitude: dto.longitude,
      adm4Code:
        dto.adm4Code === undefined ? undefined : normalizeAdm4Code(dto.adm4Code) ?? null,
      totalAreaHa: dto.totalAreaHa,
      primaryCrop: dto.primaryCrop,
      conditionNotes:
        dto.conditionNotes === undefined ? undefined : dto.conditionNotes.trim() || null,
    });
    return this.withCount(ownerId, orchard);
  }

  async remove(ownerId: string, id: string) {
    await this.farm.deleteOrchard(ownerId, id);
    return { deleted: true, id };
  }
}

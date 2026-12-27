import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { CropType } from '../common/domain.enums';
import type { KnowledgeTopic } from './knowledge-base.types';

const KNOWLEDGE_TOPICS: KnowledgeTopic[] = [
  'disease',
  'pest',
  'vector',
  'secondary_condition',
  'quarantine',
  'nutrient_deficiency',
  'physiological_disorder',
];

function trimIfString(value: unknown): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

function parseSymptoms(value: unknown): string[] | undefined {
  if (value === undefined || value === null || value === '') {
    return undefined;
  }
  if (Array.isArray(value)) {
    return value
      .filter((item): item is string => typeof item === 'string')
      .map((item) => item.trim())
      .filter(Boolean);
  }
  if (typeof value === 'string') {
    return value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
  }
  return undefined;
}

export class RetrieveKnowledgeDto {
  @ApiPropertyOptional({
    example: 'daun muda menggulung ada alur perak',
    description: 'Pertanyaan bebas atau ringkasan kondisi tanaman.',
  })
  @IsOptional()
  @Transform(({ value }) => trimIfString(value))
  @IsString()
  @MaxLength(500)
  q?: string;

  @ApiPropertyOptional({ enum: Object.values(CropType), example: CropType.CITRUS })
  @IsOptional()
  @IsEnum(CropType)
  cropType?: CropType;

  @ApiPropertyOptional({
    example: ['daun menguning belang', 'buah kecil miring'],
    description: 'Daftar gejala yang diamati (bisa dipisah koma pada query string).',
    type: [String],
  })
  @IsOptional()
  @Transform(({ value }) => parseSymptoms(value))
  @IsArray()
  @IsString({ each: true })
  symptoms?: string[];

  @ApiPropertyOptional({ example: 'citrus leafminer' })
  @IsOptional()
  @Transform(({ value }) => trimIfString(value))
  @IsString()
  @MaxLength(200)
  issue?: string;

  @ApiPropertyOptional({ example: 'cuaca lembap dan sering hujan' })
  @IsOptional()
  @Transform(({ value }) => trimIfString(value))
  @IsString()
  @MaxLength(200)
  environment?: string;

  @ApiPropertyOptional({ enum: KNOWLEDGE_TOPICS, example: 'pest' })
  @IsOptional()
  @IsEnum(KNOWLEDGE_TOPICS)
  topic?: KnowledgeTopic;

  @ApiPropertyOptional({ default: 3, minimum: 1, maximum: 10 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10)
  limit?: number;
}

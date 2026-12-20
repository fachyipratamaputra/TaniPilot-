import { ApiProperty, ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { CropType } from '../../generated/prisma/client';

export class CreateBlockDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  orchardId!: string;

  @ApiProperty({ example: 'Blok A — Jeruk Keprok' })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(1)
  @MaxLength(150)
  name!: string;

  @ApiProperty({ example: 1.5 })
  @IsNumber()
  @IsPositive()
  areaHa!: number;

  @ApiPropertyOptional({ enum: CropType, default: CropType.CITRUS })
  @IsOptional()
  @IsEnum(CropType)
  cropType?: CropType;

  @ApiPropertyOptional({ example: 450 })
  @IsOptional()
  @IsInt()
  @Min(0)
  plantCount?: number;

  @ApiPropertyOptional({ example: 36 })
  @IsOptional()
  @IsInt()
  @Min(0)
  plantAgeMonths?: number;

  @ApiPropertyOptional({ example: '2023-06-15' })
  @IsOptional()
  @IsDateString()
  plantedAt?: string;

  @ApiPropertyOptional({ example: -7.9125 })
  @IsOptional()
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude?: number;

  @ApiPropertyOptional({ example: 112.5678 })
  @IsOptional()
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude?: number;

  @ApiPropertyOptional({ example: 'Fase tunas baru, kondisi daun sehat.' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  conditionNotes?: string;
}

export class UpdateBlockDto extends PartialType(OmitType(CreateBlockDto, ['orchardId'] as const)) {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  orchardId?: string;
}

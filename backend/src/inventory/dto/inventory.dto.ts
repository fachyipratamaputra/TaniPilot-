import { ApiProperty, ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { InventoryCategory } from '../../generated/prisma/client';

export class CreateInventoryItemDto {
  @ApiProperty({ example: 'Pupuk NPK 16-16-16' })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(2)
  @MaxLength(150)
  productName!: string;

  @ApiProperty({ enum: InventoryCategory, example: InventoryCategory.FERTILIZER })
  @IsEnum(InventoryCategory)
  category!: InventoryCategory;

  @ApiPropertyOptional({ example: 'N 16%, P2O5 16%, K2O 16%' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  activeIngredient?: string;

  @ApiPropertyOptional({ example: 100, default: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  initialStock?: number;

  @ApiProperty({ example: 'kg' })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(1)
  @MaxLength(40)
  unit!: string;

  @ApiProperty({ example: 25 })
  @IsNumber()
  @Min(0)
  minimumStock!: number;

  @ApiPropertyOptional({ example: 'Simpan di gudang kering bebas lembap.' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}

export class UpdateInventoryItemDto extends PartialType(
  OmitType(CreateInventoryItemDto, ['initialStock'] as const),
) {}

export class CreateStockMovementDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  itemId!: string;

  @ApiProperty({ enum: ['IN', 'ADJUSTMENT'], example: 'IN' })
  @IsIn(['IN', 'ADJUSTMENT'])
  movementType!: 'IN' | 'ADJUSTMENT';

  @ApiProperty({
    example: 50,
    description: 'Positif untuk barang masuk (IN); positif/negatif untuk penyesuaian (ADJUSTMENT).',
  })
  @IsNumber()
  quantityChange!: number;

  @ApiPropertyOptional({ example: 'Pembelian batch April 2026' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  referenceNote?: string;
}

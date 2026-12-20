import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { CropType, VerificationStatus } from '../../generated/prisma/client';

export class CreateDoseRuleDto {
  @ApiProperty({ enum: CropType, example: CropType.CITRUS })
  @IsEnum(CropType)
  targetCrop!: CropType;

  @ApiProperty({ example: 'Kutu daun / Diaphorina citri' })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  targetPestOrDisease!: string;

  @ApiProperty({ example: 'Insektisida Bahan Aktif Terdaftar' })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(2)
  @MaxLength(150)
  productName!: string;

  @ApiPropertyOptional({ example: 'Abamektin 18 g/L' })
  @IsOptional()
  @IsString()
  @MaxLength(150)
  activeIngredient?: string;

  @ApiProperty({ example: 0.5 })
  @IsNumber()
  @IsPositive()
  doseAmount!: number;

  @ApiProperty({ example: 'ml/liter air' })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  doseUnit!: string;

  @ApiProperty({ example: 'Semprot merata pada permukaan daun bagian bawah.' })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  applicationMethod!: string;

  @ApiProperty({ example: 'Label Kemasan Resmi Produk / SOP Kebun Jeruk' })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(3)
  @MaxLength(300)
  sourceReference!: string;

  @ApiPropertyOptional({ example: 'Gunakan APD lengkap. Hindari penyemprotan saat hujan.' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  safetyNotes?: string;

  @ApiPropertyOptional({ enum: VerificationStatus, default: VerificationStatus.PENDING_REVIEW })
  @IsOptional()
  @IsEnum(VerificationStatus)
  verificationStatus?: VerificationStatus;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isSimulation?: boolean;
}

export class UpdateDoseRuleDto extends PartialType(CreateDoseRuleDto) {}

import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { CropType } from '../../common/domain.enums';

export class CreateOrchardDto {
  @ApiProperty({ example: 'Kebun Jeruk Sumber Makmur' })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(2)
  @MaxLength(150)
  name!: string;

  @ApiProperty({ example: 'Kecamatan Dau, Kabupaten Malang' })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(2)
  @MaxLength(250)
  location!: string;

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

  @ApiPropertyOptional({
    example: '35.79.01.1001',
    description: 'Opsional kode wilayah desa/kelurahan ADM4 Kemendagri untuk integrasi BMKG.',
  })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsOptional()
  @IsString()
  @Matches(/^(\d{2}\.\d{2}\.\d{2}\.\d{4}|\d{10})$/, {
    message: 'adm4Code harus berformat XX.XX.XX.XXXX atau 10 digit angka Kemendagri.',
  })
  adm4Code?: string;

  @ApiPropertyOptional({ example: 4.5 })
  @IsOptional()
  @IsNumber()
  @IsPositive()
  totalAreaHa?: number;

  @ApiPropertyOptional({ enum: CropType, default: CropType.CITRUS })
  @IsOptional()
  @IsEnum(CropType)
  primaryCrop?: CropType;

  @ApiPropertyOptional({ example: 'Topografi berbukit ringan, drainase baik.' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  conditionNotes?: string;
}

export class UpdateOrchardDto extends PartialType(CreateOrchardDto) {}

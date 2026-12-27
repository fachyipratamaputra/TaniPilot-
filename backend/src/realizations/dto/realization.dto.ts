import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsISO8601,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class ConfirmRealizationDto {
  @ApiProperty({ format: 'uuid', description: 'UUID jadwal pekerjaan berstatus APPROVED.' })
  @IsUUID()
  workScheduleId!: string;

  @ApiProperty({
    example: 'realize-blok-a1-2026-12-26',
    minLength: 3,
    maxLength: 120,
    description: 'Kunci idempotensi unik untuk mencegah pengurangan stok ganda saat retry.',
  })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(3)
  @MaxLength(120)
  idempotencyKey!: string;

  @ApiProperty({
    example: '2026-12-26T08:00:00.000Z',
    description: 'Tanggal pelaksanaan aktual (format ISO 8601).',
  })
  @IsISO8601()
  actualDate!: string;

  @ApiProperty({ example: 15, description: 'Jumlah bahan aktual yang digunakan (>= 0).' })
  @IsNumber()
  @Min(0)
  actualQuantityUsed!: number;

  @ApiPropertyOptional({ example: 'kg', maxLength: 40 })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(40)
  quantityUnit?: string;

  @ApiPropertyOptional({ example: 'Tajuk terlihat lebih segar, kelembapan tanah cukup.', maxLength: 2000 })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(2000)
  observations?: string;

  @ApiPropertyOptional({ example: 'Selesai tepat waktu oleh tim lapangan.', maxLength: 2000 })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @ApiPropertyOptional({
    example: '<ownerId>/<blockId>/realisasi.jpg',
    maxLength: 500,
    description: 'Opsional path foto dokumentasi di bucket privat milik pengelola.',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(500)
  photoStoragePath?: string;
}

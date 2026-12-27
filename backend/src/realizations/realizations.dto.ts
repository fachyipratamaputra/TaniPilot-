import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsDate, IsNumber, IsOptional, IsString, MaxLength, MinLength, Min } from 'class-validator';

export class CreateRealizationDto {
  @ApiProperty({
    example: 'realisasi-001',
    description: 'Unik per konfirmasi; dipakai ulang saat retry.',
  })
  @IsString()
  @MinLength(8)
  @MaxLength(100)
  idempotencyKey!: string;

  @ApiProperty({ example: '2027-01-04T02:00:00.000Z' })
  @Type(() => Date)
  @IsDate()
  actualDate!: Date;

  @ApiProperty({ example: 10 })
  @IsNumber()
  @Min(0)
  actualQuantityUsed!: number;

  @ApiPropertyOptional({ example: 'kg' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  quantityUnit?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  observations?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @ApiPropertyOptional({
    example: '<ownerId>/<blockId>/realisasi.jpg',
    maxLength: 500,
    description: 'Opsional path foto dokumentasi di bucket privat milik pengelola.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  photoStoragePath?: string;
}

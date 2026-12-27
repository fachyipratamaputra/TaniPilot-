import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsDate,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export class DecisionDto {
  @ApiPropertyOptional({ example: 'Sesuai kondisi lapangan.' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}

export class EditPlanDto {
  @ApiPropertyOptional({ example: 'Pemupukan Blok A' })
  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(200)
  title?: string;

  @ApiPropertyOptional({ example: '2027-01-08T01:00:00.000Z' })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  scheduledAt?: Date;

  @ApiPropertyOptional({ example: 10 })
  @IsOptional()
  @IsNumber()
  @IsPositive()
  plannedQuantity?: number;
}

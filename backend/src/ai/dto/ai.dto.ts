import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class CreateConversationDto {
  @ApiPropertyOptional({ example: 'Perawatan Kebun Jeruk Blok A' })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(150)
  title?: string;
}

export class UpdateConversationDto {
  @ApiProperty({ example: 'Evaluasi Daun Blok A1' })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(1)
  @MaxLength(150)
  title!: string;
}

export class AnalysisSummaryContextDto {
  @ApiProperty({ example: 'Kemungkinan serangan kutu daun' })
  @IsString()
  @MaxLength(500)
  suspectedIssue!: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  visualSymptoms?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  possibleCauses?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  followUpAdvice?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  limitations?: string;
}

export class UserLocationContextDto {
  @ApiProperty({ example: -7.8705 })
  @Type(() => Number)
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude!: number;

  @ApiProperty({ example: 112.5269 })
  @Type(() => Number)
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude!: number;

  @ApiPropertyOptional({ example: 25 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  accuracyM?: number;

  @ApiPropertyOptional({ example: 'Lokasi GPS Pengelola' })
  @IsOptional()
  @IsString()
  @MaxLength(150)
  label?: string;

  @ApiPropertyOptional({ example: 'Sumbersekar' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  village?: string | null;

  @ApiPropertyOptional({ example: 'Dau' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  district?: string | null;

  @ApiPropertyOptional({ example: 'Kabupaten Malang' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  city?: string | null;

  @ApiPropertyOptional({ example: 'Jawa Timur' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  province?: string | null;

  @ApiPropertyOptional({ enum: ['device_gps', 'profile_location', 'manual'] })
  @IsOptional()
  @IsIn(['device_gps', 'profile_location', 'manual'])
  source?: 'device_gps' | 'profile_location' | 'manual';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  capturedAt?: string;
}

export class ChatContextRefDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  orchardId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(150)
  orchardName?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  blockId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(150)
  blockName?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  detectionId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  storagePath?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  photoNotes?: string;

  @ApiPropertyOptional({ type: AnalysisSummaryContextDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => AnalysisSummaryContextDto)
  analysisSummary?: AnalysisSummaryContextDto;

  @ApiPropertyOptional({ type: UserLocationContextDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => UserLocationContextDto)
  userLocation?: UserLocationContextDto;
}

export class ChatCorrectionDto {
  @ApiPropertyOptional({ example: 'Rekomendasi Penyemprotan' })
  @IsOptional()
  @IsString()
  @MaxLength(150)
  targetLabel?: string;

  @ApiProperty({ example: 'Bahan yang disarankan sulit ditemukan di daerah kami.' })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(2)
  @MaxLength(1000)
  note!: string;
}

export class ChatMessageDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  conversationId?: string;

  @ApiProperty({ example: 'Buatkan rencana perawatan kebun jeruk Blok A untuk minggu depan.' })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  message!: string;

  @ApiPropertyOptional({ type: ChatContextRefDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => ChatContextRefDto)
  contextRef?: ChatContextRefDto;

  @ApiPropertyOptional({ type: ChatCorrectionDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => ChatCorrectionDto)
  correction?: ChatCorrectionDto;

  @ApiPropertyOptional({
    description:
      'Set true hanya saat pengguna menekan tombol Konfirmasi untuk menjalankan tindakan tertunda (mis. adjust_inventory_stock).',
  })
  @IsOptional()
  @IsBoolean()
  confirmPendingAction?: boolean;

  @ApiPropertyOptional({
    description: 'Set true saat pengguna membatalkan tindakan tertunda yang menunggu konfirmasi.',
  })
  @IsOptional()
  @IsBoolean()
  cancelPendingAction?: boolean;
}

export class DetectPlantImageDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Opsional UUID blok kebun terkait' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' && !value.trim() ? undefined : typeof value === 'string' ? value.trim() : value,
  )
  @IsOptional()
  @IsUUID()
  blockId?: string;

  @ApiPropertyOptional({ example: 'Daun bagian pucuk tampak menggulung sejak 3 hari lalu.' })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(1000)
  notes?: string;
}

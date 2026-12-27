import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEnum, IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { ApprovalDecision, WorkScheduleStatus } from '../../common/domain.enums';

export type ApprovalNextStatus = Extract<
  WorkScheduleStatus,
  'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED'
>;

export class CreateApprovalDto {
  @ApiProperty({ format: 'uuid', description: 'UUID jadwal/draft pekerjaan milik pengelola.' })
  @IsUUID()
  workScheduleId!: string;

  @ApiProperty({
    enum: ApprovalDecision,
    example: ApprovalDecision.APPROVED,
    description: 'Keputusan manusia: APPROVED, MODIFIED, atau REJECTED.',
  })
  @IsEnum(ApprovalDecision)
  decision!: ApprovalDecision;

  @ApiPropertyOptional({
    example: 'Disetujui sesuai kondisi cuaca dan stok aktual di gudang.',
    maxLength: 2000,
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(2000)
  decisionNotes?: string;

  @ApiPropertyOptional({
    enum: [
      WorkScheduleStatus.PENDING_APPROVAL,
      WorkScheduleStatus.APPROVED,
      WorkScheduleStatus.REJECTED,
    ],
    description:
      'Status tujuan jadwal (opsional). APPROVED selalu menjadi APPROVED; REJECTED selalu menjadi REJECTED; MODIFIED default PENDING_APPROVAL atau dapat disetel APPROVED.',
  })
  @IsOptional()
  @IsIn([
    WorkScheduleStatus.PENDING_APPROVAL,
    WorkScheduleStatus.APPROVED,
    WorkScheduleStatus.REJECTED,
  ])
  nextStatus?: ApprovalNextStatus;
}

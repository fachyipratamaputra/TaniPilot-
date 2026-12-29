import { IsIn, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class RecommendationFeedbackDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  feedbackId!: string;

  @IsIn(['CONFIRM', 'CORRECTION'])
  type!: 'CONFIRM' | 'CORRECTION';

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  note?: string;
}

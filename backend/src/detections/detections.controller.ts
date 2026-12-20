import { Controller, Get, ParseUUIDPipe, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { ImageAnalysisService } from '../ai/image-analysis.service';
import { CurrentUser } from '../common/current-user.decorator';
import { AuthenticatedUser, SupabaseAuthGuard } from '../common/supabase-auth.guard';

@ApiTags('Detections')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard)
@Controller('detections')
export class DetectionsController {
  constructor(private readonly imageAnalysisService: ImageAnalysisService) {}

  @Get()
  @ApiQuery({ name: 'blockId', required: false, type: String })
  @ApiOperation({ summary: 'Ambil riwayat deteksi foto tanaman milik pengelola' })
  listDetections(
    @CurrentUser() user: AuthenticatedUser,
    @Query('blockId', new ParseUUIDPipe({ optional: true })) blockId?: string,
  ) {
    return this.imageAnalysisService.listDetections(user.id, blockId);
  }
}

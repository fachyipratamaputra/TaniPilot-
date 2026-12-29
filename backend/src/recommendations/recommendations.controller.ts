import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/current-user.decorator';
import { AuthenticatedUser, SupabaseAuthGuard } from '../common/supabase-auth.guard';
import { TaniPilotDataService } from '../database/repositories/tanipilot-data.service';
import { RecommendationFeedbackDto } from './recommendations.dto';

/**
 * Pembuatan rekomendasi awal dan hasil akhir sengaja tidak punya endpoint:
 * keduanya berasal dari agent di server, bukan dari body kiriman client.
 */
@ApiTags('Recommendations')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard)
@Controller('recommendations')
export class RecommendationsController {
  constructor(private readonly data: TaniPilotDataService) {}

  @Get()
  @ApiOperation({ summary: 'Riwayat rekomendasi milik pengguna' })
  findAll(@CurrentUser() user: AuthenticatedUser, @Query('orchardId') orchardId?: string) {
    return this.data.listRecommendations(user.id, orchardId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Detail satu riwayat rekomendasi' })
  findOne(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.data.getRecommendation(user.id, id);
  }

  @Post(':id/feedback')
  @ApiOperation({ summary: 'Konfirmasi atau koreksi kondisi lapangan' })
  feedback(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: RecommendationFeedbackDto,
  ) {
    return this.data.submitRecommendationFeedback(user.id, id, dto);
  }
}

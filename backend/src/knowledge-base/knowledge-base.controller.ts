import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SupabaseAuthGuard } from '../common/supabase-auth.guard';
import { RetrieveKnowledgeDto } from './knowledge-base.dto';
import { KnowledgeBaseService } from './knowledge-base.service';

@ApiTags('Agricultural Knowledge Base (RAG)')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard)
@Controller('knowledge-base')
export class KnowledgeBaseController {
  constructor(private readonly knowledgeBase: KnowledgeBaseService) {}

  @Get('sources')
  @ApiOperation({
    summary: 'Daftar sumber referensi pertanian terverifikasi beserta status akses dan lisensi',
  })
  getSources() {
    return this.knowledgeBase.getSourcesSummary();
  }

  @Get('search')
  @ApiOperation({
    summary: 'Cari referensi pertanian lokal berdasarkan tanaman, gejala, penyakit, atau kondisi lingkungan',
  })
  search(@Query() query: RetrieveKnowledgeDto) {
    return this.knowledgeBase.retrieveKnowledge({
      query: query.q,
      cropType: query.cropType,
      symptoms: query.symptoms,
      issue: query.issue,
      environment: query.environment,
      topic: query.topic,
      limit: query.limit,
    });
  }

  @Post('retrieve')
  @ApiOperation({
    summary: 'Kontrak retrieval RAG (POST) untuk orchestrator Putra dan layanan Yosef',
  })
  retrieve(@Body() dto: RetrieveKnowledgeDto) {
    return this.knowledgeBase.retrieve_agricultural_knowledge({
      query: dto.q,
      cropType: dto.cropType,
      symptoms: dto.symptoms,
      issue: dto.issue,
      environment: dto.environment,
      topic: dto.topic,
      limit: dto.limit,
    });
  }

  @Get(':id')
  @ApiOperation({ summary: 'Ambil detail satu dokumen referensi berdasarkan ID' })
  getById(@Param('id') id: string) {
    return this.knowledgeBase.getEntryById(id);
  }
}

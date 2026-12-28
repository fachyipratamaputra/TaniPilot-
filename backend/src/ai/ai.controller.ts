import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../common/current-user.decorator';
import { AuthenticatedUser, SupabaseAuthGuard } from '../common/supabase-auth.guard';
import {
  ChatMessageDto,
  CreateConversationDto,
  DetectPlantImageDto,
  UpdateConversationDto,
} from './dto/ai.dto';
import { GeminiChatService } from './gemini-chat.service';
import { GeminiService } from './gemini.service';
import { ImageAnalysisService, UploadedImageFile } from './image-analysis.service';
import { getCommodityCatalogSummary } from './knowledge/plantation-commodities.registry';
import { ToolRegistryService } from './tools/tool-registry.service';

@ApiTags('AI Agent')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard)
@Controller('ai')
export class AiController {
  constructor(
    private readonly geminiService: GeminiService,
    private readonly chatService: GeminiChatService,
    private readonly imageAnalysisService: ImageAnalysisService,
    private readonly toolRegistry: ToolRegistryService,
  ) {}

  @Get('status')
  @ApiOperation({ summary: 'Cek status konfigurasi Gemini API dan batas runtime AI Agent' })
  getStatus() {
    return this.geminiService.getConfigSummary();
  }

  @Get('tools/registry')
  @ApiOperation({
    summary:
      'Daftar kontrak tool, pengelompokan 4 kapabilitas perkebunan, dan cakupan komoditas AI Agent',
  })
  getToolRegistry() {
    return {
      tools: this.toolRegistry.getCatalog(),
      capabilities: this.toolRegistry.getCapabilityGroups(),
      commodities: getCommodityCatalogSummary(),
    };
  }

  @Get('conversations')
  @ApiOperation({ summary: 'Ambil daftar percakapan AI milik pengelola yang sedang login' })
  listConversations(@CurrentUser() user: AuthenticatedUser) {
    return this.chatService.listConversations(user.id);
  }

  @Post('conversations')
  @ApiOperation({ summary: 'Buat percakapan AI baru milik pengelola' })
  createConversation(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateConversationDto,
  ) {
    return this.chatService.createConversation(user.id, dto.title);
  }

  @Get('conversations/:id')
  @ApiOperation({ summary: 'Ambil detail riwayat pesan percakapan AI (validasi kepemilikan)' })
  getConversation(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.chatService.getConversationOwned(user.id, id);
  }

  @Patch('conversations/:id')
  @ApiOperation({ summary: 'Ubah judul percakapan AI milik pengelola' })
  renameConversation(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateConversationDto,
  ) {
    return this.chatService.renameConversation(user.id, id, dto.title);
  }

  @Delete('conversations/:id')
  @ApiOperation({ summary: 'Hapus percakapan AI milik pengelola' })
  deleteConversation(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.chatService.deleteConversation(user.id, id);
  }

  @Post('chat')
  @ApiOperation({ summary: 'Kirim pesan ke TaniPilot AI Agent (multi-turn + function calling)' })
  chat(@CurrentUser() user: AuthenticatedUser, @Body() dto: ChatMessageDto) {
    return this.chatService.sendMessage(user.id, dto);
  }

  @Post('detect')
  @UseInterceptors(
    FileInterceptor('image', {
      limits: {
        fileSize: 4 * 1024 * 1024,
      },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['image'],
      properties: {
        blockId: { type: 'string', format: 'uuid', description: 'Opsional UUID blok kebun' },
        notes: { type: 'string' },
        image: { type: 'string', format: 'binary' },
      },
    },
  })
  @ApiOperation({
    summary:
      'Unggah foto daun/buah ke Supabase Storage dan analisis awal menggunakan Gemini multimodal',
  })
  detectPlantImage(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: DetectPlantImageDto,
    @UploadedFile() file?: UploadedImageFile,
  ) {
    return this.imageAnalysisService.analyzeAndSaveDetection(user.id, {
      blockId: dto.blockId,
      notes: dto.notes,
      file,
    });
  }
}

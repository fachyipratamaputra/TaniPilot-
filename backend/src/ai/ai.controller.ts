import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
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
import { ChatMessageDto, CreateConversationDto, DetectPlantImageDto } from './dto/ai.dto';
import { GeminiChatService } from './gemini-chat.service';
import { GeminiService } from './gemini.service';
import { ImageAnalysisService, UploadedImageFile } from './image-analysis.service';

@ApiTags('AI Agent')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard)
@Controller('ai')
export class AiController {
  constructor(
    private readonly geminiService: GeminiService,
    private readonly chatService: GeminiChatService,
    private readonly imageAnalysisService: ImageAnalysisService,
  ) {}

  @Get('status')
  @ApiOperation({ summary: 'Cek status konfigurasi Gemini API dan batas runtime AI Agent' })
  getStatus() {
    return this.geminiService.getConfigSummary();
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

  @Post('chat')
  @ApiOperation({ summary: 'Kirim pesan ke TaniPilot AI Agent (multi-turn + function calling)' })
  chat(@CurrentUser() user: AuthenticatedUser, @Body() dto: ChatMessageDto) {
    return this.chatService.sendMessage(user.id, dto);
  }

  @Post('detect')
  @UseInterceptors(
    FileInterceptor('image', {
      limits: {
        fileSize: 5 * 1024 * 1024,
      },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['blockId', 'image'],
      properties: {
        blockId: { type: 'string', format: 'uuid' },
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

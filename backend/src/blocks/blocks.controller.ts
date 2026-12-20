import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/current-user.decorator';
import { AuthenticatedUser, SupabaseAuthGuard } from '../common/supabase-auth.guard';
import { BlocksService } from './blocks.service';
import { CreateBlockDto, UpdateBlockDto } from './dto/block.dto';

@ApiTags('Blocks')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard)
@Controller('blocks')
export class BlocksController {
  constructor(private readonly blocksService: BlocksService) {}

  @Get()
  @ApiQuery({ name: 'orchardId', required: false, type: String })
  @ApiOperation({ summary: 'Ambil daftar blok tanaman milik pengelola' })
  findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Query('orchardId', new ParseUUIDPipe({ optional: true })) orchardId?: string,
  ) {
    return this.blocksService.findAllByOwner(user.id, orchardId);
  }

  @Post()
  @ApiOperation({ summary: 'Tambah blok baru pada kebun milik pengelola' })
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateBlockDto) {
    return this.blocksService.create(user.id, dto);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Ambil detail blok tanaman (validasi kepemilikan)' })
  findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.blocksService.findOneOwned(user.id, id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Perbarui data blok tanaman (validasi kepemilikan)' })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateBlockDto,
  ) {
    return this.blocksService.update(user.id, id, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Hapus blok tanaman (validasi kepemilikan)' })
  remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.blocksService.remove(user.id, id);
  }
}

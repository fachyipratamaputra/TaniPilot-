import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/current-user.decorator';
import { AuthenticatedUser, SupabaseAuthGuard } from '../common/supabase-auth.guard';
import { CreateOrchardDto, UpdateOrchardDto } from './dto/orchard.dto';
import { OrchardsService } from './orchards.service';

@ApiTags('Orchards')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard)
@Controller('orchards')
export class OrchardsController {
  constructor(private readonly orchardsService: OrchardsService) {}

  @Get()
  @ApiOperation({ summary: 'Ambil daftar kebun milik pengelola yang sedang login' })
  findAll(@CurrentUser() user: AuthenticatedUser) {
    return this.orchardsService.findAllByOwner(user.id);
  }

  @Post()
  @ApiOperation({ summary: 'Tambah kebun baru milik pengelola' })
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateOrchardDto) {
    return this.orchardsService.create(user.id, dto);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Ambil detail kebun dan daftar bloknya (validasi kepemilikan)' })
  findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.orchardsService.findOneOwned(user.id, id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Perbarui data kebun (validasi kepemilikan)' })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateOrchardDto,
  ) {
    return this.orchardsService.update(user.id, id, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Hapus data kebun (validasi kepemilikan)' })
  remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.orchardsService.remove(user.id, id);
  }
}

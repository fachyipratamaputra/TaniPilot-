import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseBoolPipe,
  ParseEnumPipe,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { CropType } from '../generated/prisma/client';
import { CurrentUser } from '../common/current-user.decorator';
import { AuthenticatedUser, SupabaseAuthGuard } from '../common/supabase-auth.guard';
import { CreateDoseRuleDto, UpdateDoseRuleDto } from './dto/dose-rule.dto';
import { DoseRulesService } from './dose-rules.service';

@ApiTags('Dose Rules')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard)
@Controller('dose-rules')
export class DoseRulesController {
  constructor(private readonly doseRulesService: DoseRulesService) {}

  @Get()
  @ApiQuery({ name: 'targetCrop', required: false, enum: CropType })
  @ApiQuery({ name: 'verifiedOnly', required: false, type: Boolean })
  @ApiOperation({ summary: 'Ambil daftar aturan dosis (verifiedOnly=true untuk aturan yang siap dipakai AI)' })
  findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Query('targetCrop', new ParseEnumPipe(CropType, { optional: true })) targetCrop?: CropType,
    @Query('verifiedOnly', new ParseBoolPipe({ optional: true })) verifiedOnly?: boolean,
  ) {
    return this.doseRulesService.findAllByOwner(user.id, targetCrop, verifiedOnly);
  }

  @Post()
  @ApiOperation({ summary: 'Tambah aturan dosis baru beserta sumber label dan status verifikasi' })
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateDoseRuleDto) {
    return this.doseRulesService.create(user.id, dto);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Ambil detail aturan dosis (validasi kepemilikan)' })
  findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.doseRulesService.findOneOwned(user.id, id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Perbarui aturan dosis atau status verifikasinya' })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateDoseRuleDto,
  ) {
    return this.doseRulesService.update(user.id, id, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Hapus aturan dosis milik pengelola' })
  remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.doseRulesService.remove(user.id, id);
  }
}

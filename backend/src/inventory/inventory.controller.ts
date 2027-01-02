import {
  Body,
  Controller,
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
import { InventoryCategory } from '../common/domain.enums';
import { CurrentUser } from '../common/current-user.decorator';
import { parseReportPageQuery } from '../common/report-pagination';
import { AuthenticatedUser, SupabaseAuthGuard } from '../common/supabase-auth.guard';
import {
  CreateInventoryItemDto,
  CreateStockMovementDto,
  UpdateInventoryItemDto,
} from './dto/inventory.dto';
import { InventoryService } from './inventory.service';

@ApiTags('Inventory')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard)
@Controller('inventory')
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  @Get()
  @ApiQuery({ name: 'category', required: false, enum: InventoryCategory })
  @ApiQuery({ name: 'lowStockOnly', required: false, type: Boolean })
  @ApiOperation({ summary: 'Ambil daftar produk stok pupuk/pestisida milik pengelola' })
  findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Query('category', new ParseEnumPipe(InventoryCategory, { optional: true }))
    category?: InventoryCategory,
    @Query('lowStockOnly', new ParseBoolPipe({ optional: true }))
    lowStockOnly?: boolean,
  ) {
    return this.inventoryService.findAllByOwner(user.id, category, lowStockOnly);
  }

  @Post()
  @ApiOperation({ summary: 'Tambah produk stok baru (opsional mencatat stok awal sebagai mutasi IN)' })
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateInventoryItemDto) {
    return this.inventoryService.create(user.id, dto);
  }

  @Get('movements')
  @ApiQuery({ name: 'itemId', required: false, type: String })
  @ApiOperation({ summary: 'Ambil riwayat mutasi stok milik pengelola' })
  listMovements(
    @CurrentUser() user: AuthenticatedUser,
    @Query('itemId', new ParseUUIDPipe({ optional: true })) itemId?: string,
  ) {
    return this.inventoryService.listMovements(user.id, itemId);
  }

  @Get('movements/report-page')
  @ApiQuery({ name: 'fromDate', required: false, type: String })
  @ApiQuery({ name: 'toDate', required: false, type: String })
  @ApiQuery({ name: 'cursor', required: false, type: String })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiOperation({ summary: 'Ambil satu halaman mutasi stok aktual untuk laporan periode' })
  listMovementReportPage(
    @CurrentUser() user: AuthenticatedUser,
    @Query('fromDate') fromDate?: string,
    @Query('toDate') toDate?: string,
    @Query('cursor') cursor?: string,
    @Query('limit') limit?: string,
  ) {
    return this.inventoryService.listMovementsPage(
      user.id,
      parseReportPageQuery({ fromDate, toDate, cursor, limit }),
    );
  }

  @Post('movements')
  @ApiOperation({ summary: 'Catat barang masuk (IN) atau penyesuaian stok (ADJUSTMENT)' })
  recordMovement(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateStockMovementDto) {
    return this.inventoryService.recordMovement(user.id, dto);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Ambil detail produk stok beserta riwayat mutasinya' })
  findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.inventoryService.findOneOwned(user.id, id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Perbarui metadata produk stok (nama, satuan, batas minimum, catatan)' })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateInventoryItemDto,
  ) {
    return this.inventoryService.update(user.id, id, dto);
  }
}

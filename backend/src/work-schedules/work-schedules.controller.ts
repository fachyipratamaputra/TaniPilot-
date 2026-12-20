import {
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  ParseEnumPipe,
  ParseUUIDPipe,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { WorkScheduleStatus } from '../generated/prisma/client';
import { CurrentUser } from '../common/current-user.decorator';
import { AuthenticatedUser, SupabaseAuthGuard } from '../common/supabase-auth.guard';
import { PrismaService } from '../database/prisma.service';

@ApiTags('Work Schedules')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard)
@Controller('work-schedules')
export class WorkSchedulesController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @ApiQuery({ name: 'blockId', required: false, type: String })
  @ApiQuery({ name: 'status', required: false, enum: WorkScheduleStatus })
  @ApiOperation({
    summary:
      'Ambil daftar jadwal/draft rencana pekerjaan milik pengelola (aktivasi/approval dilakukan pada Tahap 4)',
  })
  async findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Query('blockId', new ParseUUIDPipe({ optional: true })) blockId?: string,
    @Query('status', new ParseEnumPipe(WorkScheduleStatus, { optional: true }))
    status?: WorkScheduleStatus,
  ) {
    if (blockId) {
      const block = await this.prisma.block.findUnique({
        where: { id: blockId },
        select: { id: true, ownerId: true },
      });
      if (!block) throw new NotFoundException('Blok kebun tidak ditemukan.');
      if (block.ownerId !== user.id) {
        throw new ForbiddenException('Anda tidak memiliki akses ke blok kebun ini.');
      }
    }

    return this.prisma.workSchedule.findMany({
      where: {
        ownerId: user.id,
        isSimulation: false,
        ...(blockId ? { blockId } : {}),
        ...(status ? { status } : {}),
      },
      include: {
        block: { select: { id: true, name: true, cropType: true } },
        inventoryItem: { select: { id: true, productName: true, currentStock: true, unit: true } },
        doseRule: {
          select: {
            id: true,
            productName: true,
            doseAmount: true,
            doseUnit: true,
            verificationStatus: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });
  }
}

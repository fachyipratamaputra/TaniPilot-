import { Module } from '@nestjs/common';
import { OrchardsController } from './orchards.controller';
import { OrchardsService } from './orchards.service';

@Module({
  controllers: [OrchardsController],
  providers: [OrchardsService],
  exports: [OrchardsService],
})
export class OrchardsModule {}

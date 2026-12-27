import { Module } from '@nestjs/common';
import { RealizationsController } from './realizations.controller';

@Module({ controllers: [RealizationsController] })
export class RealizationsModule {}

import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { DemoAuthService } from './demo-auth.service';

@Module({
  controllers: [AuthController],
  providers: [DemoAuthService],
  exports: [DemoAuthService],
})
export class AuthModule {}

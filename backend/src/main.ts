import 'dotenv/config';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureNestApp } from './bootstrap';

async function bootstrap() {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create(AppModule);

  configureNestApp(app);

  const port = Number(process.env.PORT ?? 3000);
  await app.listen(port);
  logger.log(`TaniPilot Backend API berjalan di http://localhost:${port}/api/v1`);
  logger.log(`Swagger API Docs tersedia di http://localhost:${port}/api/docs`);
}

bootstrap();

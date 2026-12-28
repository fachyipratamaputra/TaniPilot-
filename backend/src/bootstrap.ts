import { INestApplication, ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

/**
 * Konfigurasi bersama aplikasi NestJS agar perilaku runtime identik
 * antara server lokal (`src/main.ts`) dan Vercel Serverless (`api/index.ts`).
 */
export function configureNestApp(app: INestApplication): void {
  app.setGlobalPrefix('api/v1');

  const corsOrigins = (process.env.CORS_ORIGIN ?? 'http://localhost:5173')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.enableCors({
    origin: corsOrigins,
    credentials: true,
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  const swaggerConfig = new DocumentBuilder()
    .setTitle('TaniPilot Backend API')
    .setDescription(
      'REST API untuk TaniPilot — AI Agent Pengelolaan Perkebunan Buah dengan Persetujuan Manusia.',
    )
    .setVersion('0.1.0')
    .addBearerAuth()
    .build();

  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, document);
}

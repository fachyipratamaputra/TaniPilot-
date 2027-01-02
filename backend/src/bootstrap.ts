import { INestApplication, ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

const DEFAULT_CORS_ORIGINS = [
  'http://localhost:5173',
  'https://localhost',
  'https://tani-pilot.vercel.app',
];

function normalizeOrigin(raw: string): string {
  return raw
    .trim()
    .replace(/^['"]|['"]$/g, '')
    .replace(/\/+$/, '');
}

/**
 * Menggabungkan origin dari `CORS_ORIGIN` (dipisah koma) dengan origin default tepercaya,
 * menormalisasi spasi/tanda kutip/trailing slash agar cocok dengan header `Origin` browser.
 * Tidak memakai wildcard `*` maupun merefleksikan origin sembarang.
 */
export function resolveCorsOrigins(rawCorsOrigin?: string): string[] {
  const configured = (rawCorsOrigin ?? '')
    .split(',')
    .map(normalizeOrigin)
    .filter(Boolean);

  return [...new Set([...configured, ...DEFAULT_CORS_ORIGINS])];
}

/**
 * Konfigurasi bersama aplikasi NestJS agar perilaku runtime identik
 * antara server lokal (`src/main.ts`) dan Vercel Serverless (`api/index.ts`).
 */
export function configureNestApp(app: INestApplication): void {
  app.setGlobalPrefix('api/v1');

  const corsOrigins = resolveCorsOrigins(process.env.CORS_ORIGIN);

  app.enableCors({
    origin: corsOrigins,
    credentials: true,
    methods: ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Accept', 'X-Requested-With'],
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  const swaggerConfig = new DocumentBuilder()
    .setTitle('Agrowana Backend API')
    .setDescription(
      'REST API Agrowana — AI Agent untuk manajemen perkebunan multi-komoditas dengan Human-in-the-Loop.',
    )
    .setVersion('0.1.0')
    .addBearerAuth()
    .build();

  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, document);
}

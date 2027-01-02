import { Controller, Get, INestApplication, UnauthorizedException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { configureNestApp, resolveCorsOrigins } from './bootstrap';

@Controller('dashboard')
class DummyDashboardController {
  @Get('overview')
  getOverview() {
    throw new UnauthorizedException('Token autentikasi Bearer tidak ditemukan.');
  }
}

describe('configureNestApp & CORS policy', () => {
  const originalCorsOrigin = process.env.CORS_ORIGIN;

  afterEach(() => {
    if (originalCorsOrigin === undefined) {
      delete process.env.CORS_ORIGIN;
    } else {
      process.env.CORS_ORIGIN = originalCorsOrigin;
    }
  });

  it('resolveCorsOrigins includes production and localhost defaults when env is unset or empty', () => {
    expect(resolveCorsOrigins(undefined)).toEqual([
      'http://localhost:5173',
      'https://localhost',
      'https://tani-pilot.vercel.app',
    ]);
    expect(resolveCorsOrigins('')).toEqual([
      'http://localhost:5173',
      'https://localhost',
      'https://tani-pilot.vercel.app',
    ]);
  });

  it('resolveCorsOrigins trims spaces, quotes, and trailing slashes without duplicates', () => {
    expect(
      resolveCorsOrigins(
        ' "https://tani-pilot.vercel.app/" , https://custom.example.com/ , http://localhost:5173/ ',
      ),
    ).toEqual([
      'https://tani-pilot.vercel.app',
      'https://custom.example.com',
      'http://localhost:5173',
      'https://localhost',
    ]);
  });

  describe('HTTP CORS behavior via configureNestApp', () => {
    let app: INestApplication;

    beforeAll(async () => {
      process.env.CORS_ORIGIN = 'http://localhost:5173';
      const moduleRef = await Test.createTestingModule({
        controllers: [DummyDashboardController],
      }).compile();
      app = moduleRef.createNestApplication();
      configureNestApp(app);
      await app.init();
    });

    afterAll(async () => {
      await app.close();
    });

    it('allows preflight OPTIONS from https://tani-pilot.vercel.app with Authorization header', async () => {
      const res = await request(app.getHttpServer())
        .options('/api/v1/dashboard/overview')
        .set('Origin', 'https://tani-pilot.vercel.app')
        .set('Access-Control-Request-Method', 'PATCH')
        .set('Access-Control-Request-Headers', 'authorization,content-type');

      expect(res.status).toBe(204);
      expect(res.headers['access-control-allow-origin']).toBe('https://tani-pilot.vercel.app');
      expect(res.headers['access-control-allow-credentials']).toBe('true');
      expect(String(res.headers['access-control-allow-methods'])).toContain('PATCH');
      expect(String(res.headers['access-control-allow-headers']).toLowerCase()).toContain(
        'authorization',
      );
    });

    it('returns 401 with CORS header for unauthenticated GET from https://tani-pilot.vercel.app', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/dashboard/overview')
        .set('Origin', 'https://tani-pilot.vercel.app');

      expect(res.status).toBe(401);
      expect(res.headers['access-control-allow-origin']).toBe('https://tani-pilot.vercel.app');
      expect(res.headers['access-control-allow-credentials']).toBe('true');
    });

    it('continues to allow http://localhost:5173 for local development', async () => {
      const res = await request(app.getHttpServer())
        .options('/api/v1/dashboard/overview')
        .set('Origin', 'http://localhost:5173')
        .set('Access-Control-Request-Method', 'GET');

      expect(res.status).toBe(204);
      expect(res.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    });

    it('allows Capacitor Android preflight from https://localhost with Authorization', async () => {
      const res = await request(app.getHttpServer())
        .options('/api/v1/dashboard/overview')
        .set('Origin', 'https://localhost')
        .set('Access-Control-Request-Method', 'POST')
        .set('Access-Control-Request-Headers', 'authorization,content-type,x-requested-with');

      expect(res.status).toBe(204);
      expect(res.headers['access-control-allow-origin']).toBe('https://localhost');
      expect(res.headers['access-control-allow-credentials']).toBe('true');
      expect(String(res.headers['access-control-allow-methods'])).toContain('POST');
      const allowedHeaders = String(res.headers['access-control-allow-headers']).toLowerCase();
      expect(allowedHeaders).toContain('authorization');
      expect(allowedHeaders).toContain('content-type');
      expect(allowedHeaders).toContain('x-requested-with');
    });

    it('rejects untrusted origins without Access-Control-Allow-Origin', async () => {
      const res = await request(app.getHttpServer())
        .options('/api/v1/dashboard/overview')
        .set('Origin', 'https://evil.example.com')
        .set('Access-Control-Request-Method', 'GET');

      expect(res.headers['access-control-allow-origin']).toBeUndefined();
    });
  });

  it('normalizes trailing slash from CORS_ORIGIN env value', async () => {
    process.env.CORS_ORIGIN = 'https://tani-pilot.vercel.app/, https://preview.example.com/';
    const moduleRef = await Test.createTestingModule({
      controllers: [DummyDashboardController],
    }).compile();
    const app = moduleRef.createNestApplication();
    configureNestApp(app);
    await app.init();

    try {
      const prodRes = await request(app.getHttpServer())
        .get('/api/v1/dashboard/overview')
        .set('Origin', 'https://tani-pilot.vercel.app');
      expect(prodRes.status).toBe(401);
      expect(prodRes.headers['access-control-allow-origin']).toBe('https://tani-pilot.vercel.app');

      const previewRes = await request(app.getHttpServer())
        .get('/api/v1/dashboard/overview')
        .set('Origin', 'https://preview.example.com');
      expect(previewRes.status).toBe(401);
      expect(previewRes.headers['access-control-allow-origin']).toBe('https://preview.example.com');
    } finally {
      await app.close();
    }
  });
});

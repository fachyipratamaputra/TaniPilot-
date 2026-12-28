import 'dotenv/config';
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { ExpressAdapter } from '@nestjs/platform-express';
import * as express from 'express';
import { AppModule } from '../src/app.module';
import { configureNestApp } from '../src/bootstrap';

let serverPromise: Promise<express.Express> | null = null;

async function bootstrapServer(): Promise<express.Express> {
  const expressApp = express();
  const adapter = new ExpressAdapter(expressApp);
  const app = await NestFactory.create(AppModule, adapter);

  configureNestApp(app);
  await app.init();

  return expressApp;
}

function getServer(): Promise<express.Express> {
  if (!serverPromise) {
    serverPromise = bootstrapServer().catch((error) => {
      // Hapus cache bila init gagal agar invocation berikutnya dapat mencoba ulang.
      serverPromise = null;
      throw error;
    });
  }
  return serverPromise;
}

export default async function handler(
  req: express.Request,
  res: express.Response,
): Promise<void> {
  const server = await getServer();
  server(req, res);
}

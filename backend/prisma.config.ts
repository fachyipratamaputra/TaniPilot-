import 'dotenv/config';
import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  datasource: {
    // Fallback placeholder allows `prisma generate` before DATABASE_URL is configured
    url: process.env.DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:5432/tanipilot?schema=public',
  },
});

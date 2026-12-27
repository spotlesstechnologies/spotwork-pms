import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  // Not needed for `prisma generate`, so an unset value must not throw here.
  datasource: { url: process.env.DATABASE_URL ?? '' },
});

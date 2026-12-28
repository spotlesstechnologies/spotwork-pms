import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { randomBytes } from 'node:crypto';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import type TestAgent from 'supertest/lib/agent.js';
import { inject } from 'vitest';
import webPush from 'web-push';
import { AppModule } from '../../src/app.module.js';
import { setupApp } from '../../src/app.setup.js';
import { syncCatalog } from '../../src/cli/catalog-sync.js';
import { devEmail, seedDevelopmentData } from '../../src/cli/dev-data.js';
import type { ClientApp } from '../../src/generated/prisma/client.js';
import { SessionService } from '../../src/identity/session.service.js';
import { LOCAL_MAIL_DIR } from '../../src/mail/mail.service.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';

export const ORIGIN = 'http://localhost:3000';

/** Boots the real application against a private copy of the migrated database. */
export async function createTestApp(settings: Record<string, string> = {}) {
  const storage = await mkdtemp(join(tmpdir(), 'spotwork-test-'));
  const template = new URL(inject('templateUrl'));
  const name = `t_${randomBytes(6).toString('hex')}`;
  const admin = new URL(template);
  admin.pathname = '/postgres';
  await runSql(admin.href, `CREATE DATABASE ${name} TEMPLATE ${template.pathname.slice(1)}`);
  const url = new URL(template);
  url.pathname = `/${name}`;

  const vapid = webPush.generateVAPIDKeys();
  Object.assign(process.env, {
    NODE_ENV: 'test',
    DATABASE_URL: url.href,
    JWT_SECRET: randomBytes(48).toString('base64'),
    RATE_LIMIT_DEFAULT: '100000',
    RATE_LIMIT_AUTH: '100000',
    SMTP_URL: '',
    VAPID_PUBLIC_KEY: vapid.publicKey,
    VAPID_PRIVATE_KEY: vapid.privateKey,
    LOG_LEVEL: 'silent',
    STORAGE_DIR: storage,
    AZURE_STORAGE_CONNECTION_STRING: '',
    CLAMAV_HOST: '',
    ANTHROPIC_API_KEY: '',
    ANTHROPIC_BASE_URL: '',
    ...settings,
  });

  const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = setupApp(module.createNestApplication<NestExpressApplication>({ bodyParser: false }));
  await app.listen(0);
  const prisma = app.get(PrismaService);
  await syncCatalog(prisma);
  const seed = await seedDevelopmentData(prisma);
  const http = () => request(app.getHttpServer());

  return {
    app,
    prisma,
    storage,
    seed,
    http,
    agent: (): TestAgent => request.agent(app.getHttpServer()),
    userId: (firstName: string) => seed.users.get(firstName)!,
    roleId: async (key: string) => (await prisma.role.findFirstOrThrow({ where: { key, isSystem: true } })).id,
    /** A caller with a live session. Sign-in itself is covered by auth.spec.ts. */
    as: async (firstName: string, client: ClientApp = 'ADMIN') => {
      const { accessToken } = await app
        .get(SessionService)
        .create(prisma, seed.users.get(firstName)!, client);
      const call = (method: 'get' | 'post' | 'patch' | 'delete') => (path: string, body?: object) => {
        const req = http()[method](`/api/v1${path}`).set('Authorization', `Bearer ${accessToken}`);
        return body ? req.send(body) : req;
      };
      const upload = (name: string, body: Buffer | string, extra = '') =>
        http().post(`/api/v1/files?name=${encodeURIComponent(name)}${extra}`).set('Authorization', `Bearer ${accessToken}`).type('application/octet-stream').send(Buffer.from(body));
      return { get: call('get'), post: call('post'), patch: call('patch'), delete: call('delete'), upload };
    },
    close: async () => {
      await app.close();
      await rm(storage, { recursive: true, force: true });
    },
  };
}

export type TestApp = Awaited<ReturnType<typeof createTestApp>>;

async function runSql(url: string, sql: string) {
  const { default: pg } = await import('pg');
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    // Two workers cloning at the same instant collide on the template; take turns.
    await client.query('SELECT pg_advisory_lock(727001)');
    await client.query(sql);
  } finally {
    await client.end();
  }
}

/** Messages from earlier runs are still in the folder. */
const STARTED = Date.now();

/** The one-time token from the newest message sent to an address during this run. */
export async function latestMailToken(to: string): Promise<string> {
  for (let attempt = 0; attempt < 50; attempt++) {
    const files = (await readdir(LOCAL_MAIL_DIR).catch(() => [])).filter((f) => f.endsWith(`-${to}.txt`) && parseInt(f) >= STARTED).sort();
    const newest = files.at(-1);
    const token = newest && (await readFile(join(LOCAL_MAIL_DIR, newest), 'utf8')).match(/#(\S+)/)?.[1];
    if (token) return token;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`No message for ${to}`);
}

export { devEmail };

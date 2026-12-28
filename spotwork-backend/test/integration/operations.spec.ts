import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomBytes } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { grantAppRole } from '../../src/cli/app-role.js';
import { ENV, type Env } from '../../src/config/env.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { HousekeepingService } from '../../src/system/housekeeping.service.js';
import { createTestApp, type TestApp } from '../support/app.js';

const TOKEN = 'a-key-for-monitoring-only';
let t: TestApp;
beforeAll(async () => {
  t = await createTestApp({ MONITOR_TOKEN: TOKEN });
});
afterAll(() => t.close());

describe('the role SpotWork works with', () => {
  it('reads and writes, but cannot change tables or the audit log', async () => {
    const env = t.app.get<Env>(ENV);
    const [role, password] = [`app_${randomBytes(4).toString('hex')}`, `it's "odd" ${randomBytes(12).toString('hex')}`];
    // Repeating it, as each release does, is harmless.
    await grantAppRole(t.prisma, role, password);
    await grantAppRole(t.prisma, role, password);
    const url = new URL(env.DATABASE_URL);
    url.username = role;
    url.password = encodeURIComponent(password);
    const app = new PrismaService({ ...env, DATABASE_URL: url.href });
    try {
      await app.auditLog.create({ data: { action: 'test.done', resourceType: 'test' } });
      expect(await app.auditLog.count()).toBeGreaterThan(0);
      const seun = t.userId('seun');
      await app.user.update({ where: { id: seun }, data: { failedLoginCount: 0 } });
      const refused = [
        'DROP TRIGGER "AuditLog_append_only" ON "AuditLog"',
        'ALTER TABLE "AuditLog" DISABLE TRIGGER ALL',
        'DELETE FROM "AuditLog"',
        'TRUNCATE "AuditLog"',
        'CREATE TABLE mine (a int)',
        'DELETE FROM "_prisma_migrations"',
      ];
      for (const sql of refused) await expect(app.$executeRawUnsafe(sql), sql).rejects.toThrow(/permission denied|must be owner/);
    } finally {
      await app.$disconnect();
      await t.prisma.$executeRawUnsafe(`DROP OWNED BY ${role}`);
      await t.prisma.$executeRawUnsafe(`DROP ROLE ${role}`);
    }
  });
});

describe('clearing up', () => {
  it('removes old records of signing in, keeps each person’s last, and leaves the audit log alone', async () => {
    const userId = t.userId('emeka');
    const old = new Date(Date.now() - 200 * 86_400_000);
    const session = () => t.prisma.session.create({ data: { userId, client: 'WORKSPACE', tokenHash: randomBytes(32).toString('hex'), createdAt: old, expiresAt: old } });
    const [first, last] = [await session(), await session()];
    await t.prisma.loginAttempt.createMany({ data: [{ email: 'x@spotwork.example', client: 'WORKSPACE', succeeded: false, reason: 'password', createdAt: old }, { email: 'x@spotwork.example', client: 'WORKSPACE', succeeded: false, reason: 'password' }] });
    const audit = await t.prisma.auditLog.count();
    await t.app.get(HousekeepingService).tidy();
    const kept = (await t.prisma.session.findMany({ where: { userId } })).map((s) => s.id);
    expect(kept).toContain(last.id);
    expect(kept).not.toContain(first.id);
    expect(await t.prisma.loginAttempt.count({ where: { email: 'x@spotwork.example' } })).toBe(1);
    expect(await t.prisma.auditLog.count()).toBe(audit);
  });
});

describe('monitoring', () => {
  const ask = (path: string, token?: string) => {
    const req = t.http().get(`/api/v1/health/${path}`);
    return token ? req.set('Authorization', `Bearer ${token}`) : req;
  };
  it('answers only to its own key', async () => {
    await ask('checks').expect(404);
    await ask('metrics', 'something else').expect(404);
    await ask('checks', TOKEN).expect(200);
  });

  it('says what is wrong, and an administrator sees the same', async () => {
    const env = t.app.get<Env>(ENV);
    env.BACKUP_STATUS_FILE = join(t.storage, 'backup.json');
    const { body } = await ask('checks', TOKEN).expect(503);
    expect(body).toMatchObject({ code: 'NEEDS_ATTENTION', message: 'Backup: There has been none yet.' });
    const ceo = await t.as('adaeze');
    const { checks } = (await ceo.get('/system/status').expect(200)).body;
    expect(checks.find((c: any) => c.name === 'Backup').state).toBe('BAD');
    expect((await ask('metrics', TOKEN).expect(200)).text).toContain('spotwork_check_bad{check="Backup"} 1');

    await writeFile(env.BACKUP_STATUS_FILE, JSON.stringify({ finishedAt: new Date() }));
    await ask('checks', TOKEN).expect(200);
    const { text } = await ask('metrics', TOKEN);
    expect(text).toMatch(/spotwork_http_requests_total\{status="2xx"\} [1-9]/);
    expect(text).not.toMatch(/spotwork\.example|adaeze/i);
  });
});

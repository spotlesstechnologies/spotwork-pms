import { afterAll, beforeAll, expect, it } from 'vitest';
import { DEV_PASSWORD } from '../../src/cli/dev-data.js';
import { createTestApp, type TestApp } from '../support/app.js';

let t: TestApp;
beforeAll(async () => {
  t = await createTestApp();
});
afterAll(() => t.close());

it('gives someone their own data after asking for the password, without secrets or unshared words of others', async () => {
  const [seun, chidi] = [t.userId('seun'), t.userId('chidi')];
  const channel = await t.prisma.channel.findFirstOrThrow();
  const top = await t.prisma.message.aggregate({ where: { channelId: channel.id }, _max: { seq: true } });
  const say = (authorId: string, body: string, n: number) => t.prisma.message.create({ data: { channelId: channel.id, seq: (top._max.seq ?? 0) + n, clientId: crypto.randomUUID(), authorId, body } });
  await say(seun, 'Written by Seun', 1);
  await say(chidi, 'Written by Chidi', 2);
  await t.prisma.performanceReview.create({ data: { personId: seun, reviewerId: chidi, startDate: new Date('2026-01-01'), endDate: new Date('2026-03-31'), selfText: 'My own words', growth: 'Not shared yet' } });
  const me = await t.as('seun', 'WORKSPACE');

  const wrong = await me.post('/auth/my-data', { password: 'something else' }).expect(400);
  expect(wrong.body.code).toBe('WRONG_PASSWORD');
  const { body } = await me.post('/auth/my-data', { password: DEV_PASSWORD }).expect(200);
  const rows = (name: string) => body.sections.find((s: any) => s.name === name).rows;
  expect(rows('Profile')[0]).toMatchObject({ firstName: 'Seun' });
  expect(rows('Messages').map((m: any) => m.body)).toContain('Written by Seun');
  expect(rows('Reviews')).toEqual([expect.objectContaining({ selfText: 'My own words' })]);
  const all = JSON.stringify(body);
  for (const hidden of ['Written by Chidi', 'Not shared yet', 'passwordHash', 'tokenHash', '$argon2']) expect(all).not.toContain(hidden);
  expect(await t.prisma.auditLog.count({ where: { actorId: seun, action: 'account.data_downloaded' } })).toBe(1);
});

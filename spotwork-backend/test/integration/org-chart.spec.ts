import { afterAll, beforeAll, expect, it } from 'vitest';
import { createTestApp, type TestApp } from '../support/app.js';

let t: TestApp;
beforeAll(async () => {
  t = await createTestApp();
});
afterAll(() => t.close());

const chart = async (name: string, query = '') => (await (await t.as(name)).get(`/employees/chart${query}`).expect(200)).body.items as { id: string; managerId: string | null }[];
const has = (items: { id: string }[], name: string) => items.some((p) => p.id === t.userId(name));

it('shows leaders everyone who works here, with the line to their manager', async () => {
  const all = await chart('halima');
  expect(all.length).toBe(await t.prisma.user.count({ where: { status: 'ACTIVE' } }));
  expect(has(all, 'dayo')).toBe(false);
  expect(all.find((p) => p.id === t.userId('chidi'))?.managerId).toBe(t.userId('ngozi'));
  expect(JSON.stringify(all)).not.toMatch(/email|phone|startDate/);
});

it('shows staff their own company, and the people they report to', async () => {
  const own = await chart('seun');
  expect(has(own, 'seun')).toBe(true);
  const { managerId } = await t.prisma.employeeProfile.findUniqueOrThrow({ where: { userId: t.userId('seun') } });
  expect(own.some((p) => p.id === managerId)).toBe(true);
  expect(has(own, 'bola')).toBe(false);
});

it('can be limited to one company', async () => {
  const seat = await t.prisma.membership.findFirstOrThrow({ where: { userId: t.userId('bola'), isPrimary: true } });
  const one = await chart('halima', `?organisationId=${seat.organisationId}`);
  expect(has(one, 'bola')).toBe(true);
  expect(has(one, 'seun')).toBe(false);
});

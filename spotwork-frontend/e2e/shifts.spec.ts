import { expect, test } from '@playwright/test';
import { expectAccessible, signIn, watchForErrors } from '../src/shared/testing/e2e';

test('someone sees their shifts and offers for an open one', async ({ page, request }) => {
  const noErrors = watchForErrors(page);
  const api = 'http://localhost:4100/api/v1';
  const login = await request.post(`${api}/auth/login`, { data: { email: 'halima@spotwork.example', password: 'violet-harbour-lantern-42', client: 'ADMIN' }, headers: { origin: 'http://localhost:3101' } });
  expect(login.ok()).toBe(true);
  const headers = { authorization: `Bearer ${((await login.json()) as { accessToken: string }).accessToken}` };
  const person = ((await (await request.get(`${api}/employees?search=yetunde`, { headers })).json()) as { items: { id: string; memberships: { organisation: { id: string } }[] }[] }).items[0]!;
  const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
  const times = { startMinute: 1320, endMinute: 1800, breakMinutes: 30 };
  const organisationId = person.memberships[0]!.organisation.id;
  expect((await request.post(`${api}/shifts`, { headers, data: { ...times, name: 'Night dispatch', userId: person.id, days: [day(2)] } })).status()).toBe(204);
  expect((await request.post(`${api}/shifts`, { headers, data: { ...times, name: 'Rider support', organisationId, days: [day(5)] } })).status()).toBe(204);
  for (const n of [2, 5]) expect((await request.post(`${api}/shifts/publish`, { headers, data: { day: day(n) } })).status()).toBe(200);

  await signIn(page, 'yetunde');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Shifts' }).click();
  const mine = page.getByRole('table', { name: 'My shifts' });
  await expect(mine).toContainText('22:00 to 06:00, next day');
  await expect(mine).toContainText('Night dispatch');
  await page.getByRole('button', { name: /^I would take it: Rider support/ }).click();
  await expect(page.getByRole('button', { name: /^Take back my offer: Rider support/ })).toBeVisible();
  await expectAccessible(page, 'ws-shifts');
  noErrors();
});

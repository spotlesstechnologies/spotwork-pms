import { expect, test } from '@playwright/test';
import { expectAccessible, signIn, watchForErrors } from '../src/shared/testing/e2e';

test('two colleagues swap shifts, the planner agrees, and the calendar follows', async ({ browser, request }) => {
  test.setTimeout(150_000);
  const api = 'http://localhost:4100/api/v1';
  const login = await request.post(`${api}/auth/login`, { data: { email: 'halima@spotwork.example', password: 'violet-harbour-lantern-42', client: 'ADMIN' }, headers: { origin: 'http://localhost:3101' } });
  const headers = { authorization: `Bearer ${((await login.json()) as { accessToken: string }).accessToken}` };
  type Found = { items: { id: string; firstName: string; lastName: string; memberships: { isPrimary: boolean; organisation: { id: string }; department: { id: string } | null }[] }[] };
  const { items: people } = (await (await request.get(`${api}/employees?pageSize=100&status=ACTIVE`, { headers })).json()) as Found;
  const seat = (p: Found['items'][0]) => p.memberships.find((m) => m.isPrimary)!;
  const one = people.find((p) => p.firstName === 'Seun')!;
  const other = people.find((p) => p.id !== one.id && p.firstName !== 'Halima' && seat(p).organisation.id === seat(one).organisation.id && seat(p).department?.id === seat(one).department?.id)!;
  const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
  const plan = async (userId: string, n: number, name: string) => {
    expect((await request.post(`${api}/shifts`, { headers, data: { startMinute: 360, endMinute: 720, breakMinutes: 0, name, userId, days: [day(n)] } })).status()).toBe(204);
    await request.post(`${api}/shifts/publish`, { headers, data: { day: day(n) } });
  };
  await plan(one.id, 3, 'Early counter');
  await plan(other.id, 4, 'Early stock');

  const asks = await (await browser.newContext()).newPage();
  const noErrors = watchForErrors(asks);
  await signIn(asks, 'seun');
  await asks.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Shifts' }).click();
  await asks.getByRole('button', { name: /^Swap Early counter/ }).click();
  const dialog = asks.getByRole('dialog');
  await dialog.getByLabel('Colleague').selectOption(other.id);
  await dialog.getByLabel('You take in return').selectOption({ index: 1 });
  await dialog.getByLabel('Note').fill('I have a wedding that day');
  await expectAccessible(asks, 'ws-swap-ask');
  await dialog.getByRole('button', { name: 'Ask', exact: true }).click();
  const swaps = asks.getByRole('table', { name: 'Swaps of shifts' });
  await expect(swaps).toContainText('Waits for an answer');
  await expect(asks.getByRole('button', { name: /^Swap Early counter/ })).toHaveCount(0);

  const answers = await (await browser.newContext()).newPage();
  await signIn(answers, other.firstName.toLowerCase());
  await answers.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Shifts' }).click();
  await expect(answers.getByRole('table', { name: 'Swaps of shifts' })).toContainText('I have a wedding that day');
  await expectAccessible(answers, 'ws-swap-answer');
  await answers.getByRole('button', { name: /^Agree: Early counter/ }).click();
  await answers.getByRole('dialog').getByRole('button', { name: 'Agree' }).click();
  await expect(answers.getByRole('table', { name: 'Swaps of shifts' })).toContainText('Waits for whoever plans');

  const { items: waiting } = (await (await request.get(`${api}/shifts/swaps`, { headers })).json()) as { items: { id: string; shift: { name: string } }[] };
  const swap = waiting.find((s) => s.shift.name === 'Early counter')!;
  expect((await request.post(`${api}/shifts/swaps/${swap.id}/decide`, { headers, data: { approve: true } })).status()).toBe(204);
  await asks.reload();
  await expect(swaps).toContainText('Swapped');
  await expect(asks.getByRole('table', { name: 'My shifts' })).toContainText('Early stock');
  await expect(asks.getByRole('table', { name: 'My shifts' })).not.toContainText('Early counter');

  await asks.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Calendar' }).click();
  const entry = asks.getByRole('main').getByRole('link', { name: /Shift: .*Early stock/ });
  await expect(asks.getByRole('heading', { name: 'Calendar', level: 1 })).toBeVisible();
  // In four days it may be next month, which this month's page shows only when their weeks meet.
  if (!day(4).startsWith(day(0).slice(0, 7))) await asks.getByRole('button', { name: 'Next month' }).click();
  await expect(entry).toBeVisible();
  await expectAccessible(asks, 'ws-calendar-shift');
  noErrors();
});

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

import { expect, test } from '@playwright/test';
import { expectAccessible, signIn, watchForErrors } from '../src/shared/testing/e2e';

test('whoever plans for both decides on a swap', async ({ page, request }) => {
  const noErrors = watchForErrors(page);
  const api = 'http://localhost:4100/api/v1';
  const headersOf = async (name: string, client: 'ADMIN' | 'WORKSPACE') => {
    const res = await request.post(`${api}/auth/login`, { data: { email: `${name}@spotwork.example`, password: 'violet-harbour-lantern-42', client }, headers: { origin: client === 'ADMIN' ? 'http://localhost:3101' : 'http://localhost:3100' } });
    return { authorization: `Bearer ${((await res.json()) as { accessToken: string }).accessToken}` };
  };
  const hr = await headersOf('halima', 'ADMIN');
  const seun = await headersOf('seun', 'WORKSPACE');
  const { id } = (await (await request.get(`${api}/auth/me`, { headers: seun })).json()) as { id: string };
  const day = new Date(Date.now() + 9 * 86_400_000).toISOString().slice(0, 10);
  expect((await request.post(`${api}/shifts`, { headers: hr, data: { startMinute: 300, endMinute: 420, breakMinutes: 0, name: 'Dawn delivery', userId: id, days: [day] } })).status()).toBe(204);
  await request.post(`${api}/shifts/publish`, { headers: hr, data: { day } });
  const { items } = (await (await request.get(`${api}/shifts/mine`, { headers: seun })).json()) as { items: { id: string; name: string }[] };
  const shift = items.find((s) => s.name === 'Dawn delivery')!;
  const { items: people } = (await (await request.get(`${api}/shifts/${shift.id}/colleagues`, { headers: seun })).json()) as { items: { person: { id: string; firstName: string } }[] };
  const colleague = people.find((p) => p.person.firstName !== 'Halima')!.person;
  expect((await request.post(`${api}/shifts/${shift.id}/swap`, { headers: seun, data: { userId: colleague.id, note: 'Exam that morning' } })).status()).toBe(204);
  const theirs = await headersOf(colleague.firstName.toLowerCase(), 'WORKSPACE');
  const { items: asked } = (await (await request.get(`${api}/shifts/swaps/mine`, { headers: theirs })).json()) as { items: { id: string; shift: { name: string } }[] };
  expect((await request.post(`${api}/shifts/swaps/${asked.find((s) => s.shift.name === 'Dawn delivery')!.id}/answer`, { headers: theirs, data: { accept: true } })).status()).toBe(204);

  await signIn(page, 'halima');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Shift Planning' }).click();
  const swaps = page.getByRole('table', { name: 'Swaps to decide' });
  await expect(swaps).toContainText('Exam that morning');
  await expectAccessible(page, 'ad-swaps');
  await swaps.getByRole('row', { name: /Dawn delivery/ }).getByRole('button', { name: /^Agree/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Agree' }).click();
  await expect(page.getByText('The shifts were swapped')).toBeVisible();
  await expect(page.getByText('Exam that morning')).toHaveCount(0);
  noErrors();
});

test('a week is planned, published and copied', async ({ page }) => {
  test.setTimeout(120_000);
  const noErrors = watchForErrors(page);
  await signIn(page, 'halima');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Shift Planning' }).click();
  await expect(page.getByRole('heading', { name: 'Shift planning', exact: true })).toBeVisible();
  // Far enough ahead that nothing else is planned there.
  for (let i = 0; i < 6; i++) await page.getByRole('button', { name: 'Later week' }).click();
  const plan = page.getByRole('table', { name: 'Shifts of the week' });
  const dialog = page.getByRole('dialog');
  await plan.getByRole('button', { name: /^Add a shift for Chidi Okafor/ }).first().click();
  await dialog.getByLabel('What for').fill('Kitchen');
  await dialog.getByRole('checkbox').nth(1).check();
  await expectAccessible(page, 'ad-shifts-add');
  await dialog.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(plan.getByRole('button', { name: /Kitchen, draft/ })).toHaveCount(2);

  await page.getByRole('button', { name: 'Add an open shift' }).click();
  await dialog.getByLabel('What for').fill('Stock count');
  await dialog.getByLabel('To', { exact: true }).fill('02:00');
  await dialog.getByLabel('From', { exact: true }).fill('20:00');
  await dialog.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByRole('table', { name: 'Open shifts', exact: true })).toContainText('20:00 to 02:00, next day');
  await expectAccessible(page, 'ad-shifts');

  await page.getByRole('button', { name: 'Publish 3 drafts' }).click();
  await dialog.getByRole('button', { name: 'Publish' }).click();
  await expect(plan.getByRole('button', { name: /Kitchen, draft/ })).toHaveCount(0);
  await expect(plan.getByRole('button', { name: /Kitchen/ })).toHaveCount(2);

  await page.getByRole('button', { name: 'Later week' }).click();
  await expect(plan.getByRole('button', { name: /Kitchen/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Copy last week' }).click();
  await dialog.getByRole('button', { name: 'Copy' }).click();
  await expect(plan.getByRole('button', { name: /Kitchen, draft/ })).toHaveCount(2);
  await plan.getByRole('button', { name: /Kitchen, draft/ }).first().click();
  await dialog.getByRole('button', { name: 'Delete this shift' }).click();
  await page.getByRole('dialog', { name: 'Delete this shift?' }).getByRole('button', { name: 'Delete' }).click();
  await expect(plan.getByRole('button', { name: /Kitchen, draft/ })).toHaveCount(1);
  noErrors();
});

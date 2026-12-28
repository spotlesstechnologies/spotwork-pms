import { expect, test } from '@playwright/test';
import { expectAccessible, signIn, watchForErrors } from '../src/shared/testing/e2e';

test('someone new ticks the steps that are theirs', async ({ page, request }) => {
  const noErrors = watchForErrors(page);
  const api = 'http://localhost:4100/api/v1';
  const login = await request.post(`${api}/auth/login`, { data: { email: 'halima@spotwork.example', password: 'violet-harbour-lantern-42', client: 'ADMIN' }, headers: { origin: 'http://localhost:3101' } });
  expect(login.ok()).toBe(true);
  const headers = { authorization: `Bearer ${((await login.json()) as { accessToken: string }).accessToken}` };
  const people = (await (await request.get(`${api}/employees?search=yetunde`, { headers })).json()) as { items: { id: string }[] };
  const day = new Date().toISOString().slice(0, 10);
  expect((await request.post(`${api}/staff-checklists`, { headers, data: { userId: people.items[0]!.id, kind: 'JOINING', day } })).status()).toBe(201);

  await signIn(page, 'yetunde');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Joining & Leaving' }).click();
  const steps = page.getByRole('list', { name: 'Your steps' });
  await expect(steps.getByRole('listitem')).toHaveCount(2);
  await steps.getByRole('checkbox', { name: 'Done: Complete your profile' }).check();
  await expect(steps).toContainText('Done ');
  await steps.getByRole('button', { name: 'Add note: Read the company policies' }).click();
  await page.getByRole('dialog').getByLabel('Note').fill('Halfway through');
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(steps).toContainText('Note: Halfway through');
  await expectAccessible(page, 'ws-checklist');
  await page.reload();
  await expect(steps.getByRole('checkbox', { name: 'Done: Complete your profile' })).toBeChecked();
  noErrors();
});

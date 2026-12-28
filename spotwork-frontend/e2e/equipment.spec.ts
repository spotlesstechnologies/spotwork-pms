import { expect, test } from '@playwright/test';
import { expectAccessible, signIn, watchForErrors } from '../src/shared/testing/e2e';

test('someone confirms the phone they were given', async ({ page, request }) => {
  const noErrors = watchForErrors(page);
  const api = 'http://localhost:4100/api/v1';
  const login = await request.post(`${api}/auth/login`, { data: { email: 'halima@spotwork.example', password: 'violet-harbour-lantern-42', client: 'ADMIN' }, headers: { origin: 'http://localhost:3101' } });
  expect(login.ok()).toBe(true);
  const headers = { authorization: `Bearer ${((await login.json()) as { accessToken: string }).accessToken}` };
  const person = ((await (await request.get(`${api}/employees?search=yetunde`, { headers })).json()) as { items: { id: string; memberships: { organisation: { id: string } }[] }[] }).items[0]!;
  const made = (await (await request.post(`${api}/equipment`, { headers, data: { organisationId: person.memberships[0]!.organisation.id, tag: 'PH-300', name: 'Samsung Galaxy A15', kind: 'PHONE' } })).json()) as { id: string };
  expect((await request.post(`${api}/equipment/${made.id}/give`, { headers, data: { userId: person.id, note: 'With SIM card' } })).status()).toBe(200);

  await signIn(page, 'yetunde');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'My Equipment' }).click();
  const list = page.getByRole('list', { name: 'What you have' });
  await expect(list).toContainText('number PH-300');
  await list.getByRole('button', { name: 'I have Samsung Galaxy A15, number PH-300' }).click();
  await expect(list).toContainText('You confirmed it');
  await expectAccessible(page, 'ws-equipment');
  noErrors();
});

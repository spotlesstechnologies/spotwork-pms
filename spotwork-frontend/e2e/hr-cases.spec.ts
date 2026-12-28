import { expect, test } from '@playwright/test';
import { expectAccessible, PASSWORD, signIn, watchForErrors } from '../src/shared/testing/e2e';

test('someone writes to HR in confidence', async ({ page }) => {
  const noErrors = watchForErrors(page);
  await signIn(page, 'yetunde');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Talk to HR' }).click();
  await page.getByRole('button', { name: 'Write to HR' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('In a few words').fill('Hours in my contract');
  await dialog.getByLabel('Who should read it?').selectOption({ label: 'Only Halima Sani' });
  await dialog.getByLabel('What is it about?').fill('My contract says 35 hours, and I am planned for 40.');
  await expectAccessible(page, 'ws-hr-write');
  await dialog.getByRole('button', { name: 'Send' }).click();

  await expect(page.getByRole('heading', { name: 'Hours in my contract' })).toBeVisible();
  await page.getByRole('button', { name: 'Write', exact: true }).click();
  await dialog.getByLabel('Your words').fill('I can bring the signed copy.');
  await dialog.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByRole('list', { name: 'What was written' })).toContainText('I can bring the signed copy.');
  await expectAccessible(page, 'ws-hr-case');
  await page.getByRole('main').getByRole('link', { name: 'Talk to HR' }).click();
  await expect(page.getByRole('table', { name: 'Between you and HR' })).toContainText('Hours in my contract');
  noErrors();
});

test('older messages with HR are hidden after a link that someone else made', async ({ page, request }) => {
  const noErrors = watchForErrors(page);
  const api = 'http://localhost:4100/api/v1';
  const login = async (name: string, client: string) => {
    const res = await request.post(`${api}/auth/login`, { data: { email: `${name}@spotwork.example`, password: PASSWORD, client }, headers: { origin: client === 'ADMIN' ? 'http://localhost:3101' : 'http://localhost:3100' } });
    return { authorization: `Bearer ${((await res.json()) as { accessToken: string }).accessToken}` };
  };
  // Nobody else in these tests signs in as Grace, whose password changes here.
  const grace = await login('grace', 'WORKSPACE');
  const { id } = (await (await request.post(`${api}/hr-cases/mine`, { headers: grace, data: { title: 'About a colleague', text: 'In confidence.' } })).json()) as { id: string };
  const me = (await (await request.get(`${api}/auth/me`, { headers: grace })).json()) as { id: string };
  const { url } = (await (await request.post(`${api}/employees/${me.id}/password/link`, { headers: await login('halima', 'ADMIN') })).json()) as { url: string };
  const chosen = 'copper-meadow-signal-88';
  expect((await request.post(`${api}/auth/password/reset`, { data: { token: url.split('#')[1], password: chosen } })).status()).toBe(204);

  await signIn(page, 'grace', chosen);
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Talk to HR' }).click();
  await expect(page.getByText('stays hidden')).toBeVisible();
  await expect(page.getByText('About a colleague')).toHaveCount(0);
  await expectAccessible(page, 'ws-hr-hidden');
  await page.goto(`/hr-cases/${id}`);
  await expect(page.getByText('stays hidden')).toBeVisible();

  await page.getByRole('button', { name: 'Enter my earlier password' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Earlier password').fill(chosen);
  await dialog.getByRole('button', { name: 'Show older messages' }).click();
  await expect(dialog.getByText('That is not the password you had before the link.')).toBeVisible();
  await expectAccessible(page, 'ws-hr-earlier-password');
  await dialog.getByLabel('Earlier password').fill(PASSWORD);
  await dialog.getByRole('button', { name: 'Show older messages' }).click();
  await expect(page.getByRole('heading', { name: 'About a colleague' })).toBeVisible();
  await expect(page.getByText('stays hidden')).toHaveCount(0);
  noErrors();
});

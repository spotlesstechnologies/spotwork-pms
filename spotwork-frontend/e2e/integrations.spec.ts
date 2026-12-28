import { expect, test } from '@playwright/test';
import { createHmac } from 'node:crypto';
import { expectAccessible, signIn, watchForErrors } from '../src/shared/testing/e2e';

const API = process.env.API_URL ?? 'http://localhost:4100';

test('a repository is connected, and a commit appears on the task it names', async ({ page, request }) => {
  test.setTimeout(120_000);
  const noErrors = watchForErrors(page);
  await signIn(page, 'chidi');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Projects', exact: true }).click();
  await page.getByRole('link', { name: 'Checkout refresh' }).first().click();
  await expect(page.getByRole('navigation', { name: 'Project views' })).toBeVisible();
  const project = page.url().split('?')[0]!;
  await page.goto(`${project}?view=about`);
  const list = page.getByRole('list', { name: 'Repositories' });
  const dialog = page.getByRole('dialog');
  await page.getByRole('button', { name: 'Connect a repository' }).click();
  await dialog.getByRole('button', { name: 'Continue' }).click();
  await expect(dialog.getByLabel('Address', { exact: true })).toHaveValue(/\/api\/v1\/integrations\/code\//);
  const [address, secret] = [await dialog.getByLabel('Address', { exact: true }).inputValue(), await dialog.getByLabel('Secret', { exact: true }).inputValue()];
  await expect(dialog).toContainText('application/json');
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(list).toContainText('Configuration required');

  // What GitHub would send.
  const send = (event: string, body: object) => {
    const data = JSON.stringify(body);
    return request.post(address, { data, headers: { 'content-type': 'application/json', 'x-github-event': event, 'x-hub-signature-256': `sha256=${createHmac('sha256', secret).update(data).digest('hex')}` } });
  };
  const repository = { full_name: 'spotless/checkout' };
  expect((await send('ping', { repository })).status()).toBe(204);
  await page.reload();
  await expect(list).toContainText('Connected');
  await expectAccessible(page, 'ws-repositories');
  await page.getByRole('heading', { name: 'Repositories' }).scrollIntoViewIfNeeded();
  if (process.env.SCREENSHOTS) await page.screenshot({ path: `${process.env.SCREENSHOTS}/ws-repositories-panel.png` });

  await page.goto(`${project}?view=list`);
  const link = page.getByRole('table', { name: 'Tasks' }).getByRole('link').first();
  const path = (await link.getAttribute('href'))!;
  await link.click();
  await expect(page.getByRole('heading', { name: 'Description' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Code', exact: true })).toHaveCount(0);
  const ref = /[A-Z]+-\d+/.exec(path)![0];
  const commit = { id: 'a1b2c3d'.padEnd(40, '0'), message: `${ref} keep the basket when the page reloads`, url: 'https://github.com/spotless/checkout/commit/a1b2c3d', timestamp: '2027-01-04T10:00:00Z', author: { name: 'Seun Alabi' } };
  expect((await send('push', { ref: 'refs/heads/main', repository, commits: [commit] })).status()).toBe(204);
  await page.goto(path);
  await expect(page.getByRole('list', { name: 'Code' })).toContainText('Commit a1b2c3d in spotless/checkout by Seun Alabi');
  await expectAccessible(page, 'ws-task-code');

  await page.goto(`${project}?view=about`);
  await page.getByRole('button', { name: 'Disconnect spotless/checkout' }).click();
  await dialog.getByRole('button', { name: 'Disconnect' }).click();
  await expect(page.getByText('No repository is connected.')).toBeVisible();
  noErrors();
});

test('a person makes a key and an address for their calendar, and ends them', async ({ page, request }) => {
  const noErrors = watchForErrors(page);
  await signIn(page, 'seun');
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
  await page.goto('/settings');
  const dialog = page.getByRole('dialog');
  await page.getByRole('button', { name: 'Make a key' }).click();
  await dialog.getByLabel('What is it for?').fill('Weekly export');
  await dialog.getByRole('button', { name: 'Make the key' }).click();
  await expect(dialog.getByLabel('Key', { exact: true })).toHaveValue(/^sw_/);
  const headers = { Authorization: `Bearer ${await dialog.getByLabel('Key', { exact: true }).inputValue()}` };
  expect((await request.get(`${API}/api/v1/projects`, { headers })).status()).toBe(200);
  expect((await request.get(`${API}/api/v1/chat/channels`, { headers })).status()).toBe(403);
  await dialog.getByRole('button', { name: 'Close' }).click();

  await page.getByRole('button', { name: 'Get an address' }).click();
  await dialog.getByRole('button', { name: 'Get the address' }).click();
  await expect(dialog.getByLabel('Address', { exact: true })).toHaveValue(/\.ics$/);
  const address = await dialog.getByLabel('Address', { exact: true }).inputValue();
  const calendar = await request.get(address);
  expect(await calendar.text()).toContain('BEGIN:VCALENDAR');
  await dialog.getByRole('button', { name: 'Close' }).click();
  await page.reload();
  await expect(page.getByRole('list', { name: 'Your keys' })).toContainText('last used');
  await expectAccessible(page, 'ws-connections');
  await page.getByRole('heading', { name: 'Keys for programs' }).scrollIntoViewIfNeeded();
  if (process.env.SCREENSHOTS) await page.screenshot({ path: `${process.env.SCREENSHOTS}/ws-connections-panel.png` });

  await page.getByRole('button', { name: 'Stop sharing' }).click();
  await dialog.getByRole('button', { name: 'Stop sharing' }).click();
  await expect(page.getByRole('button', { name: 'Get an address' })).toBeVisible();
  expect((await request.get(address)).status()).toBe(404);
  await page.getByRole('button', { name: 'End Weekly export' }).click();
  await dialog.getByRole('button', { name: 'End the key' }).click();
  await expect(page.getByText('You have no keys.')).toBeVisible();
  expect((await request.get(`${API}/api/v1/projects`, { headers })).status()).toBe(401);
  noErrors();
});

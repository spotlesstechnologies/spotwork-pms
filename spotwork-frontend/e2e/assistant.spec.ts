import { expect, test } from '@playwright/test';
import { expectAccessible, PASSWORD, signIn, watchForErrors } from '../src/shared/testing/e2e';

const API = process.env.API_URL ?? 'http://localhost:4100';

/** As an administrator would in the portal, which has its own test. */
test.beforeAll(async ({ request }) => {
  const { accessToken } = (await (await request.post(`${API}/api/v1/auth/login`, { headers: { origin: 'http://localhost:3101' }, data: { email: 'tunde@spotwork.example', password: PASSWORD, client: 'ADMIN' } })).json()) as { accessToken: string };
  const res = await request.patch(`${API}/api/v1/ai/settings`, { headers: { authorization: `Bearer ${accessToken}` }, data: { enabled: true } });
  expect(res.ok()).toBe(true);
});

test('a question is answered as it is written, and a suggestion waits for a yes', async ({ page }) => {
  test.setTimeout(150_000);
  const noErrors = watchForErrors(page);
  await signIn(page, 'zainab');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'SpotWork AI' }).click();
  await expectAccessible(page, 'ws-assistant-new');
  await page.getByRole('button', { name: 'What should I work on today?' }).click();
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page).toHaveURL(/\/assistant\/[0-9a-f-]{36}$/);
  const messages = page.getByRole('list', { name: 'Messages' });
  await expect(messages.getByRole('link', { name: 'EAT-1' })).toHaveAttribute('href', '/tasks/EAT-1');
  // Other addresses are words, and pictures are never fetched.
  await expect(messages).toContainText('design review (https://elsewhere.example)');
  await expect(messages.getByRole('link')).toHaveCount(1);
  await expect(messages.getByRole('img')).toHaveCount(0);

  const box = page.getByRole('textbox', { name: 'Ask SpotWork AI' });
  await expect(page.getByRole('button', { name: 'Send' })).toBeVisible();
  await box.fill('Pull out the action items');
  await box.press('Enter');
  const card = page.getByRole('region', { name: 'Suggested note' });
  await expect(card).toContainText('ask the bank for a date');
  await expect(card).toContainText('Nothing changes until you accept');
  await expectAccessible(page, 'ws-assistant');
  await card.getByRole('button', { name: 'Keep as a note' }).click();
  await card.getByRole('link', { name: 'Action items of the review' }).click();
  await expect(page.getByText('ask the bank for a date')).toBeVisible();
  noErrors();
});

test('an answer can be stopped, and goes on being written while one looks elsewhere', async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page, 'zainab');
  const main = page.getByRole('navigation', { name: 'Main' });
  await main.getByRole('link', { name: 'SpotWork AI' }).click();
  const box = page.getByRole('textbox', { name: 'Ask SpotWork AI' });
  await box.fill('Tell me a story');
  await box.press('Enter');
  await expect(page.getByText('Part 3 of a long story')).toBeVisible();
  await main.getByRole('link', { name: 'Calendar' }).click();
  await expect(page).toHaveURL(/calendar/);
  await main.getByRole('link', { name: 'SpotWork AI' }).click();
  await page.getByRole('navigation', { name: 'My conversations' }).getByRole('link', { name: /Tell me a story/ }).first().click();
  await expect(page.getByText('Part 8 of a long story')).toBeVisible();
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.getByText('This answer was stopped.')).toBeVisible();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await expect(page).toHaveURL(/\/assistant$/);
});

test('it can be asked from a task', async ({ page }) => {
  await signIn(page, 'seun');
  // Leaving at once would cut the sign-in short.
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
  await page.goto('/tasks/EAT-1');
  await page.getByRole('link', { name: 'Ask SpotWork AI' }).click();
  await expect(page.getByRole('heading', { name: 'About EAT-1' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Write acceptance criteria for this task' })).toBeVisible();
});

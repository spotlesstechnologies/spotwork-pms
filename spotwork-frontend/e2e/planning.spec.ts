import { expect, test } from '@playwright/test';
import { companyToday } from '../src/shared/lib/format';
import { expectAccessible, signIn, watchForErrors } from '../src/shared/testing/e2e';

test('a manager plans with milestones, labels and the calendar', async ({ page }) => {
  test.setTimeout(120_000);
  const noErrors = watchForErrors(page);
  await signIn(page, 'chidi');
  await page.getByRole('link', { name: 'Projects', exact: true }).click();
  await page.getByRole('main').getByRole('link', { name: 'Checkout refresh' }).click();
  const view = (name: string) => page.getByRole('navigation', { name: 'Project views' }).getByRole('link', { name });
  const dialog = page.getByRole('dialog');

  await view('Milestones').click();
  await page.getByRole('button', { name: 'Add milestone' }).click();
  await dialog.getByLabel('Name').fill('public launch');
  await dialog.getByLabel('Due').fill(companyToday());
  await dialog.getByRole('button', { name: 'Add milestone' }).click();
  await expect(dialog.getByText('This project already has one with that name.')).toBeVisible();
  await dialog.getByLabel('Name').fill('Store approval');
  await dialog.getByRole('button', { name: 'Add milestone' }).click();
  await expect(page.getByRole('heading', { name: 'Store approval' })).toBeVisible();
  await expectAccessible(page, 'ws-milestones');

  await view('About and people').click();
  await page.getByRole('button', { name: 'Add label' }).click();
  await dialog.getByLabel('Name').fill('App store');
  await dialog.getByLabel('Violet').check();
  await expectAccessible(page, 'ws-new-label');
  await dialog.getByRole('button', { name: 'Add label' }).click();
  await expect(page.getByRole('button', { name: 'Delete label App store' })).toBeVisible();

  await view('Board').click();
  await page.getByRole('button', { name: 'New task' }).click();
  await dialog.getByLabel('Title').fill('Send the store listing');
  await dialog.getByLabel('Due').fill(companyToday());
  await dialog.getByLabel('Milestone').selectOption({ label: 'Store approval' });
  await dialog.getByLabel('App store').check();
  await dialog.getByLabel('Chidi Okafor').check();
  await dialog.getByRole('button', { name: 'Create task' }).click();
  const cards = page.getByRole('region', { name: 'Board' }).getByRole('listitem').filter({ has: page.getByRole('button', { name: /^Move/ }) });
  await expect(cards.filter({ hasText: 'Send the store listing' })).toContainText('App store');
  expect(await cards.count()).toBeGreaterThan(3);
  await page.getByLabel('Label', { exact: true }).selectOption({ label: 'App store' });
  await expect(cards).toHaveCount(1);
  await expectAccessible(page, 'ws-board-labels');

  await view('Calendar').click();
  await expect(page.getByRole('link', { name: 'Milestone: Store approval' })).toBeVisible();
  await expect(page.getByRole('main').getByRole('link', { name: /Send the store listing/ })).toBeVisible();
  await expectAccessible(page, 'ws-project-calendar');
  const spilling = await page.locator('td').evaluateAll((cells) => cells.filter((c) => c.scrollWidth > c.clientWidth).length);
  expect(spilling, 'days whose entries spill over their edge').toBe(0);

  // From a milestone to exactly its tasks.
  await view('Milestones').click();
  await page.getByRole('link', { name: 'See tasks of Store approval' }).click();
  await expect(page.getByLabel('Milestone', { exact: true })).toHaveValue(/.+/);
  await expect(page.getByRole('status').filter({ hasText: /^1 task$/ })).toBeVisible();
  await page.getByRole('main').getByRole('link', { name: 'Send the store listing' }).click();
  await expect(page.getByRole('list', { name: 'Labels' })).toContainText('App store');

  await page.getByRole('main').getByRole('link', { name: 'Checkout refresh' }).click();
  await view('Milestones').click();
  await page.getByRole('button', { name: 'Complete Store approval' }).click();
  await expect(dialog.getByText('It still has open tasks. They stay open.')).toBeVisible();
  await dialog.getByRole('button', { name: 'Complete milestone' }).click();
  await expect(page.getByRole('button', { name: 'Reopen Store approval' })).toBeVisible();

  // The calendar across projects.
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Calendar' }).click();
  await expect(page.getByRole('link', { name: 'Milestone: Store approval (done)' })).toBeVisible();
  await expect(page.getByRole('main').getByRole('link', { name: /Send the store listing/ })).toBeVisible();
  await expectAccessible(page, 'ws-calendar');
  const month = page.getByRole('main').getByRole('heading', { level: 2 });
  const now = await month.innerText();
  await page.getByRole('button', { name: 'Next month' }).click();
  await expect(month).not.toHaveText(now);
  await page.getByRole('button', { name: 'Today' }).click();
  await expect(month).toHaveText(now);
  noErrors();
});

test('a member uses milestones and labels but cannot change them, and has an agenda on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await signIn(page, 'kelechi');
  await expect(page.getByRole('heading', { name: /^Good \w+, Kelechi$/ })).toBeVisible();
  await page.goto('/calendar');
  const tomorrow = page.getByRole('link', { name: /Collect feedback from ten partner restaurants/ });
  // The task is due tomorrow, which may be next month.
  if (!(await tomorrow.isVisible().catch(() => false))) await page.waitForTimeout(1500);
  if (!(await tomorrow.isVisible())) await page.getByRole('button', { name: 'Next month' }).click();
  await expect(tomorrow).toBeVisible();
  await expect(page.getByRole('table')).toHaveCount(0);
  await tomorrow.click();
  await expect(page.getByRole('heading', { name: 'Collect feedback from ten partner restaurants' })).toBeVisible();
  await page.getByRole('main').getByRole('link', { name: 'Checkout refresh' }).click();
  await page.getByRole('link', { name: 'Milestones' }).click();
  await expect(page.getByRole('heading', { name: 'Public launch' })).toBeVisible();
  await expect(page.getByRole('button', { name: /milestone|Public launch/i })).toHaveCount(0);
});

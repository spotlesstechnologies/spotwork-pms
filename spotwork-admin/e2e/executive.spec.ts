import { expect, test } from '@playwright/test';
import { expectAccessible, signIn, watchForErrors } from '../src/shared/testing/e2e';

test('the CEO assigns work, registers a risk and schedules a meeting from the portal', async ({ page }) => {
  test.setTimeout(150_000);
  const noErrors = watchForErrors(page);
  await signIn(page, 'adaeze');
  await expect(page.getByRole('heading', { name: 'Welcome, Adaeze' })).toBeVisible();
  const nav = page.getByRole('navigation', { name: 'Main' });
  const dialog = page.getByRole('dialog');
  const start = async (name: string) => {
    await page.getByRole('button', { name: 'Create', exact: true }).click();
    await page.getByRole('menuitem', { name }).click();
  };

  // A company of its own, from the list below the navigation.
  await page.getByRole('region', { name: 'Group companies' }).getByRole('link', { name: /SpotEat/ }).first().click();
  await expect(page.getByRole('heading', { name: 'SpotEat', level: 1 })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'Loading' })).toHaveCount(0);
  await expectAccessible(page, 'ad-company');

  // Its first project, with what the portal lets a leader do there.
  await page.getByRole('list', { name: 'Projects', exact: true }).getByRole('link').first().click();
  await expect(page.getByRole('heading', { name: 'Accountable lead' })).toBeVisible();
  const project = await page.getByRole('heading', { level: 1 }).innerText();
  await expectAccessible(page, 'ad-project');

  await start('Assign task');
  await dialog.getByLabel('Project').selectOption({ label: `${project}, SpotEat` });
  await dialog.getByLabel('Title').fill('Confirm merchant readiness');
  await expectAccessible(page, 'ad-assign');
  await dialog.getByRole('button', { name: 'Create task' }).click();
  await expect(dialog).toHaveCount(0);
  await page.getByRole('link', { name: 'Confirm merchant readiness' }).click();
  await expect(page.getByRole('dialog', { name: /^Task / }).getByRole('heading', { name: 'Confirm merchant readiness' })).toBeVisible();
  await expectAccessible(page, 'ad-task');
  await page.getByRole('button', { name: 'Close task' }).click();

  await start('Register risk');
  await dialog.getByLabel('Project').selectOption({ label: `${project}, SpotEat` });
  await dialog.getByLabel('What might happen?').fill('Payment partner is late');
  await dialog.getByRole('button', { name: 'Add risk' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('Payment partner is late')).toBeVisible();

  await start('Schedule meeting');
  await dialog.getByLabel('Title').fill('Executive review');
  await dialog.getByRole('button', { name: 'Create event' }).click();
  await expect(page.getByRole('heading', { name: 'Executive review' })).toBeVisible();
  await expect(page).toHaveURL(/\/calendar\//);

  // A file holds every row of the list it was made from.
  await nav.getByRole('link', { name: 'Teams & Employees' }).click();
  const people = parseInt(await page.getByRole('status').filter({ hasText: / people/ }).innerText());
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export' }).click()]);
  expect(file.suggestedFilename()).toMatch(/^employees-.*\.csv$/);
  await expect(page.getByText(`${people} rows saved`)).toBeVisible();
  noErrors();
});

test('news about a page of the staff app is told, not linked to a page the portal lacks', async ({ page }) => {
  const item = (id: string, title: string, link: string) => ({ id, topic: 'KNOWLEDGE', title, detail: null, link, read: false, createdAt: new Date().toISOString() });
  await page.route(/\/notifications\?/, async (route) => {
    if (route.request().resourceType() !== 'fetch' || new URL(route.request().url()).searchParams.has('_rsc')) return route.fallback();
    await route.fulfill({ json: { items: [item('1', 'A page waits for you', '/knowledge/1'), item('2', 'A task is late', '/tasks/EAT-4'), item('3', 'A review is ready', '/goals/reviews/1'), item('4', 'You lead a goal', '/goals/1')], total: 4, unread: 2, page: 1, pageSize: 20 } });
  });
  await signIn(page, 'adaeze');
  await page.getByRole('button', { name: 'Notifications, 2 unread' }).click();
  const menu = page.getByRole('menu', { name: 'Notifications' });
  await expect(menu.getByRole('menuitem', { name: /A page waits for you.*Open this in the staff app/ })).not.toHaveAttribute('href');
  await expect(menu.getByRole('menuitem', { name: /A task is late/ })).toHaveAttribute('href', '/tasks/EAT-4');
  // The portal has a page for goals, not for reviews.
  await expect(menu.getByRole('menuitem', { name: /A review is ready.*Open this in the staff app/ })).not.toHaveAttribute('href');
  await expect(menu.getByRole('menuitem', { name: /You lead a goal/ })).toHaveAttribute('href', '/goals/1');
  await menu.getByRole('menuitem', { name: 'All notifications' }).click();
  await expect(page.getByRole('listitem').filter({ hasText: 'A page waits for you' })).toContainText('Open this in the staff app');
  await expect(page.getByRole('link', { name: /A page waits for you/ })).toHaveCount(0);
});

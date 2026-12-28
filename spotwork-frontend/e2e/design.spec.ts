import { expect, type Page, test } from '@playwright/test';
import { expectAccessible, signIn, watchForErrors } from '../src/shared/testing/e2e';

const nav = (page: Page) => page.getByRole('navigation', { name: 'Main' });
const heading = (page: Page, name: string) => page.getByRole('heading', { name, level: 1, exact: true });

test('every entry in the navigation opens its page, and marks where one is', async ({ page }) => {
  test.setTimeout(120_000);
  const noErrors = watchForErrors(page);
  await signIn(page, 'chidi');
  for (const name of ['My Work', 'Activity', 'Tasks', 'Projects', 'Boards', 'Sprints', 'Roadmap', 'Calendar', 'Meetings', 'Chat', 'Teams', 'Documents', 'Knowledge Base', 'Whiteboards', 'My Notes', 'SpotWork AI', 'Daily Work Reports', 'Approvals', 'Forms & Surveys', 'Attendance & Timesheets', 'Leave', 'Goals & KPIs', 'Reports & Analytics', 'Workload', 'Employees', 'Settings']) {
    const entry = nav(page).getByRole('link', { name: new RegExp(`^${name}( ?\\d+\\+? \\w+)?$`) });
    await entry.click();
    await expect(entry, name).toHaveAttribute('aria-current', 'page');
    await expect(nav(page).locator('[aria-current=page]'), name).toHaveCount(1);
    await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toContainText(name);
  }
  noErrors();
});

test('boards, sprints and the roadmap show the projects one takes part in', async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page, 'chidi');
  await nav(page).getByRole('link', { name: 'Boards', exact: true }).click();
  await expect(heading(page, 'Boards')).toBeVisible();
  const chosen = page.getByRole('navigation', { name: 'Projects' });
  await chosen.getByRole('link', { name: 'Checkout refresh' }).click();
  await expect(chosen.getByRole('link', { name: 'Checkout refresh' })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('region', { name: 'Board' }).getByRole('listitem').first()).toBeVisible();
  await expectAccessible(page, 'ws-boards');

  await nav(page).getByRole('link', { name: 'Sprints' }).click();
  const sprint = page.getByRole('list', { name: 'Sprints' }).getByRole('article').filter({ hasText: 'Running' }).first();
  await expect(sprint).toContainText(/\d+ of \d+ tasks? done/);
  await expectAccessible(page, 'ws-all-sprints');
  await sprint.getByRole('link', { name: /^Sprint board/ }).click();
  await expect(page.getByRole('region', { name: 'Board' })).toBeVisible();

  await nav(page).getByRole('link', { name: 'Roadmap' }).click();
  await expect(page.getByRole('region', { name: 'Open projects' }).getByRole('link', { name: 'Checkout refresh' })).toBeVisible();
  await expectAccessible(page, 'ws-roadmap');
});

test('a meeting with a link can be joined, and one without cannot', async ({ page }) => {
  test.setTimeout(90_000);
  await signIn(page, 'yetunde');
  await nav(page).getByRole('link', { name: 'Meetings' }).click();
  await expect(heading(page, 'Meetings')).toBeVisible();
  for (const [title, place] of [['Budget call', 'https://meet.example/budget'], ['Budget lunch', 'Canteen']] as const) {
    await page.getByRole('button', { name: 'Schedule meeting' }).click();
    const form = page.getByRole('dialog', { name: 'New event' });
    await form.getByLabel('Title').fill(title);
    await form.getByLabel('Where').fill(place);
    await form.getByRole('button', { name: 'Create event' }).click();
    await expect(heading(page, title)).toBeVisible();
    await nav(page).getByRole('link', { name: 'Meetings' }).click();
  }
  const list = page.getByRole('list', { name: 'Upcoming meetings' });
  await expect(list.getByRole('listitem').filter({ hasText: 'Budget call' }).getByRole('link', { name: /^Join/ })).toHaveAttribute('href', 'https://meet.example/budget');
  await expect(list.getByRole('listitem').filter({ hasText: 'Budget lunch' })).toContainText('Canteen');
  await expect(list.getByRole('listitem').filter({ hasText: 'Budget lunch' }).getByRole('link', { name: /^Join/ })).toHaveCount(0);
  await expectAccessible(page, 'ws-meetings');
});

test('a file added to a task is found under documents, by those who can see the task', async ({ page, browser }) => {
  test.setTimeout(90_000);
  await signIn(page, 'zainab');
  await nav(page).getByRole('link', { name: /^My Work/ }).click();
  await page.getByRole('table').getByRole('link').first().click();
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Add files' }).click()]);
  await chooser.setFiles({ name: 'Opening hours.txt', mimeType: 'text/plain', buffer: Buffer.from('Nine to five') });
  await expect(page.getByRole('list', { name: 'Files', exact: true })).toContainText('Opening hours.txt');
  await page.getByRole('button', { name: 'Close task' }).click();

  await nav(page).getByRole('link', { name: 'Documents' }).click();
  await page.getByLabel('Find a file').fill('opening');
  const file = page.getByRole('list', { name: 'Documents' }).getByRole('listitem').filter({ hasText: 'Opening hours.txt' });
  await expect(file).toHaveCount(1);
  const [download] = await Promise.all([page.waitForEvent('download'), file.getByRole('button', { name: /^Download/ }).click()]);
  expect(download.suggestedFilename()).toBe('Opening hours.txt');
  await expectAccessible(page, 'ws-documents');
  await file.getByRole('link').click();
  await expect(page.getByRole('list', { name: 'Files', exact: true })).toContainText('Opening hours.txt');

  // Bola works at another company.
  const other = await (await browser.newContext()).newPage();
  await signIn(other, 'bola');
  await nav(other).getByRole('link', { name: 'Documents' }).click();
  await other.getByLabel('Find a file').fill('opening');
  await expect(other.getByText('No files match.')).toBeVisible();
});

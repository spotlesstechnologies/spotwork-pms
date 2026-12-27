import { expect, type Page, test } from '@playwright/test';
import { expectAccessible, signIn, watchForErrors } from '../src/shared/testing/e2e';

const nav = (page: Page) => page.getByRole('navigation', { name: 'Main' });
const views = (page: Page) => page.getByRole('navigation', { name: 'Project views' });

async function openProject(page: Page, view: string) {
  await nav(page).getByRole('link', { name: 'Projects' }).click();
  await page.getByRole('link', { name: 'Checkout refresh' }).click();
  await views(page).getByRole('link', { name: view, exact: true }).click();
}

test('a task opens beside the list, and the back button closes it', async ({ page }) => {
  test.setTimeout(120_000);
  const noErrors = watchForErrors(page);
  await signIn(page, 'chidi');
  await openProject(page, 'List');
  const row = page.getByRole('table').getByRole('link').first();
  const title = await row.innerText();
  await row.click();
  const panel = page.getByRole('dialog', { name: /^Task EAT-/ });
  await expect(panel.getByRole('heading', { level: 1 })).toHaveText(title);
  await expect(page).toHaveURL(/view=list.*task=EAT-/);
  await expectAccessible(page, 'ws-task-drawer');
  await page.goBack();
  await expect(panel).toHaveCount(0);
  await expect(page.getByRole('table')).toBeVisible();
  // The address alone opens it again.
  await page.goForward();
  await page.reload();
  await expect(panel.getByRole('heading', { level: 1 })).toHaveText(title);

  await panel.getByRole('button', { name: 'Copy' }).click();
  const form = page.getByRole('dialog', { name: /^Copy EAT-/ });
  await form.getByLabel('Title of the copy').fill('Second round of the same');
  await form.getByRole('button', { name: 'Create copy' }).click();
  await expect(panel.getByRole('heading', { level: 1 })).toHaveText('Second round of the same');
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  noErrors();
});

test('several tasks change together, and a list is kept under a name', async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page, 'chidi');
  await openProject(page, 'List');
  const table = page.getByRole('table');
  for (const i of [0, 1]) await table.getByRole('checkbox', { name: /^Choose EAT-/ }).nth(i).check();
  const bar = page.getByRole('region', { name: 'Chosen tasks' });
  await expect(bar).toContainText('2 tasks chosen');
  await bar.getByRole('button', { name: 'Change them' }).click();
  const form = page.getByRole('dialog', { name: 'Change 2 tasks' });
  await form.getByRole('button', { name: 'Change tasks' }).click();
  await expect(form.getByText('Choose what to change.')).toBeVisible();
  await form.getByLabel('Priority').selectOption('URGENT');
  await expect(form.getByLabel('Assigned to')).toBeVisible();
  await expectAccessible(page, 'ws-bulk');
  await form.getByRole('button', { name: 'Change tasks' }).click();
  await expect(page.getByText('2 tasks changed')).toBeVisible();
  await expect(bar).toHaveCount(0);

  // What the workflow refuses is named, and stays chosen.
  await table.getByRole('checkbox', { name: /^Choose EAT-/ }).first().check();
  await bar.getByRole('button', { name: 'Change them' }).click();
  await page.getByRole('dialog', { name: 'Change 1 task' }).getByLabel('Status').selectOption('Reopened');
  await page.getByRole('dialog').getByRole('button', { name: 'Change tasks' }).click();
  await expect(bar.getByRole('alert')).toContainText('The workflow does not allow that move');
  await bar.getByRole('button', { name: 'Clear' }).click();

  await page.getByLabel('Priority', { exact: true }).selectOption('URGENT');
  await page.getByLabel('Group by').selectOption('STATUS');
  await expect(table.getByRole('rowheader').or(table.locator('th[scope=colgroup]')).first()).toBeVisible();
  const saved = page.getByRole('group', { name: 'Saved views' });
  await saved.getByRole('button', { name: 'Save this view' }).click();
  await page.getByRole('dialog').getByLabel('Name').fill('Burning');
  await page.getByRole('dialog').getByRole('button', { name: 'Save view' }).click();
  await expect(saved.getByRole('button', { name: 'Burning' })).toHaveAttribute('aria-pressed', 'true');
  await expectAccessible(page, 'ws-saved-view');
  await page.reload();
  await expect(page.getByLabel('Priority', { exact: true })).toHaveValue('');
  await saved.getByRole('button', { name: 'Burning' }).click();
  await expect(page.getByLabel('Priority', { exact: true })).toHaveValue('URGENT');
  await expect(page.getByLabel('Group by')).toHaveValue('STATUS');
  await saved.getByRole('button', { name: 'Delete view' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete view' }).click();
  await expect(saved.getByRole('button', { name: 'Burning' })).toHaveCount(0);
});

test('a manager says how the project stands, and its people read it', async ({ page, browser }) => {
  test.setTimeout(120_000);
  await signIn(page, 'chidi');
  await openProject(page, 'Overview');
  await page.getByRole('button', { name: 'Write an update' }).click();
  const form = page.getByRole('dialog');
  await form.getByLabel('Health').selectOption('AT_RISK');
  await form.getByLabel('Update', { exact: true }).fill('The address picker is ready for testing.');
  await form.getByRole('button', { name: 'Post update' }).click();
  await expect(page.getByRole('list', { name: 'Status updates' })).toContainText('The address picker is ready for testing.');
  await expect(page.getByRole('region', { name: 'Workload' })).toContainText('Seun Alabi');
  await expectAccessible(page, 'ws-project-overview');
  await views(page).getByRole('link', { name: 'Files' }).click();
  await expect(page.getByLabel('Find a file')).toBeVisible();
  await views(page).getByRole('link', { name: 'Discussion' }).click();
  await expect(page.getByRole('textbox', { name: /^Message / })).toBeVisible();
  await expectAccessible(page, 'ws-project-discussion');

  const other = await (await browser.newContext()).newPage();
  await signIn(other, 'seun');
  await openProject(other, 'Overview');
  await expect(other.getByRole('list', { name: 'Status updates' })).toContainText('The address picker is ready for testing.');
  await expect(other.getByRole('button', { name: 'Write an update' })).toHaveCount(0);
  await nav(other).getByRole('link', { name: 'Workload' }).click();
  await expect(other.getByRole('table')).toContainText('Zainab Yusuf');
  await expectAccessible(other, 'ws-workload');
});

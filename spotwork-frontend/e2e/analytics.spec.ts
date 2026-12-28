import { expect, test } from '@playwright/test';
import { expectAccessible, signIn, watchForErrors } from '../src/shared/testing/e2e';

test('reports are read, built, saved and taken along', async ({ page }) => {
  test.setTimeout(180_000);
  const noErrors = watchForErrors(page);
  await signIn(page, 'chidi');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Reports & Analytics' }).click();
  await expect(page.getByRole('heading', { name: 'As things stand now' })).toBeVisible();
  await expect(page.getByRole('term').filter({ hasText: 'Open tasks' }).first()).toBeVisible();
  await expect(page.getByRole('figure').filter({ hasText: 'Tasks finished' }).first()).toBeVisible();
  await expectAccessible(page, 'ws-analytics');
  const view = (name: string) => page.getByRole('navigation', { name: 'View' }).getByRole('link', { name, exact: true });
  const dialog = page.getByRole('dialog');

  await view('Build a report').click();
  await expect(page.getByRole('table', { name: 'Report' })).toContainText('Overall');
  await page.getByLabel('One row for each').selectOption({ label: 'Month' });
  await page.getByLabel('Period').selectOption({ label: 'This year' });
  await expect(page.getByRole('table', { name: 'Report' })).toContainText(String(new Date().getUTCFullYear()));
  await expectAccessible(page, 'ws-report-builder');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await dialog.getByLabel('Name').fill('Work by month');
  await dialog.getByRole('button', { name: 'Save report' }).click();
  await expect(page.getByRole('list', { name: 'Saved reports' })).toContainText('Work by month');
  for (const [format, ending] of [['PDF, to read or print (.pdf)', 'pdf'], ['Excel (.xlsx)', 'xlsx'], ['Text for any spreadsheet (.csv)', 'csv']] as const) {
    await page.getByRole('button', { name: 'Export' }).click();
    await dialog.getByLabel('Format').selectOption({ label: format });
    const [file] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: 'Export' }).click()]);
    expect(file.suggestedFilename()).toBe(`Work by month.${ending}`);
    await expect(dialog).toHaveCount(0);
  }

  await view('Forecast').click();
  await expect(page.getByRole('table', { name: 'Forecast' })).toBeVisible();
  await expectAccessible(page, 'ws-forecast');
  noErrors();
});

test('someone without the permission has no reports to open', async ({ page }) => {
  await signIn(page, 'seun');
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Reports & Analytics' })).toHaveCount(0);
});

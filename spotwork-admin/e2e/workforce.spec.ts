import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { expectAccessible, signIn, watchForErrors } from '../src/shared/testing/e2e';

test('HR looks after leave, holidays and hours, and takes approved hours to payroll', async ({ page }) => {
  test.setTimeout(150_000);
  const noErrors = watchForErrors(page);
  await signIn(page, 'halima');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Attendance & Leave' }).click();
  const view = (name: string) => page.getByRole('navigation', { name: 'View' }).getByRole('link', { name });
  const dialog = page.getByRole('dialog');

  await page.getByRole('button', { name: 'Add or take away days of Seun Alabi' }).click();
  await dialog.getByLabel('Days', { exact: true }).fill('2');
  await dialog.getByLabel('Reason').fill('Brought over from last year');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Days changed')).toBeVisible();
  await expect(dialog).toHaveCount(0);
  await expectAccessible(page, 'ad-leave');

  await view('Attendance').click();
  await expect(page.getByRole('table', { name: 'Attendance' })).toBeVisible();
  await expectAccessible(page, 'ad-attendance');
  await page.getByRole('button', { name: 'Export' }).click();
  await expectAccessible(page, 'ad-attendance-export');
  const [days] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: 'Download' }).click()]);
  expect(days.suggestedFilename()).toMatch(/^attendance-\d{4}-\d\d-01-to-.*\.csv$/);
  expect(await readFile(await days.path(), 'utf8')).toContain(',Alabi,SpotEat,Engineering,');
  await expect(dialog).toHaveCount(0);

  await view('Timesheets').click();
  await page.getByRole('button', { name: 'For payroll' }).click();
  await expectAccessible(page, 'ad-payroll');
  const [file] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: 'Download' }).click()]);
  expect(file.suggestedFilename()).toMatch(/^timesheets-.*\.csv$/);

  await view('Settings').click();
  await page.getByRole('button', { name: 'Add a holiday' }).click();
  await dialog.getByLabel('Day').fill(`${new Date().getUTCFullYear() + 1}-08-17`);
  await dialog.getByLabel('Name').fill('Founders Day');
  await dialog.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByRole('list', { name: 'Public holidays' })).toContainText('Founders Day');
  await page.getByRole('button', { name: 'Add hours' }).click();
  await dialog.getByLabel('Name').fill('Weekend desk');
  for (const day of ['Monday', 'Tuesday', 'Wednesday', 'Thursday']) await dialog.getByLabel(day).uncheck();
  await dialog.getByLabel('Saturday').check();
  await dialog.getByLabel('Sunday').check();
  await expectAccessible(page, 'ad-hours');
  await dialog.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByRole('list', { name: 'Hours of work' })).toContainText('Friday to Sunday, 08:00 to 17:00, 8 h a day');
  await page.getByRole('button', { name: 'Give someone other hours' }).click();
  await dialog.getByLabel('Who?').selectOption({ label: 'Seun Alabi' });
  await dialog.getByLabel('Hours').selectOption({ label: 'Weekend desk' });
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('list', { name: 'Hours of work' })).toContainText('1 person');
  await expectAccessible(page, 'ad-workforce-settings');
  noErrors();
});

import { expect, test } from '@playwright/test';
import { expectAccessible, signIn, watchForErrors } from '../src/shared/testing/e2e';

test('the CEO opens the whole chart of the group', async ({ page }) => {
  const noErrors = watchForErrors(page);
  await signIn(page, 'adaeze');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Teams & Employees' }).click();
  await page.getByRole('navigation', { name: 'View' }).getByRole('link', { name: 'Chart' }).click();
  const chart = page.getByRole('list', { name: 'Organisation chart' });
  await expect(chart.getByRole('link', { name: 'Adaeze' })).toBeVisible();
  await expectAccessible(page, 'ad-org-chart');
  await page.getByRole('button', { name: 'Open all' }).click();
  await expect(chart.getByRole('link', { name: 'Zainab Yusuf' })).toBeVisible();
  noErrors();
});

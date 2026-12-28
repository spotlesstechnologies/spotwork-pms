import { expect, test } from '@playwright/test';
import { expectAccessible, signIn, watchForErrors } from '../src/shared/testing/e2e';

test('someone finds themselves and a colleague in the organisation chart', async ({ page }) => {
  const noErrors = watchForErrors(page);
  await signIn(page, 'seun');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Employees' }).click();
  await page.getByRole('navigation', { name: 'View' }).getByRole('link', { name: 'Chart' }).click();
  const chart = page.getByRole('list', { name: 'Organisation chart' });
  // The way to oneself is open from the start.
  await expect(chart.getByRole('link', { name: 'Seun Alabi' })).toBeVisible();
  await expect(chart.getByText('You', { exact: true })).toBeVisible();
  await expectAccessible(page, 'ws-org-chart');
  await page.getByRole('button', { name: 'Close all' }).click();
  await expect(chart.getByRole('link', { name: 'Seun Alabi' })).toHaveCount(0);
  await page.getByLabel('Find in the chart').fill('zainab');
  await expect(chart.getByRole('link', { name: 'Zainab Yusuf' })).toBeVisible();
  await expect(chart.getByRole('link', { name: 'Chidi Okafor' })).toBeVisible();
  await expect(chart.getByRole('link', { name: 'Seun Alabi' })).toHaveCount(0);
  await chart.getByRole('link', { name: 'Zainab Yusuf' }).click();
  await expect(page.getByRole('heading', { name: 'Zainab Yusuf' })).toBeVisible();
  noErrors();
});

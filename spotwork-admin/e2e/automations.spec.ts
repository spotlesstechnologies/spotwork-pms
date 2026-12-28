import { expect, test } from '@playwright/test';
import { expectAccessible, signIn, watchForErrors } from '../src/shared/testing/e2e';

test('the Automation Centre shows what runs by itself in every project', async ({ page }) => {
  test.setTimeout(120_000);
  const noErrors = watchForErrors(page);
  await signIn(page, 'tunde');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Automation Centre' }).click();
  const dialog = page.getByRole('dialog');
  await page.getByLabel('Add to').selectOption('Checkout refresh');
  await page.getByRole('button', { name: 'New automation' }).click();
  await dialog.getByRole('button', { name: 'Weekly summary' }).click();
  await dialog.getByRole('button', { name: 'Add and switch on' }).click();
  await expect(dialog).toHaveCount(0);
  const item = page.getByRole('listitem', { name: 'Weekly summary' });
  await expect(item).toContainText('Every Friday at 16:00');
  await expect(item).toContainText('It has not been set off yet.');
  await expectAccessible(page, 'ad-automations');
  await page.getByLabel('Show', { exact: true }).selectOption('Switched off');
  await expect(page.getByText('None are like that.')).toBeVisible();
  await page.getByLabel('Show', { exact: true }).selectOption('All');
  await page.getByRole('button', { name: 'Delete Weekly summary' }).click();
  await dialog.getByRole('button', { name: 'Delete' }).click();
  await expect(item).toHaveCount(0);
  noErrors();
});

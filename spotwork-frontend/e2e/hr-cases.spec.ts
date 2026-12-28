import { expect, test } from '@playwright/test';
import { expectAccessible, signIn, watchForErrors } from '../src/shared/testing/e2e';

test('someone writes to HR in confidence', async ({ page }) => {
  const noErrors = watchForErrors(page);
  await signIn(page, 'yetunde');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Talk to HR' }).click();
  await page.getByRole('button', { name: 'Write to HR' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('In a few words').fill('Hours in my contract');
  await dialog.getByLabel('Who should read it?').selectOption({ label: 'Only Halima Sani' });
  await dialog.getByLabel('What is it about?').fill('My contract says 35 hours, and I am planned for 40.');
  await expectAccessible(page, 'ws-hr-write');
  await dialog.getByRole('button', { name: 'Send' }).click();

  await expect(page.getByRole('heading', { name: 'Hours in my contract' })).toBeVisible();
  await page.getByRole('button', { name: 'Write', exact: true }).click();
  await dialog.getByLabel('Your words').fill('I can bring the signed copy.');
  await dialog.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByRole('list', { name: 'What was written' })).toContainText('I can bring the signed copy.');
  await expectAccessible(page, 'ws-hr-case');
  await page.getByRole('main').getByRole('link', { name: 'Talk to HR' }).click();
  await expect(page.getByRole('table', { name: 'Between you and HR' })).toContainText('Hours in my contract');
  noErrors();
});

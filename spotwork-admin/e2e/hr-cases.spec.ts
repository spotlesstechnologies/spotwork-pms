import { expect, test } from '@playwright/test';
import { expectAccessible, signIn, watchForErrors } from '../src/shared/testing/e2e';

test('HR opens a case, shares an entry and closes it', async ({ page }) => {
  test.setTimeout(120_000);
  const noErrors = watchForErrors(page);
  await signIn(page, 'halima');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'HR Cases' }).click();
  await page.getByRole('button', { name: 'Open a case' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('About whom?').selectOption({ label: 'Chidi Okafor' });
  await dialog.getByLabel('Kind').selectOption({ label: 'Support at work' });
  await dialog.getByLabel('In a few words').fill('A chair for a bad back');
  await dialog.getByLabel('What happened?').fill('Asked for it after seeing the doctor.');
  await expectAccessible(page, 'ad-hr-open');
  await dialog.getByRole('button', { name: 'Open', exact: true }).click();

  await expect(page.getByRole('heading', { name: 'A chair for a bad back' })).toBeVisible();
  const entries = page.getByRole('list', { name: 'What was written' });
  await expect(entries).toContainText('HR only');
  await page.getByRole('button', { name: 'Write', exact: true }).click();
  await dialog.getByLabel('Text').fill('The chair comes on Thursday.');
  await dialog.getByLabel('Who reads it?').selectOption('yes');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(entries).toContainText('Shared with them');
  await expectAccessible(page, 'ad-hr-case');

  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await dialog.getByLabel('Outcome').fill('Bought and delivered.');
  await dialog.getByRole('button', { name: 'Close the case' }).click();
  await expect(page.getByText('Bought and delivered.')).toBeVisible();
  await page.getByRole('link', { name: 'All cases' }).click();
  await page.getByLabel('State').selectOption({ label: 'Closed' });
  await expect(page.getByRole('table', { name: 'HR cases' })).toContainText('A chair for a bad back');
  await expectAccessible(page, 'ad-hr-cases');
  noErrors();
});

test('the CEO is not offered HR cases', async ({ page }) => {
  await signIn(page, 'adaeze');
  const menu = page.getByRole('navigation', { name: 'Main' });
  await expect(menu.getByRole('link', { name: 'Equipment' })).toBeVisible();
  await expect(menu.getByRole('link', { name: 'HR Cases' })).toHaveCount(0);
});

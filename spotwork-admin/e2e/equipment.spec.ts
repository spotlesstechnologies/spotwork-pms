import { expect, test } from '@playwright/test';
import { expectAccessible, signIn, watchForErrors } from '../src/shared/testing/e2e';

test('a laptop is added, given to someone and taken back', async ({ page }) => {
  test.setTimeout(120_000);
  const noErrors = watchForErrors(page);
  await signIn(page, 'halima');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Equipment' }).click();
  await expect(page.getByRole('heading', { name: 'Equipment', exact: true })).toBeVisible();
  const dialog = page.getByRole('dialog');
  await page.getByRole('button', { name: 'Add equipment' }).click();
  await dialog.getByLabel('Number', { exact: true }).fill('LT-042');
  await dialog.getByLabel('Name').fill('HP EliteBook 840');
  await dialog.getByLabel('Serial number').fill('5CG1234XYZ');
  await expectAccessible(page, 'ad-equipment-add');
  await dialog.getByRole('button', { name: 'Add', exact: true }).click();

  await expect(page.getByRole('heading', { name: 'HP EliteBook 840' })).toBeVisible();
  await page.getByRole('button', { name: 'Give to someone' }).click();
  await dialog.getByLabel('To whom?').selectOption({ label: 'Halima Sani' });
  await dialog.getByLabel('Note').fill('With charger and bag');
  await dialog.getByRole('button', { name: 'Give', exact: true }).click();
  const history = page.getByRole('table', { name: 'Who had it' });
  await expect(history).toContainText('Not confirmed yet');
  await expectAccessible(page, 'ad-equipment-item');

  await page.getByRole('link', { name: 'All equipment' }).click();
  await expect(page.getByRole('table', { name: 'Equipment' })).toContainText('Halima Sani');
  await page.getByRole('button', { name: 'I have HP EliteBook 840, number LT-042' }).click();
  await expect(page.getByText('You confirmed it')).toBeVisible();
  await expectAccessible(page, 'ad-equipment');
  await page.getByRole('link', { name: 'LT-042' }).click();
  await page.getByRole('button', { name: 'Take back' }).click();
  await dialog.getByLabel('Note').fill('In good order');
  await dialog.getByRole('button', { name: 'Take back' }).click();
  await expect(history).toContainText('Taken back: In good order');
  await expect(page.getByRole('button', { name: 'Give to someone' })).toBeVisible();
  noErrors();
});

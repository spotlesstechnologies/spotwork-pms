import { expect, test } from '@playwright/test';
import { expectAccessible, signIn, watchForErrors } from '../src/shared/testing/e2e';

test('a week is planned, published and copied', async ({ page }) => {
  test.setTimeout(120_000);
  const noErrors = watchForErrors(page);
  await signIn(page, 'halima');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Shift Planning' }).click();
  await expect(page.getByRole('heading', { name: 'Shift planning', exact: true })).toBeVisible();
  // Far enough ahead that nothing else is planned there.
  for (let i = 0; i < 6; i++) await page.getByRole('button', { name: 'Later week' }).click();
  const plan = page.getByRole('table', { name: 'Shifts of the week' });
  const dialog = page.getByRole('dialog');
  await plan.getByRole('button', { name: /^Add a shift for Chidi Okafor/ }).first().click();
  await dialog.getByLabel('What for').fill('Kitchen');
  await dialog.getByRole('checkbox').nth(1).check();
  await expectAccessible(page, 'ad-shifts-add');
  await dialog.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(plan.getByRole('button', { name: /Kitchen, draft/ })).toHaveCount(2);

  await page.getByRole('button', { name: 'Add an open shift' }).click();
  await dialog.getByLabel('What for').fill('Stock count');
  await dialog.getByLabel('To', { exact: true }).fill('02:00');
  await dialog.getByLabel('From', { exact: true }).fill('20:00');
  await dialog.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByRole('table', { name: 'Open shifts', exact: true })).toContainText('20:00 to 02:00, next day');
  await expectAccessible(page, 'ad-shifts');

  await page.getByRole('button', { name: 'Publish 3 drafts' }).click();
  await dialog.getByRole('button', { name: 'Publish' }).click();
  await expect(plan.getByRole('button', { name: /Kitchen, draft/ })).toHaveCount(0);
  await expect(plan.getByRole('button', { name: /Kitchen/ })).toHaveCount(2);

  await page.getByRole('button', { name: 'Later week' }).click();
  await expect(plan.getByRole('button', { name: /Kitchen/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Copy last week' }).click();
  await dialog.getByRole('button', { name: 'Copy' }).click();
  await expect(plan.getByRole('button', { name: /Kitchen, draft/ })).toHaveCount(2);
  await plan.getByRole('button', { name: /Kitchen, draft/ }).first().click();
  await dialog.getByRole('button', { name: 'Delete this shift' }).click();
  await page.getByRole('dialog', { name: 'Delete this shift?' }).getByRole('button', { name: 'Delete' }).click();
  await expect(plan.getByRole('button', { name: /Kitchen, draft/ })).toHaveCount(1);
  noErrors();
});

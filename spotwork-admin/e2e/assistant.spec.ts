import { expect, test } from '@playwright/test';
import { expectAccessible, signIn, watchForErrors } from '../src/shared/testing/e2e';

test('SpotWork AI is turned on, limited and turned off by an administrator', async ({ page }) => {
  test.setTimeout(120_000);
  const noErrors = watchForErrors(page);
  await signIn(page, 'tunde');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'SpotWork AI' }).click();
  const dialog = page.getByRole('dialog');
  // The tests of the workspace may have turned it on before.
  const off = page.getByRole('button', { name: 'Turn off', exact: true });
  const on = page.getByRole('button', { name: 'Turn on', exact: true });
  await expect(on.or(off)).toBeVisible();
  if (await off.isVisible()) {
    await off.click();
    await dialog.getByRole('button', { name: 'Turn off' }).click();
  }
  await on.click();
  await expect(dialog).toContainText('sent to Anthropic');
  await dialog.getByRole('button', { name: 'Turn on' }).click();
  await expect(off).toBeVisible();
  await page.getByRole('button', { name: 'Change the limit' }).click();
  await dialog.getByLabel('Most questions for one person in a day').fill('55');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('definition').filter({ hasText: /^55$/ })).toBeVisible();
  await expectAccessible(page, 'ad-assistant');
  noErrors();
});

test('someone without the permission does not decide about it', async ({ page }) => {
  await signIn(page, 'halima');
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'SpotWork AI' })).toHaveCount(0);
});

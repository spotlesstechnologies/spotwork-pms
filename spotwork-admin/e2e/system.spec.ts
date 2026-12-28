import { expect, test } from '@playwright/test';
import { expectAccessible, signIn, watchForErrors } from '../src/shared/testing/e2e';

test('System health says what works in the background, and what is not set up', async ({ page }) => {
  const noErrors = watchForErrors(page);
  await signIn(page, 'tunde');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'System Health' }).click();
  const check = (name: string) => page.getByRole('list', { name: 'Checks' }).getByRole('listitem').filter({ hasText: name });
  await expect(check('Background work')).toContainText('Works');
  await expect(check('Virus scanner')).toContainText('Files are kept unchecked.');
  await expect(check('Backup')).toContainText('SpotWork is not told of backups.');
  await expectAccessible(page, 'ad-system');
  noErrors();
});

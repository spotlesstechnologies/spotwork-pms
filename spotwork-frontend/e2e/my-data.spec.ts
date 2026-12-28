import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { expectAccessible, signIn, watchForErrors } from '../src/shared/testing/e2e';

test('someone downloads their own data after giving the password again', async ({ page }) => {
  const noErrors = watchForErrors(page);
  await signIn(page, 'yetunde');
  // Signed in, before going on.
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
  await page.goto('/settings');
  await page.getByRole('button', { name: 'Download my data' }).click();
  const dialog = page.getByRole('dialog');
  await expectAccessible(page, 'ws-my-data');
  await dialog.getByLabel('Your password').fill('violet-harbour-lantern-42');
  const download = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Download', exact: true }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^SpotWork my data \d{4}-\d\d-\d\d\.json$/);
  const { sections } = JSON.parse(await readFile(await file.path(), 'utf8')) as { sections: { name: string }[] };
  expect(sections.map((s) => s.name)).toContain('Messages');
  await expect(dialog).toHaveCount(0);
  noErrors();
});

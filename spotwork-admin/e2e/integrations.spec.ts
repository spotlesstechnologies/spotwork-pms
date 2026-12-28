import { expect, test } from '@playwright/test';
import { expectAccessible, signIn, watchForErrors } from '../src/shared/testing/e2e';

test('integrations say what is really connected, and a webhook is added, tried and deleted', async ({ page }) => {
  test.setTimeout(120_000);
  const noErrors = watchForErrors(page);
  await signIn(page, 'tunde');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Integrations' }).click();
  const row = (name: string) => page.getByRole('region', { name: 'Services' }).getByRole('row', { name });
  await expect(row('Google Drive')).toContainText('Unavailable');
  await expect(row('Webhooks')).toContainText('Disconnected');

  const dialog = page.getByRole('dialog');
  await page.getByRole('button', { name: 'Add a webhook' }).click();
  await dialog.getByLabel('Name').fill('Reporting');
  await dialog.getByLabel('Address').fill('https://10.0.0.5/hook');
  await dialog.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('not on the public internet');
  // A name that is reserved, and so never leads anywhere.
  await dialog.getByLabel('Address').fill('https://hooks.spotwork.invalid/hook');
  await dialog.getByLabel('A task is created').check();
  await dialog.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(row('Webhooks')).toContainText('Configuration required');

  await page.getByRole('button', { name: 'Messages of Reporting' }).click();
  // The first look falls while it is being sent. The list must go on looking.
  let sending = true;
  await page.route(/\/deliveries\?/, async (route) => {
    const response = await route.fetch();
    const json = (await response.json()) as { items: object[] };
    if (sending && json.items[0]) {
      Object.assign(json.items[0], { state: 'WAITING', tries: 1, error: '' });
      sending = false;
    }
    await route.fulfill({ response, json });
  });
  await dialog.getByRole('button', { name: 'Send a test' }).click();
  await expect(dialog.getByRole('list', { name: 'Messages' })).toContainText('No such address was found.', { timeout: 30_000 });
  await expect(dialog.getByRole('list', { name: 'Messages' })).toContainText('Failed');
  await dialog.getByRole('button', { name: 'Close' }).click();

  await page.getByRole('button', { name: 'Secret of Reporting' }).click();
  const secret = dialog.getByLabel('Secret', { exact: true });
  await expect(secret).toHaveValue(/^[\w-]{43}$/);
  const first = await secret.inputValue();
  await dialog.getByRole('button', { name: 'Make a new secret' }).click();
  await dialog.last().getByRole('button', { name: 'Make a new secret' }).click();
  await expect(secret).not.toHaveValue(first);
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expectAccessible(page, 'ad-integrations');

  await page.getByRole('button', { name: 'Delete Reporting' }).click();
  await dialog.getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText('There are no webhooks.')).toBeVisible();
  noErrors();
});

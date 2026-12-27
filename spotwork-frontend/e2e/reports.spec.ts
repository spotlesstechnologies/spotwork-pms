import { expect, test } from '@playwright/test';
import { companyToday, formatDay, latestWorkingDay, shiftDay } from '../src/shared/lib/format';
import { expectAccessible, signIn, watchForErrors } from '../src/shared/testing/e2e';

/** The sample reports are for the last working day before today; Seun still owes the one before that. */
const seeded = latestWorkingDay(shiftDay(companyToday(), -1));
const owed = latestWorkingDay(shiftDay(seeded, -1));

test('someone reports on their day, and their manager sends it back once and then approves it', async ({ page, browser }) => {
  test.setTimeout(120_000);
  const noErrors = watchForErrors(page);
  await signIn(page, 'seun');
  await expect(page.getByRole('link', { name: /earlier reports? not sent/ })).toBeVisible();
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Daily Work Reports' }).click();
  await expect(page.getByRole('navigation', { name: 'Report views' })).toHaveCount(0);
  await page.getByRole('link', { name: formatDay(owed) }).click();
  await expect(page.getByRole('heading', { name: `Report for ${formatDay(owed)}` })).toBeVisible();
  await page.getByLabel('What did you get done?').fill('Fixed the address form.');
  await page.getByLabel('Is anything in your way?').fill('Waiting for a test account.');
  await page.getByLabel('What is next?').fill('Write the tests.');
  await expect(page.getByLabel(/Save delivery addresses to the account/)).toBeChecked();
  await page.locator('input[type=file]').setInputFiles([
    { name: 'Before.txt', mimeType: 'text/plain', buffer: Buffer.from('Before') },
    { name: 'After.txt', mimeType: 'text/plain', buffer: Buffer.from('After') },
  ]);
  await expect(page.getByRole('list', { name: 'Files to add' }).getByText('6 bytes, not checked for viruses')).toBeVisible();
  await expectAccessible(page, 'ws-report-form');
  await page.getByRole('button', { name: 'Send report' }).click();
  await expect(page.getByText('Waiting for review')).toBeVisible();
  await expect(page.getByText('Waiting for a test account.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Approve' })).toHaveCount(0);

  const manager = await (await browser.newContext()).newPage();
  const managerNoErrors = watchForErrors(manager);
  await signIn(manager, 'amara');
  await manager.getByRole('link', { name: /reports waiting for your review/ }).click();
  await expect(manager.getByRole('table', { name: 'Reports waiting for your review' })).toBeVisible();
  await expectAccessible(manager, 'ws-reports-team');
  await manager.getByRole('link', { name: new RegExp(`Seun Alabi.*${formatDay(owed)}`) }).click();
  await manager.getByRole('button', { name: 'Ask for changes' }).click();
  await manager.getByLabel('What should change?').fill('Who can give you the account?');
  await manager.getByRole('dialog').getByRole('button', { name: 'Send' }).click();
  await expect(manager.getByText('Changes requested', { exact: true }).first()).toBeVisible();

  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Daily Work Reports' }).click();
  await page.goto(`/reports?date=${owed}`);
  await expect(page.getByText('Amara Nwosu asked for changes: Who can give you the account?')).toBeVisible();
  await expect(page.getByLabel('What did you get done?')).toHaveValue('Fixed the address form.');
  await page.getByLabel('Is anything in your way?').fill('Waiting for a test account from Zainab.');
  // The report keeps the files that are left in it.
  await page.getByRole('button', { name: 'Remove Before.txt' }).click();
  await page.getByRole('button', { name: 'Send again' }).click();
  await expect(page.getByText('Waiting for review')).toBeVisible();

  await manager.reload();
  await expect(manager.getByText('Waiting for a test account from Zainab.')).toBeVisible();
  await expect(manager.getByRole('list', { name: 'Files' }).getByRole('listitem')).toHaveCount(1);
  const [file] = await Promise.all([manager.waitForEvent('download'), manager.getByRole('button', { name: 'Download After.txt' }).click()]);
  expect(file.suggestedFilename()).toBe('After.txt');
  await expectAccessible(manager, 'ws-report');
  await manager.getByRole('button', { name: 'Approve' }).click();
  await expect(manager.getByText('Approved', { exact: true })).toBeVisible();
  await page.goto(`/reports?date=${owed}`);
  await expect(page.getByText('This report has been approved.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send again' })).toHaveCount(0);
  noErrors();
  managerNoErrors();
});

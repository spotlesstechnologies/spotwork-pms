import { expect, type Page, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { expectAccessible, signIn, watchForErrors } from '../src/shared/testing/e2e';

test.use({ actionTimeout: 15_000 });

const choose = async (page: Page, button: string, name: string, text: string) => {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: button }).click()]);
  await chooser.setFiles({ name, mimeType: 'text/plain', buffer: Buffer.from(text) });
};
const library = async (page: Page) => {
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Documents' }).click();
  await page.getByRole('navigation', { name: 'View' }).getByRole('link', { name: 'Library' }).click();
};
const downloaded = async (page: Page, button: string | RegExp) => {
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: button }).click()]);
  return { name: download.suggestedFilename(), text: await readFile(await download.path(), 'utf8') };
};

test('a department keeps a document in a folder, with every version of it', async ({ page, browser }) => {
  test.setTimeout(150_000);
  const noErrors = watchForErrors(page);
  await signIn(page, 'seun');
  await library(page);
  await expectAccessible(page, 'ws-library');
  await page.getByRole('list', { name: 'Departments' }).getByRole('link', { name: 'Engineering, SpotEat' }).click();
  await expect(page.getByRole('button', { name: 'New folder' })).toBeVisible();
  const place = page.url();

  await page.getByRole('button', { name: 'New folder' }).click();
  await page.getByLabel('Name').fill('Price lists');
  await page.getByRole('dialog').getByRole('button', { name: 'Create' }).click();
  await page.getByRole('list', { name: 'Folders here' }).getByRole('link', { name: 'Price lists' }).click();
  await expect(page.getByRole('navigation', { name: 'Folders' }).getByText('Price lists')).toHaveAttribute('aria-current', 'page');
  await choose(page, 'Add documents', 'Prices.txt', 'Rice 500');
  await expect(page.getByRole('table', { name: 'Documents' }).getByRole('link', { name: 'Prices.txt' })).toBeVisible();
  await expectAccessible(page, 'ws-library-folder');
  await page.getByRole('link', { name: 'Prices.txt' }).click();
  await expect(page.getByRole('heading', { name: 'Prices.txt' })).toBeVisible();
  const address = page.url();

  // A colleague of the department changes it.
  const other = await (await browser.newContext()).newPage();
  await signIn(other, 'chidi');
  await expect(other.getByRole('navigation', { name: 'Main' })).toBeVisible();
  await other.goto(address);
  await choose(other, 'Add a new version', 'Prices January.txt', 'Rice 550');
  await other.getByLabel('What changed').fill('New price of rice');
  await other.getByRole('button', { name: 'Save as version 2' }).click();
  await expect(other.getByRole('row', { name: /^2 Current/ })).toContainText('New price of rice');

  // Nothing is lost: the first can still be opened, and used again.
  await page.reload();
  expect(await downloaded(page, 'Download version 1')).toEqual({ name: 'Prices.txt', text: 'Rice 500' });
  expect(await downloaded(page, /^Download$/)).toEqual({ name: 'Prices.txt', text: 'Rice 550' });
  await page.getByRole('button', { name: 'Use again: version 1' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Use again' }).click();
  await expect(page.getByRole('row', { name: /^3 Current/ })).toContainText('Version 1 again');
  await expect(page.getByRole('table', { name: 'Versions' }).getByRole('row')).toHaveCount(4);
  await expectAccessible(page, 'ws-library-document');
  expect((await downloaded(page, /^Download$/)).text).toBe('Rice 500');

  // Moved to the top, deleted, and brought back.
  await page.getByRole('button', { name: 'Rename or move' }).click();
  await page.getByRole('dialog').getByRole('textbox', { name: 'Name' }).fill('Prices 2027.txt');
  await page.getByRole('dialog').getByRole('combobox', { name: 'Folder' }).selectOption({ index: 0 });
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('heading', { name: 'Prices 2027.txt' })).toBeVisible();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await expect(page).toHaveURL(place);
  await expect(page.getByRole('list', { name: 'Bin' })).toContainText('Prices 2027.txt');
  await expectAccessible(page, 'ws-library-bin');
  await page.getByRole('button', { name: 'Bring back Prices 2027.txt' }).click();
  await expect(page.getByRole('table', { name: 'Documents' }).getByRole('link', { name: 'Prices 2027.txt' })).toBeVisible();
  await page.getByRole('button', { name: 'Delete the folder Price lists' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByRole('list', { name: 'Folders here' })).toHaveCount(0);
  noErrors();
});

test('private files are the owner’s only, and company files are read by its people', async ({ page, browser }) => {
  test.setTimeout(90_000);
  await signIn(page, 'zainab');
  await library(page);
  await page.getByRole('link', { name: 'My files' }).click();
  await choose(page, 'Add documents', 'My own plan.txt', 'Mine');
  await page.getByRole('link', { name: 'My own plan.txt' }).click();
  await expect(page.getByRole('heading', { name: 'My own plan.txt' })).toBeVisible();
  const address = page.url();
  await library(page);
  await page.getByRole('list', { name: 'Companies' }).getByRole('link').first().click();
  await expect(page.getByText('Nothing here yet.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add documents' })).toHaveCount(0);

  const boss = await (await browser.newContext()).newPage();
  await signIn(boss, 'adaeze');
  await expect(boss.getByRole('navigation', { name: 'Main' })).toBeVisible();
  await boss.goto(address);
  await expect(boss.getByText('That document was not found.')).toBeVisible();
});

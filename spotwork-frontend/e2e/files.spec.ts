import { expect, type Page, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { expectAccessible, signIn, watchForErrors } from '../src/shared/testing/e2e';

// The browser plays a beep in place of a microphone, and does not ask before using it.
test.use({ actionTimeout: 15_000, launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] } });

/** A picture made by the browser itself, so that it is certain to be a real one. */
const picture = async (page: Page) =>
  Buffer.from(
    await page.evaluate(() => {
      const c = Object.assign(document.createElement('canvas'), { width: 640, height: 400 });
      const d = c.getContext('2d')!;
      d.fillStyle = '#0f5c4d';
      d.fillRect(0, 0, 640, 400);
      d.fillStyle = '#f2b544';
      d.beginPath();
      d.arc(420, 200, 110, 0, 7);
      d.fill();
      return c.toDataURL('image/png').split(',')[1]!;
    }),
    'base64',
  );
/** As if a file were dragged from the desktop. */
const drop = async (page: Page, target: string, name: string, text: string) => {
  const data = await page.evaluateHandle(
    ([n, t]) => {
      const d = new DataTransfer();
      d.items.add(new File([t!], n!));
      return d;
    },
    [name, text],
  );
  await page.locator(target).dispatchEvent('dragover', { dataTransfer: data });
  await expect(page.getByText('Drop files to add them')).toBeVisible();
  await page.locator(target).dispatchEvent('drop', { dataTransfer: data });
};

test('pictures, documents and voice notes reach a colleague in chat', async ({ page, browser }) => {
  test.setTimeout(120_000);
  const noErrors = watchForErrors(page);
  await signIn(page, 'folake');
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
  await page.goto('/chat');
  await page.getByRole('button', { name: 'New', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Message', exact: true }).click();
  await page.getByLabel('Find people').fill('ibrahim');
  await page.getByRole('dialog').getByLabel(/Ibrahim Musa/).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Open conversation' }).click();
  const box = page.getByRole('textbox', { name: 'Message Ibrahim Musa' });
  await expect(box).toBeVisible();
  const waiting = page.getByRole('list', { name: 'Files to add' });
  const log = page.getByRole('log', { name: 'Messages' });
  const send = page.getByRole('button', { name: 'Send', exact: true });
  await expect(send).toBeDisabled();

  // A program is refused, in words, and does not go along with the rest.
  const choose = page.locator('input[type=file]');
  await choose.setInputFiles([
    { name: 'Launch poster.png', mimeType: 'image/png', buffer: await picture(page) },
    { name: 'setup.exe', mimeType: 'application/octet-stream', buffer: Buffer.from('MZ') },
  ]);
  await expect(waiting.getByRole('alert')).toContainText('Programs and scripts cannot be shared here');
  await expect(waiting.getByRole('listitem').filter({ hasText: 'Launch poster.png' })).toContainText('KB');
  await page.getByRole('button', { name: 'Leave out setup.exe' }).click();
  await drop(page, '[aria-label="Messages"]', 'Captions.txt', 'Fresh meals, one tap away.');
  await expect(waiting.getByRole('listitem')).toHaveCount(2);
  await expectAccessible(page, 'ws-chat-adding');
  await box.fill('The poster and its captions');
  await box.press('Enter');
  await expect(waiting).toHaveCount(0);
  await expect(log.getByRole('img', { name: 'Launch poster.png' })).toBeVisible();

  // Files alone are enough, and so is a voice.
  await page.getByRole('button', { name: 'Record a voice note' }).click();
  await expect(page.getByRole('group', { name: 'Voice note' })).toContainText('0:02', { timeout: 10_000 });
  await expectAccessible(page, 'ws-chat-recording');
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(waiting).toContainText('Voice note');
  await expect(send).toBeEnabled();
  await send.click();
  await expect(log.getByRole('button', { name: /Play voice note, 0:0\d/ })).toBeVisible();

  const colleague = await (await browser.newContext()).newPage();
  const colleagueNoErrors = watchForErrors(colleague);
  await signIn(colleague, 'ibrahim');
  await expect(colleague.getByRole('navigation', { name: 'Main' })).toBeVisible();
  await colleague.goto(page.url());
  const theirs = colleague.getByRole('log', { name: 'Messages' });
  const image = theirs.getByRole('img', { name: 'Launch poster.png' });
  await expect(image).toBeVisible();
  expect(await image.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(640);
  await theirs.getByRole('button', { name: 'Open Launch poster.png' }).click();
  await expect(colleague.getByRole('dialog').getByRole('img')).toBeVisible();
  await expectAccessible(colleague, 'ws-chat-picture');
  await colleague.getByRole('button', { name: 'Close' }).click();
  const [saved] = await Promise.all([colleague.waitForEvent('download'), theirs.getByRole('button', { name: /Captions\.txt/ }).click()]);
  expect(saved.suggestedFilename()).toBe('Captions.txt');
  expect(await readFile(await saved.path(), 'utf8')).toBe('Fresh meals, one tap away.');
  await theirs.getByRole('button', { name: /Play voice note/ }).click();
  const sound = theirs.locator('audio');
  await expect.poll(() => sound.evaluate((a: HTMLAudioElement) => a.currentTime)).toBeGreaterThan(0.3);
  await expectAccessible(colleague, 'ws-chat-files');

  // Deleting the message takes its files away.
  await log.getByRole('listitem').filter({ hasText: 'The poster and its captions' }).getByRole('button', { name: /More for Folake/ }).click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await page.getByRole('button', { name: 'Delete message' }).click();
  await expect(theirs.getByText('This message was deleted.')).toBeVisible();
  await expect(theirs.getByRole('img', { name: 'Launch poster.png' })).toHaveCount(0);
  noErrors();
  colleagueNoErrors();
});

test('files are added to a task and taken away again', async ({ page }) => {
  const noErrors = watchForErrors(page);
  await signIn(page, 'folake');
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
  await page.goto('/tasks/BRAND-1');
  await expect(page.getByText('No files yet.')).toBeVisible();
  await page.locator('input[type=file]').setInputFiles({ name: 'Brief.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.7 brief') });
  const files = page.getByRole('list', { name: 'Files', exact: true });
  await expect(files.getByRole('listitem')).toContainText('Brief.pdf');
  await expect(page.getByRole('list', { name: 'Files to add' })).toHaveCount(0);
  await expect(page.getByText('added the file Brief.pdf')).toBeVisible();
  await expectAccessible(page, 'ws-task-files');
  await page.getByRole('button', { name: 'Remove Brief.pdf' }).click();
  await expect(page.getByText('No files yet.')).toBeVisible();
  noErrors();
});

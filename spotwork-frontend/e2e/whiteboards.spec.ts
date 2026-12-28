import { expect, type Page, test } from '@playwright/test';
import { expectAccessible, signIn, watchForErrors } from '../src/shared/testing/e2e';

const go = (page: Page, name: string) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name }).click();

test('two people work on a whiteboard at the same time', async ({ browser }) => {
  test.setTimeout(240_000);
  const seun = await (await browser.newContext()).newPage();
  const noErrors = watchForErrors(seun);
  const dialog = seun.getByRole('dialog');
  await signIn(seun, 'seun');
  await go(seun, 'Whiteboards');
  await seun.getByRole('button', { name: 'New whiteboard' }).click();
  await dialog.getByLabel('Title').fill('Checkout ideas');
  await dialog.getByRole('radio', { name: 'Flowchart' }).check();
  await expectAccessible(seun, 'ws-board-new');
  await dialog.getByRole('button', { name: 'Create' }).click();
  const paper = (page: Page) => page.getByRole('application');
  const things = (page: Page) => page.getByRole('list', { name: 'On the board' });
  await expect(things(seun)).toContainText('Decision: Decision?');
  await expect(things(seun).getByRole('listitem')).toHaveCount(9);
  await seun.getByRole('button', { name: 'Share' }).click();
  await dialog.getByLabel('Add someone').selectOption({ label: 'Zainab Yusuf, QA Engineer' });
  await dialog.getByLabel('What Zainab Yusuf may do').selectOption({ label: 'Can change it' });
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(seun.getByText('Sharing saved')).toBeVisible();

  const zainab = await (await browser.newContext()).newPage();
  await signIn(zainab, 'zainab');
  await expect(zainab.getByRole('navigation', { name: 'Main' })).toBeVisible();
  await zainab.goto(seun.url());
  await expect(things(zainab).getByRole('listitem')).toHaveCount(9);

  // A note, put down with the mouse.
  await seun.getByRole('button', { name: 'Sticky note' }).click();
  await paper(seun).click({ position: { x: 90, y: 90 } });
  await seun.getByRole('textbox', { name: 'Words of this sticky note' }).fill('Save the card');
  await seun.keyboard.press('Escape');
  await expect(things(zainab)).toContainText('Sticky note: Save the card');
  // Moved, undone, done again, and seen by the other each time.
  const box = (await paper(seun).boundingBox())!;
  await seun.mouse.move(box.x + 90, box.y + 90);
  await seun.mouse.down();
  await seun.mouse.move(box.x + 200, box.y + 190, { steps: 5 });
  await seun.mouse.up();
  await expect(zainab.getByText('Here now: Seun Alabi')).toBeVisible();
  // One with the keyboard alone.
  await zainab.getByRole('button', { name: 'Box', exact: true }).press('Enter');
  await zainab.getByRole('textbox', { name: 'Words of this box' }).fill('Pay later');
  await zainab.keyboard.press('Control+Enter');
  await expect(things(seun)).toContainText('Box: Pay later');
  await things(seun).getByRole('button', { name: 'Sticky note: Save the card' }).click();
  await seun.getByRole('button', { name: 'Pink' }).click();
  await seun.getByRole('toolbar', { name: 'What is selected' }).getByRole('button', { name: 'Delete' }).click();
  await expect(things(zainab)).not.toContainText('Save the card');
  await seun.getByRole('button', { name: 'Undo' }).click();
  await expect(things(zainab)).toContainText('Save the card');

  await things(zainab).getByRole('button', { name: 'Box: Pay later' }).click();
  await zainab.getByLabel('Add a comment').fill('Is this allowed?');
  await zainab.getByRole('button', { name: 'Comment', exact: true }).click();
  await expect(seun.getByRole('list', { name: 'Comments' })).toContainText('Is this allowed?');
  await expect(seun.getByText('Saved', { exact: true })).toBeVisible();
  await expectAccessible(seun, 'ws-board');
  await seun.getByRole('button', { name: 'Settled' }).click();
  await expect(seun.getByText('No open comments.')).toBeVisible();

  for (const [format, ending] of [['Picture (.png)', 'png'], ['Drawing that stays sharp at any size (.svg)', 'svg']] as const) {
    await seun.getByRole('button', { name: 'Export' }).click();
    await dialog.getByLabel('Format').selectOption({ label: format });
    const [file] = await Promise.all([seun.waitForEvent('download'), dialog.getByRole('button', { name: 'Export' }).click()]);
    expect(file.suggestedFilename()).toBe(`Checkout ideas.${ending}`);
    await expect(dialog).toHaveCount(0);
  }

  // No longer shared: the board closes for her at once.
  await seun.getByRole('button', { name: 'Share' }).click();
  await dialog.getByRole('button', { name: 'Stop sharing with Zainab Yusuf' }).click();
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(zainab.getByText('You can no longer change this whiteboard')).toBeVisible();
  await seun.reload();
  await expect(things(seun)).toContainText('Save the card');
  await go(seun, 'Whiteboards');
  await expect(seun.getByRole('list', { name: 'Whiteboards' })).toContainText('Checkout ideas');
  await expectAccessible(seun, 'ws-boards');
  noErrors();
});

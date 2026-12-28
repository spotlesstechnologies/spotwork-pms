import { expect, test } from '@playwright/test';
import { companyToday, shiftDay } from '../src/shared/lib/format';
import { expectAccessible, signIn, watchForErrors } from '../src/shared/testing/e2e';

test('a manager starts from a template, repeats a task and sends out a release', async ({ page }) => {
  test.setTimeout(240_000);
  const noErrors = watchForErrors(page);
  await signIn(page, 'chidi');
  await page.getByRole('link', { name: 'Projects', exact: true }).click();
  const dialog = page.getByRole('dialog');
  const view = (name: string) => page.getByRole('navigation', { name: 'Project views' }).getByRole('link', { name, exact: true });

  await expect(page.getByRole('list', { name: 'Templates' })).toContainText('Welcome a restaurant');
  await page.getByRole('button', { name: 'New project' }).click();
  await dialog.getByLabel('Start from').selectOption({ label: 'Welcome a restaurant (4 tasks, 1 milestone)' });
  await dialog.getByLabel('Name', { exact: true }).fill('Welcome Mama Ngozi');
  await dialog.getByLabel('Key').fill('MAMA');
  await dialog.getByLabel('Belongs to').selectOption({ label: 'SpotEat, Engineering' });
  await dialog.getByLabel('Starts').fill(shiftDay(companyToday(), 7));
  await expectAccessible(page, 'ws-new-from-template');
  await dialog.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByRole('heading', { name: 'Welcome Mama Ngozi', level: 1 })).toBeVisible();
  const board = page.getByRole('region', { name: 'Board' });
  await expect(board.getByRole('link', { name: 'Photograph the menu' })).toBeVisible();

  await view('Epics and releases').click();
  await expect(page.getByText('No epics yet.')).toBeVisible();
  await page.getByRole('button', { name: 'Add epic' }).click();
  await dialog.getByLabel('Name').fill('A calm first week');
  await dialog.getByRole('button', { name: 'Add epic' }).click();
  for (const name of ['1.0', '1.1']) {
    await page.getByRole('button', { name: 'Add release' }).click();
    await dialog.getByLabel('Name').fill(name);
    await dialog.getByRole('button', { name: 'Add release' }).click();
    await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
  }

  for (const title of ['Sign the agreement', 'Train the kitchen team']) {
    await view('Board').click();
    await board.getByRole('link', { name: title }).click();
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    await dialog.getByLabel('Epic').selectOption({ label: 'A calm first week' });
    await dialog.getByLabel('Release').selectOption({ label: '1.0' });
    await dialog.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText('set the release to 1.0')).toBeVisible();
    if (title === 'Sign the agreement') {
      await page.getByRole('button', { name: 'In Progress' }).click();
      await page.getByRole('button', { name: 'Done', exact: true }).click();
      await expect(page.getByText('changed the status from In Progress to Done')).toBeVisible();
    }
    await page.getByRole('button', { name: 'Close task' }).click();
  }

  await view('Epics and releases').click();
  await expect(page.getByRole('list', { name: 'Epics' })).toContainText('1 of 2 done');
  await page.getByRole('button', { name: 'Release 1.0', exact: true }).click();
  await expect(dialog.getByLabel('Move 1 open task to')).toHaveValue(/.+/);
  await expectAccessible(page, 'ws-publish');
  await dialog.getByRole('button', { name: 'Mark as released' }).click();
  await expect(page.getByRole('list', { name: 'Releases' })).toContainText('Released');
  await expect(page.getByRole('button', { name: 'Delete 1.0', exact: true })).toHaveCount(0);
  await expectAccessible(page, 'ws-goals');
  await page.getByRole('main').getByRole('link', { name: 'See tasks of 1.1' }).click();
  await expect(page.getByRole('main').getByRole('link', { name: 'Train the kitchen team' })).toBeVisible();
  await expect(page.getByRole('main').getByRole('link', { name: 'Sign the agreement' })).toHaveCount(0);

  await view('About and people').click();
  await page.getByRole('button', { name: 'Add repeating task' }).click();
  await dialog.getByLabel('Title').fill('Call the kitchen');
  await dialog.getByLabel('Repeats').selectOption({ label: 'Every weekday' });
  await dialog.getByLabel('Repeats').selectOption({ label: 'Daily' });
  await dialog.getByLabel('How many days apart?').fill('2');
  await dialog.getByLabel('Due after how many days?').fill('0');
  await dialog.getByLabel('Chidi Okafor').check();
  await expectAccessible(page, 'ws-new-repeat');
  await dialog.getByRole('button', { name: 'Add repeating task' }).click();
  const repeats = page.getByRole('list', { name: 'Repeating tasks' });
  await expect(repeats).toContainText('Every 2 days. Next on');
  await page.getByRole('button', { name: 'Pause Call the kitchen' }).click();
  await expect(repeats).toContainText('Paused');
  await expectAccessible(page, 'ws-repeats');
  await page.getByRole('button', { name: 'Save as template' }).click();
  await dialog.getByLabel('Name').fill('Calm welcome');
  await expectAccessible(page, 'ws-save-template');
  await dialog.getByRole('button', { name: 'Save template' }).click();

  // Its first day was today, so there is one already.
  await view('Board').click();
  await board.getByRole('link', { name: 'Call the kitchen' }).click();
  await expect(page.getByText('SpotWork added this repeating task')).toBeVisible();
  await expect(page.getByText('Added by a repeating task')).toBeVisible();
  await page.getByRole('button', { name: 'Close task' }).click();

  await page.getByRole('link', { name: 'Projects', exact: true }).click();
  await expect(page.getByRole('list', { name: 'Templates' })).toContainText('Calm welcome');
  await page.getByRole('list', { name: 'Templates' }).scrollIntoViewIfNeeded();
  await expectAccessible(page, 'ws-templates');
  await page.getByRole('button', { name: 'Delete template Calm welcome' }).click();
  await dialog.or(page.getByRole('alertdialog')).getByRole('button', { name: 'Delete template' }).click();
  await expect(page.getByRole('list', { name: 'Templates' })).not.toContainText('Calm welcome');
  noErrors();
});

test('someone can watch a task that is not theirs', async ({ page }) => {
  const noErrors = watchForErrors(page);
  await signIn(page, 'ibrahim');
  await page.getByRole('link', { name: 'Projects', exact: true }).click();
  await page.getByRole('link', { name: 'One Spotless campaign' }).click();
  const first = page.getByRole('region', { name: 'Board' }).getByRole('listitem').getByRole('link').first();
  const title = await first.innerText();
  await first.click();
  await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible();
  await page.getByRole('button', { name: 'Watch', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Stop watching' })).toBeVisible();
  await expectAccessible(page, 'ws-watching');
  await page.getByRole('button', { name: 'Close task' }).click();
  await page.getByRole('link', { name: /^My Work/ }).click();
  await page.getByRole('link', { name: 'Watching', exact: true }).click();
  await expect(page.getByRole('main').getByRole('link', { name: title })).toBeVisible();
  await expectAccessible(page, 'ws-watched');
  await page.getByRole('main').getByRole('link', { name: title }).click();
  await page.getByRole('button', { name: 'Stop watching' }).click();
  await expect(page.getByRole('button', { name: 'Watch', exact: true })).toBeVisible();
  noErrors();
});

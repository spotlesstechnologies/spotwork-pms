import { expect, type Page, test } from '@playwright/test';
import { expectAccessible, signIn, watchForErrors } from '../src/shared/testing/e2e';

const nav = (page: Page) => page.getByRole('navigation', { name: 'Main' });
const count = (page: Page, noun: string, n: number) => expect(page.getByRole('status').filter({ hasText: new RegExp(`^${n.toLocaleString('en-GB')} ${noun}s?(,|$)`) })).toBeVisible();

test('every figure on Home opens exactly the list it counts, for one person and for everyone', async ({ page }) => {
  test.setTimeout(120_000);
  const noErrors = watchForErrors(page);
  await signIn(page, 'chidi');
  for (const whose of ['My work', 'All I can see']) {
    for (const [name, noun] of [['Active Projects', 'project'], ['(My|All) Tasks', 'task'], ['Completed', 'task'], ['In Progress', 'task'], ['Overdue', 'task']] as const) {
      await page.getByRole('group', { name: 'Whose work' }).getByRole('button', { name: whose }).click();
      const figure = page.getByRole('region', { name: 'Figures' }).getByRole('link', { name: new RegExp(`^${name}`) });
      await expect(figure).toContainText(/\d/);
      const n = parseInt((await figure.innerText()).split('\n').find((line) => /^\d+$/.test(line.trim()))!);
      await figure.click();
      if (n) await count(page, noun, n);
      else await expect(page.getByText(/^No (tasks|projects) match\.$/)).toBeVisible();
      await nav(page).getByRole('link', { name: 'Dashboard' }).click();
    }
  }
  // The parts of the ring add up to the whole, and lead to their tasks.
  const parts = page.getByRole('list', { name: 'Tasks by status' }).getByRole('link');
  await expect(parts).toHaveCount(4);
  const numbers = (await parts.allInnerTexts()).map((t) => t.match(/\d+/g)!.map(Number));
  const image = (await page.getByRole('img', { name: /^\d+ tasks?: completed/ }).getAttribute('aria-label'))!;
  expect(numbers.reduce((sum, [n]) => sum + n!, 0)).toBe(parseInt(image));
  expect(numbers.reduce((sum, [, share]) => sum + share!, 0)).toBe(100);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Recent activity' })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'Loading' })).toHaveCount(0);
  await expectAccessible(page, 'ws-dashboard');
  noErrors();
});

test('someone arranges their Home, and finds it so on another computer', async ({ page, browser }) => {
  await signIn(page, 'folake');
  await page.getByRole('button', { name: 'Customise' }).click();
  const dialog = page.getByRole('dialog', { name: 'Customise the dashboard' });
  await dialog.getByRole('checkbox', { name: 'Where You Work' }).uncheck();
  await dialog.getByRole('button', { name: 'Move Task Overview up' }).click();
  await expectAccessible(page, 'ws-customise');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toBeHidden();
  const elsewhere = await (await browser.newContext()).newPage();
  await signIn(elsewhere, 'folake');
  await expect(elsewhere.getByRole('main').getByRole('heading', { level: 2 }).first()).toHaveText(/^Task Overview/);
  await expect(elsewhere.getByRole('heading', { name: 'Where you work' })).toHaveCount(0);
});

test('search finds records and pages, and only those the person may open', async ({ page }) => {
  await signIn(page, 'kelechi');
  await expect(nav(page)).toBeVisible();
  await page.keyboard.press('Control+k');
  const search = page.getByRole('combobox', { name: 'Search' });
  await search.fill('EAT-1');
  await expect(page.getByRole('option', { name: /EAT-1,/ })).toBeVisible();
  await expectAccessible(page, 'ws-search');
  await search.fill('chidi');
  await expect(page.getByRole('option', { name: /Chidi Okafor/ })).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Chidi Okafor' })).toBeVisible();

  // Bola works at another company.
  await page.keyboard.press('Control+k');
  await search.fill('bola');
  await expect(page.getByText('Nothing matches.')).toBeVisible();
  await search.fill('calen');
  await page.getByRole('option', { name: 'Calendar' }).click();
  await expect(page.getByRole('heading', { name: 'Calendar', level: 1 })).toBeVisible();
});

test('a task is created from anywhere, finished from Home, and seen in the activity', async ({ page }) => {
  test.setTimeout(90_000);
  const noErrors = watchForErrors(page);
  await signIn(page, 'chidi');
  await expect(nav(page)).toBeVisible();
  // With the keyboard: "c", then "t".
  await page.keyboard.press('c');
  await page.keyboard.press('t');
  const dialog = page.getByRole('dialog', { name: 'Create a task' });
  const project = dialog.getByLabel('Project');
  await expect(project.getByRole('option')).not.toHaveCount(1);
  const wanted = (await project.getByRole('option').allInnerTexts()).find((t) => t.includes('SpotEat'))!;
  await project.selectOption({ label: wanted });
  await dialog.getByLabel('Title').fill('Order the printed menus');
  await dialog.getByLabel('Due').fill(new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos' }).format(new Date()));
  await dialog.getByLabel('Chidi Okafor').check();
  await expectAccessible(page, 'ws-new-task');
  await dialog.getByRole('button', { name: 'Create task' }).click();
  await expect(dialog).toBeHidden();

  await page.getByLabel('Which tasks').selectOption({ label: 'Today' });
  const mine = page.getByRole('list', { name: 'My tasks' });
  const row = mine.getByRole('listitem').filter({ hasText: 'Order the printed menus' });
  await expect(row).toBeVisible();
  await row.getByRole('button', { name: /^Finish/ }).click();
  // Its workflow does not go from the start to the end in one step, and says so.
  await expect(page.getByText(/cannot be finished from|is finished/)).toBeVisible();

  await nav(page).getByRole('link', { name: 'Activity' }).click();
  const change = page.getByRole('listitem').filter({ hasText: 'Order the printed menus' }).first();
  await expect(change).toContainText('Chidi Okafor');
  await expectAccessible(page, 'ws-activity');
  await change.getByRole('link').click();
  await expect(page.getByRole('heading', { name: 'Order the printed menus' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Recently opened' }).getByRole('link', { name: /Order the printed menus/ })).toBeVisible();
  noErrors();
});

test('a favourite project stays in the navigation, and letters can be switched off', async ({ page }) => {
  await signIn(page, 'amara');
  await nav(page).getByRole('link', { name: 'Projects', exact: true }).click();
  const star = page.getByRole('button', { name: /^Favourite/ }).first();
  const name = (await star.getAttribute('aria-label'))!.replace('Favourite ', '');
  await star.click();
  await expect(star).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('region', { name: 'Favourites' }).getByRole('link', { name })).toBeVisible();
  await page.getByRole('navigation', { name: 'View' }).getByRole('link', { name: 'Favourites' }).click();
  await count(page, 'project', 1);
  await expectAccessible(page, 'ws-favourites');

  await page.keyboard.press('?');
  const help = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
  await expect(help.getByText('Go to Calendar')).toBeVisible();
  await expectAccessible(page, 'ws-shortcuts');
  await help.getByLabel(/Use letter shortcuts/).uncheck();
  await page.keyboard.press('Escape');
  await page.keyboard.press('g');
  await page.keyboard.press('k');
  await expect(page).toHaveURL(/view=favourites/);
  await star.click();
  await expect(page.getByText('You have no favourites here yet.')).toBeVisible();
});

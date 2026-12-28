import { expect, type Page, test } from '@playwright/test';
import { expectAccessible, signIn, watchForErrors } from '../src/shared/testing/e2e';

const column = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const card = (page: Page, title: string) => page.getByRole('listitem').filter({ hasText: title });

test('a project manager plans a project, and a colleague works on it', async ({ page, browser }) => {
  test.setTimeout(120_000);
  const noErrors = watchForErrors(page);
  await signIn(page, 'bola');
  await page.getByRole('link', { name: 'Projects', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Driver onboarding' })).toBeVisible();
  await expect(page.getByText('Checkout refresh')).toHaveCount(0);
  await expectAccessible(page, 'ws-projects');

  await page.getByRole('button', { name: 'New project' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Fleet upkeep');
  await expect(page.getByLabel('Key', { exact: true })).toHaveValue('FLEE');
  await page.getByLabel('Belongs to').selectOption({ label: 'SpotRide, whole organisation' });
  await page.getByLabel('Starts').fill('2027-03-01');
  await page.getByLabel('Due').fill('2027-01-01');
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByText('The due date is before the start date.')).toBeVisible();
  await page.getByLabel('Due').fill('2027-06-01');
  await expectAccessible(page, 'ws-new-project');
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByRole('heading', { name: 'Fleet upkeep' })).toBeVisible();

  await page.getByRole('link', { name: 'About and people' }).click();
  await page.getByRole('button', { name: 'Add people' }).click();
  await page.getByRole('dialog').getByLabel('Find people').fill('Emeka');
  await page.getByRole('dialog').getByRole('checkbox', { name: 'Emeka Duru' }).check();
  await page.getByRole('dialog').getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByRole('cell', { name: 'Emeka Duru', exact: true })).toBeVisible();
  await expectAccessible(page, 'ws-project-about');

  await page.getByRole('link', { name: 'Board', exact: true }).click();
  for (const title of ['Inspect the brakes', 'Order new tyres']) {
    await page.getByRole('button', { name: 'New task' }).click();
    await page.getByLabel('Title').fill(title);
    await page.getByLabel('Emeka Duru').check();
    await page.getByRole('button', { name: 'Create task' }).click();
    await expect(column(page, 'To Do').getByRole('link', { name: title })).toBeVisible();
  }

  // With the mouse: to another status, then back to a place above its neighbour.
  await card(page, 'Order new tyres').dragTo(column(page, 'In Progress'));
  await expect(column(page, 'In Progress').getByText('Order new tyres')).toBeVisible();
  await card(page, 'Order new tyres').dragTo(card(page, 'Inspect the brakes'));
  await expect(column(page, 'To Do').getByRole('listitem')).toHaveText([/Order new tyres/, /Inspect the brakes/]);
  // The workflow does not lead from To Do to Completed, so the card stays.
  await card(page, 'Order new tyres').dragTo(column(page, 'Completed'));
  await expect(column(page, 'Completed').getByRole('listitem')).toHaveCount(0);
  await page.reload();
  await expect(column(page, 'To Do').getByRole('listitem')).toHaveText([/Order new tyres/, /Inspect the brakes/]);

  // With the keyboard.
  await page.getByRole('button', { name: 'Move FLEE-1' }).focus();
  await page.keyboard.press('Enter');
  await page.getByRole('menuitem', { name: 'Move up' }).press('Enter');
  await expect(column(page, 'To Do').getByRole('listitem')).toHaveText([/Inspect the brakes/, /Order new tyres/]);
  await expectAccessible(page, 'ws-board');

  // The colleague finds the work, does it, and says so.
  const colleague = await (await browser.newContext()).newPage();
  await signIn(colleague, 'emeka');
  await colleague.getByRole('link', { name: /^My Work/ }).click();
  await expect(colleague.getByRole('heading', { name: 'My work', level: 1 })).toBeVisible();
  await expect(colleague.getByRole('link', { name: 'Check documents within one day' })).toBeVisible();
  await expectAccessible(colleague, 'ws-my-tasks');
  await colleague.getByRole('link', { name: 'Inspect the brakes' }).click();
  await colleague.getByRole('button', { name: 'Add a task this one waits for' }).click();
  await colleague.getByLabel('Task', { exact: true }).fill('FLEE-2');
  await colleague.getByRole('dialog').getByRole('button', { name: 'Add', exact: true }).click();
  await expect(colleague.getByRole('link', { name: /FLEE-2/ })).toBeVisible();
  await colleague.getByRole('button', { name: 'In Progress' }).click();
  await colleague.getByRole('button', { name: 'Completed' }).click();
  await expect(colleague.getByText('Finish the tasks this one is waiting for first.')).toBeVisible();
  await colleague.getByRole('button', { name: 'Stop waiting for FLEE-2' }).click();
  await expect(colleague.getByText('This task is not waiting for anything.')).toBeVisible();
  await colleague.getByRole('button', { name: 'Completed' }).click();
  await expect(colleague.getByText('changed the status from In Progress to Completed')).toBeVisible();
  await colleague.getByLabel('Add a comment').fill('Pads replaced on all vans.');
  await colleague.getByRole('button', { name: 'Comment', exact: true }).click();
  await expect(colleague.getByRole('listitem').filter({ hasText: 'Pads replaced on all vans.' })).toBeVisible();
  await expectAccessible(colleague, 'ws-task');

  // The board catches up by itself.
  await expect(column(page, 'Completed').getByText('Inspect the brakes')).toBeVisible({ timeout: 25_000 });
  noErrors();
});

test('someone outside a project cannot open it or its tasks', async ({ page }) => {
  await signIn(page, 'musa');
  await page.getByRole('link', { name: 'Projects', exact: true }).click();
  await expect(page.getByText('You are not in any open project here.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'New project' })).toHaveCount(0);
  await page.goto('/tasks/EAT-1');
  await expect(page.getByText('That task was not found.')).toBeVisible();
});

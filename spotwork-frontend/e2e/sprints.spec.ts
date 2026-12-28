import { expect, type Page, test } from '@playwright/test';
import { expectAccessible, signIn, watchForErrors } from '../src/shared/testing/e2e';

const tasksIn = (page: Page, where: string) => page.getByRole('list', { name: `Tasks in ${where}`, exact: true });
const panel = (page: Page, name: string) => page.locator('section').filter({ has: page.getByRole('heading', { level: 2, name, exact: true }) });

test('a manager plans, runs and completes a sprint', async ({ page }) => {
  test.setTimeout(150_000);
  const noErrors = watchForErrors(page);
  await signIn(page, 'bola');
  await page.getByRole('link', { name: 'Projects', exact: true }).click();
  await page.getByRole('link', { name: 'Driver onboarding' }).click();
  const view = (name: string) => page.getByRole('navigation', { name: 'Project views' }).getByRole('link', { name, exact: true });
  const dialog = page.getByRole('dialog');
  await view('Sprints').click();
  await expect(tasksIn(page, 'the backlog').getByRole('listitem').filter({ hasText: 'RIDE-' })).toHaveCount(3);

  await page.getByRole('button', { name: 'New sprint' }).click();
  await expect(dialog.getByLabel('Name')).toHaveValue('Sprint 1');
  await dialog.getByLabel('Goal').fill('Drivers hear back within a day.');
  await expectAccessible(page, 'ws-new-sprint');
  await dialog.getByRole('button', { name: 'Create sprint' }).click();
  await expect(panel(page, 'Sprint 1').getByText('No tasks yet. Move some here from the backlog.')).toBeVisible();

  // With the mouse, then with the keyboard.
  const row = (title: string) => page.getByRole('listitem').filter({ hasText: title });
  await row('Check documents within one day').dragTo(panel(page, 'Sprint 1').getByText('No tasks yet.'));
  await expect(tasksIn(page, 'Sprint 1').getByText('Check documents within one day')).toBeVisible();
  await page.getByRole('button', { name: 'Move RIDE-2' }).focus();
  await page.keyboard.press('Enter');
  await page.getByRole('menuitem', { name: 'Move to Sprint 1' }).press('Enter');
  await expect(tasksIn(page, 'Sprint 1').getByRole('link')).toHaveText(['Check documents within one day', 'Book the inspection from the driver app']);
  await page.getByRole('button', { name: 'Move RIDE-2' }).click();
  await page.getByRole('menuitem', { name: 'Move up' }).click();
  await expect(tasksIn(page, 'Sprint 1').getByRole('link')).toHaveText(['Book the inspection from the driver app', 'Check documents within one day']);
  await page.getByLabel('Points for RIDE-1').selectOption('5');
  await page.getByLabel('Points for RIDE-2').selectOption('3');
  await expect(panel(page, 'Sprint 1').getByText('8 points in 2 tasks.')).toBeVisible();
  await page.reload();
  await expect(tasksIn(page, 'Sprint 1').getByRole('link')).toHaveText(['Book the inspection from the driver app', 'Check documents within one day']);

  await page.getByRole('button', { name: 'Start Sprint 1' }).click();
  await dialog.getByRole('button', { name: 'Start sprint' }).click();
  await expect(page.getByRole('img', { name: '8 points left, from 8 at the start.' })).toBeVisible();

  // Only the sprint's tasks on the board; finishing one shows in the chart.
  await page.getByRole('link', { name: 'Show on board' }).click();
  const board = page.getByRole('region', { name: 'Board' });
  await expect(board.getByRole('button', { name: /^Move RIDE/ })).toHaveCount(2);
  await page.getByRole('button', { name: 'Move RIDE-1' }).click();
  await page.getByRole('menuitem', { name: 'Move to Completed' }).click();
  await expect(page.getByRole('region', { name: 'Completed', exact: true }).getByText('Check documents within one day')).toBeVisible();
  await view('Sprints').click();
  await expect(page.getByRole('img', { name: '3 points left, from 8 at the start.' })).toBeVisible();
  await expect(panel(page, 'Sprint 1').getByText('5 of 8 points and 1 of 2 tasks finished.')).toBeVisible();

  await page.getByRole('button', { name: 'Complete Sprint 1' }).click();
  await expect(dialog.getByLabel('Move 1 unfinished task to')).toHaveValue('');
  await expectAccessible(page, 'ws-complete-sprint');
  await dialog.getByRole('button', { name: 'Complete sprint' }).click();
  await expect(tasksIn(page, 'the backlog').getByRole('link')).toHaveText(['Book the inspection from the driver app', 'Translate the training videos']);
  await page.getByRole('region', { name: 'Completed sprints' }).getByRole('link', { name: 'Sprint 1' }).click();
  await expect(panel(page, 'Finished in this sprint').getByRole('link')).toHaveText(['Check documents within one day']);
  await expect(page.getByRole('button', { name: /sprint/i })).toHaveCount(0);
  noErrors();
});

test('a running sprint shows its progress, and members can plan but not run it', async ({ page }) => {
  test.setTimeout(90_000);
  const noErrors = watchForErrors(page);
  await signIn(page, 'seun');
  await page.getByRole('link', { name: 'Projects', exact: true }).click();
  await page.getByRole('link', { name: 'Checkout refresh' }).click();
  await page.getByRole('navigation', { name: 'Project views' }).getByRole('link', { name: 'Sprints' }).click();
  const chart = page.getByRole('img', { name: /points left, from 24 at the start/ });
  await expect(chart).toBeVisible();
  await expect(tasksIn(page, 'Sprint 2').getByRole('button', { name: 'Move EAT-1', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /(Start|Complete|Edit|Delete) Sprint|New sprint/ })).toHaveCount(0);
  await expectAccessible(page, 'ws-sprints');

  await chart.hover();
  await expect(page.getByText('at an even pace')).toBeVisible();
  await page.getByText('Show as a table').click();
  await expect(page.getByRole('table', { name: 'The sprint day by day' }).getByRole('row')).toHaveCount(7);
  await expectAccessible(page, 'ws-sprints-table');

  await page.getByRole('region', { name: 'Completed sprints' }).getByRole('link', { name: 'Sprint 1' }).click();
  await expect(page.getByText('13 of 16 points and 2 of 3 tasks finished.')).toBeVisible();
  await expectAccessible(page, 'ws-sprint-record');
  noErrors();
});

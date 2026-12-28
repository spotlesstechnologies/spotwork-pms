import { expect, test } from '@playwright/test';
import { expectAccessible, signIn, watchForErrors } from '../src/shared/testing/e2e';

test('a manager changes the board, and tasks follow it', async ({ page }) => {
  test.setTimeout(120_000);
  const noErrors = watchForErrors(page);
  // The marketing project, so that other tests keep their board.
  await signIn(page, 'folake');
  await page.getByRole('link', { name: 'Projects', exact: true }).click();
  await page.getByRole('link', { name: 'One Spotless campaign' }).click();
  // Other pages have a button of the same name.
  await expect(page.getByRole('heading', { name: 'One Spotless campaign', level: 1 })).toBeVisible();
  const views = page.getByRole('navigation', { name: 'Project views' });
  const dialog = page.getByRole('dialog');
  const save = page.getByRole('button', { name: 'Save workflow' });
  await page.getByRole('button', { name: 'New task' }).click();
  await dialog.getByLabel('Title').fill('Print the posters');
  await dialog.getByRole('button', { name: 'Create task' }).click();
  await expect(page.getByRole('link', { name: 'Print the posters' })).toBeVisible();

  await views.getByRole('link', { name: 'About and people' }).click();
  await page.getByRole('link', { name: 'Change workflow' }).click();
  await expect(save).toBeDisabled();
  await page.getByRole('button', { name: 'Add status' }).click();
  await dialog.getByLabel('Name').fill('to do');
  await dialog.getByRole('button', { name: 'Add status' }).click();
  await expect(dialog.getByText('already has a status with that name')).toBeVisible();
  await dialog.getByLabel('Name').fill('Design');
  await dialog.getByRole('button', { name: 'Add status' }).click();
  await expect(page.getByText('You have changes that are not saved.')).toBeVisible();

  // Without a status that is ready to start, new tasks would have nowhere to begin.
  const row = (name: string) => page.getByRole('listitem').filter({ has: page.getByRole('button', { name: `Delete ${name}`, exact: true }) });
  await row('Reopened').getByLabel('Meaning').selectOption({ label: 'Being worked on' });
  await page.getByRole('button', { name: 'Delete To Do' }).click();
  await dialog.getByLabel('Move its tasks to').selectOption({ label: 'Design' });
  await dialog.getByRole('button', { name: 'Delete status' }).click();
  await save.click();
  await expect(page.getByText('Keep at least one status that is ready to start')).toBeVisible();
  await page.getByRole('button', { name: 'Discard changes' }).click();
  await expect(page.getByRole('button', { name: 'Delete To Do' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Delete Design' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Add status' }).click();
  await dialog.getByLabel('Name').fill('Design');
  await dialog.getByLabel('Meaning').selectOption({ label: 'Ready to start' });
  await dialog.getByRole('button', { name: 'Add status' }).click();
  await page.getByRole('button', { name: 'Move Design earlier' }).click();
  await row('Design').locator('summary').click();
  await expect(page.getByRole('group', { name: 'Where tasks in Design can move' }).getByLabel('Backlog')).toBeChecked();
  await expectAccessible(page, 'ws-workflow');
  await page.getByRole('button', { name: 'Delete To Do' }).click();
  await dialog.getByLabel('Move its tasks to').selectOption({ label: 'Design' });
  await expectAccessible(page, 'ws-workflow-delete');
  await dialog.getByRole('button', { name: 'Delete status' }).click();
  await save.click();
  await expect(page.getByText('Workflow saved')).toBeVisible();
  await expect(save).toBeDisabled();

  await views.getByRole('link', { name: 'Board', exact: true }).click();
  const board = page.getByRole('region', { name: 'Board' });
  await expect(board.getByRole('heading', { name: 'Design' })).toBeVisible();
  await expect(board.getByRole('heading', { name: 'To Do', exact: true })).toHaveCount(0);
  await page.getByRole('link', { name: 'Print the posters' }).click();
  await expect(page.getByText('changed the status from To Do to Design')).toBeVisible();
  noErrors();
});

test('a member can read the workflow but not change it', async ({ page }) => {
  await signIn(page, 'kelechi');
  await page.getByRole('link', { name: 'Projects', exact: true }).click();
  await page.getByRole('link', { name: 'Checkout refresh' }).click();
  await page.getByRole('link', { name: 'About and people' }).click();
  await page.getByRole('link', { name: 'See workflow' }).click();
  await expect(page.getByRole('heading', { name: 'Under Review' })).toBeVisible();
  await expect(page.getByRole('button', { name: /status|workflow/i })).toHaveCount(0);
});

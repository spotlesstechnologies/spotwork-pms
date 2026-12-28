import { expect, test } from '@playwright/test';
import { expectAccessible, signIn, watchForErrors } from '../src/shared/testing/e2e';

test('a manager builds an automation from a template, and it does its work', async ({ page }) => {
  test.setTimeout(150_000);
  const noErrors = watchForErrors(page);
  await signIn(page, 'chidi');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Projects', exact: true }).click();
  await page.getByRole('link', { name: 'Checkout refresh' }).first().click();
  const views = page.getByRole('navigation', { name: 'Project views' });
  await views.getByRole('link', { name: 'Automations' }).click();
  await expect(page.getByText('Nothing happens by itself yet.')).toBeVisible();

  const dialog = page.getByRole('dialog');
  await page.getByRole('button', { name: 'New automation' }).click();
  await dialog.getByRole('button', { name: 'Escalate overdue tasks' }).click();
  await dialog.getByLabel('What sets it off').selectOption('A task is created');
  await dialog.getByLabel('Name', { exact: true }).fill('Greet new bugs');
  await dialog.getByRole('button', { name: 'Add a condition' }).click();
  await dialog.getByLabel('Condition 1', { exact: true }).selectOption('The type is');
  await dialog.getByRole('button', { name: 'Remove step 2' }).click();
  await dialog.getByRole('button', { name: 'Add a step' }).click();
  await dialog.getByLabel('Step 2', { exact: true }).selectOption('Write a comment');
  await dialog.getByLabel('Words').fill('Thank you for {task}');
  await expectAccessible(page, 'ws-automation-builder');
  await dialog.getByRole('button', { name: 'Add and switch on' }).click();
  await expect(dialog).toHaveCount(0);
  const item = page.getByRole('listitem', { name: 'Greet new bugs' });
  await expect(item).toContainText('The type is bug');
  await expect(item).toContainText('Set the priority to urgent');
  await expectAccessible(page, 'ws-automations');

  await page.getByRole('button', { name: 'New task' }).first().click();
  await dialog.getByLabel('Title').fill('The basket forgets things');
  await dialog.getByLabel('Type').selectOption('Bug');
  await dialog.getByRole('button', { name: 'Create task' }).click();
  await expect(async () => {
    await page.reload();
    await expect(item).toContainText('Last set off', { timeout: 3_000 });
    await expect(item).toContainText('done', { timeout: 1_000 });
  }).toPass({ timeout: 60_000 });
  await page.getByRole('button', { name: 'History of Greet new bugs' }).click();
  await expect(dialog.getByRole('list', { name: 'Runs' })).toContainText('Comment written');
  await dialog.getByRole('button', { name: 'Close' }).click();

  await page.getByRole('button', { name: 'Switch off Greet new bugs' }).click();
  await expect(item).toContainText('Off');
  await page.getByRole('button', { name: 'Delete Greet new bugs' }).click();
  await dialog.getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText('Nothing happens by itself yet.')).toBeVisible();
  noErrors();
});

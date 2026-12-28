import { expect, test } from '@playwright/test';
import { expectAccessible, signIn, watchForErrors } from '../src/shared/testing/e2e';

test('the CEO assigns work, registers a risk and schedules a meeting from the portal', async ({ page }) => {
  test.setTimeout(150_000);
  const noErrors = watchForErrors(page);
  await signIn(page, 'adaeze');
  await expect(page.getByRole('heading', { name: 'Welcome, Adaeze' })).toBeVisible();
  const nav = page.getByRole('navigation', { name: 'Main' });
  const dialog = page.getByRole('dialog');
  const start = async (name: string) => {
    await page.getByRole('button', { name: 'Create', exact: true }).click();
    await page.getByRole('menuitem', { name }).click();
  };

  // A company of its own, from the list below the navigation.
  await page.getByRole('region', { name: 'Group companies' }).getByRole('link', { name: /SpotEat/ }).first().click();
  await expect(page.getByRole('heading', { name: 'SpotEat', level: 1 })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'Loading' })).toHaveCount(0);
  await expectAccessible(page, 'ad-company');

  // Its first project, with what the portal lets a leader do there.
  await page.getByRole('list', { name: 'Projects', exact: true }).getByRole('link').first().click();
  await expect(page.getByRole('heading', { name: 'Accountable lead' })).toBeVisible();
  const project = await page.getByRole('heading', { level: 1 }).innerText();
  await expectAccessible(page, 'ad-project');

  await start('Assign task');
  await dialog.getByLabel('Project').selectOption({ label: `${project}, SpotEat` });
  await dialog.getByLabel('Title').fill('Confirm merchant readiness');
  await expectAccessible(page, 'ad-assign');
  await dialog.getByRole('button', { name: 'Create task' }).click();
  await expect(dialog).toHaveCount(0);
  await page.getByRole('link', { name: 'Confirm merchant readiness' }).click();
  await expect(page.getByRole('dialog', { name: /^Task / }).getByRole('heading', { name: 'Confirm merchant readiness' })).toBeVisible();
  await expectAccessible(page, 'ad-task');
  await page.getByRole('button', { name: 'Close task' }).click();

  await start('Register risk');
  await dialog.getByLabel('Project').selectOption({ label: `${project}, SpotEat` });
  await dialog.getByLabel('What might happen?').fill('Payment partner is late');
  await dialog.getByRole('button', { name: 'Add risk' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('Payment partner is late')).toBeVisible();

  await start('Schedule meeting');
  await dialog.getByLabel('Title').fill('Executive review');
  await dialog.getByRole('button', { name: 'Create event' }).click();
  await expect(page.getByRole('heading', { name: 'Executive review' })).toBeVisible();
  await expect(page).toHaveURL(/\/calendar\//);

  // A file holds every row of the list it was made from.
  await nav.getByRole('link', { name: 'Teams & Employees' }).click();
  const people = parseInt(await page.getByRole('status').filter({ hasText: / people/ }).innerText());
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export' }).click()]);
  expect(file.suggestedFilename()).toMatch(/^employees-.*\.csv$/);
  await expect(page.getByText(`${people} rows saved`)).toBeVisible();
  noErrors();
});

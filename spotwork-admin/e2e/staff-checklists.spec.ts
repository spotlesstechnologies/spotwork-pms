import { expect, test } from '@playwright/test';
import { expectAccessible, signIn, watchForErrors } from '../src/shared/testing/e2e';

test('HR prepares for someone who leaves, changes the standard steps, and hands over what stays behind', async ({ page }) => {
  test.setTimeout(150_000);
  const noErrors = watchForErrors(page);
  await signIn(page, 'halima');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Joining & Leaving' }).click();
  const dialog = page.getByRole('dialog');
  await expect(page.getByRole('heading', { name: 'Joining & Leaving' })).toBeVisible();

  await page.getByRole('navigation', { name: 'View' }).getByRole('link', { name: 'Standard steps' }).click();
  await page.getByLabel('Which steps').selectOption({ label: 'When someone leaves' });
  const standard = page.getByRole('list', { name: 'Standard steps' }).getByRole('listitem');
  await expect(standard).toHaveCount(8);
  await expectAccessible(page, 'ad-checklist-standard');
  await page.getByRole('button', { name: 'Add a step' }).click();
  await standard.last().getByLabel('What').fill('Say goodbye together');
  await page.getByRole('button', { name: 'Save steps' }).click();
  await expect(page.getByText('Steps saved')).toBeVisible();
  await expect(standard).toHaveCount(9);

  await page.getByRole('button', { name: 'Start checklist' }).click();
  await dialog.getByLabel('Who?').selectOption({ label: 'Chidi Okafor' });
  await dialog.getByLabel('What for?').selectOption({ label: 'They leave' });
  await dialog.getByLabel('First or last day').fill(new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10));
  await dialog.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Leaving: Chidi Okafor' })).toBeVisible();
  const steps = page.getByRole('list', { name: 'Steps', exact: true });
  await expect(steps).toContainText('Say goodbye together');
  await steps.getByRole('checkbox', { name: 'Done: Confirm the last day in writing' }).check();
  await expect(page.getByText('1 of 9 done')).toBeVisible();
  await expectAccessible(page, 'ad-checklist');

  await page.getByRole('button', { name: 'Hand over what Chidi Okafor leaves behind' }).click();
  await dialog.getByLabel('To whom?').selectOption({ label: 'Ngozi Eze' });
  await expectAccessible(page, 'ad-handover');
  await dialog.getByRole('button', { name: 'Hand over', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Handed over' })).toBeVisible();

  await page.getByRole('button', { name: 'Finish' }).click();
  await expect(dialog).toContainText('8 steps are not done');
  await dialog.getByRole('button', { name: 'Finish' }).click();
  await expect(page.getByText(/^Finished \d/)).toBeVisible();
  noErrors();
});

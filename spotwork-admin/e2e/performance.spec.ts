import { expect, test } from '@playwright/test';
import { expectAccessible, signIn, watchForErrors } from '../src/shared/testing/e2e';

test('an objective is set with someone accountable, updated from its card and closed', async ({ page }) => {
  test.setTimeout(150_000);
  const noErrors = watchForErrors(page);
  const dialog = page.getByRole('dialog');
  await signIn(page, 'adaeze');
  const go = () => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Performance & KPIs' }).click();
  await go();
  await expect(page.getByRole('heading', { name: 'Performance & KPIs', level: 1 })).toBeVisible();
  const objectives = page.getByRole('list', { name: 'Objectives' });
  await expect(objectives).toContainText('A checkout that never loses an order');
  // Personal goals are not for administrators.
  await expect(page.getByText('Learn to run a release on my own')).toHaveCount(0);

  await page.getByRole('button', { name: 'Set objective' }).click();
  await dialog.getByLabel('For', { exact: true }).selectOption({ label: 'SpotEat' });
  await dialog.getByLabel('Who is accountable?').selectOption({ label: 'Tunde Bakare' });
  await dialog.getByLabel('What do you want to reach?').fill('Deliver lunch in half an hour');
  await dialog.getByLabel('What changes?').fill('Lunches within 30 minutes');
  await dialog.getByLabel('To', { exact: true }).fill('80');
  await dialog.getByLabel('Unit').fill('%');
  await expectAccessible(page, 'ad-objective-new');
  await dialog.getByRole('button', { name: 'Create goal' }).click();
  await expect(page.getByRole('heading', { name: 'Deliver lunch in half an hour', level: 1 })).toBeVisible();
  await expect(page.getByText('Tunde Bakare')).toBeVisible();
  await expectAccessible(page, 'ad-objective');

  await page.getByRole('link', { name: 'Performance & KPIs' }).last().click();
  const card = objectives.getByRole('listitem').filter({ has: page.getByRole('link', { name: 'Deliver lunch in half an hour' }) });
  await page.getByRole('button', { name: 'Update objective: Deliver lunch in half an hour' }).click();
  await dialog.getByLabel('Now, in %').fill('40');
  await dialog.getByRole('button', { name: 'Save update' }).click();
  await expect(card).toContainText('40% of 80%');
  await expect(page.getByRole('progressbar', { name: 'Progress of Deliver lunch in half an hour' })).toHaveAttribute('aria-valuenow', '50');
  await expect(page.getByRole('list', { name: 'KPIs' })).toContainText('Work finished on time');
  await expectAccessible(page, 'ad-performance');

  // Only what belongs to the department is left.
  const department = page.getByLabel('Department');
  const checkout = await department.getByRole('option').filter({ hasText: 'Engineering' }).first().getAttribute('value');
  await department.selectOption(checkout);
  await expect(objectives).toContainText('A checkout that never loses an order');
  await expect(card).toHaveCount(0);
  await department.selectOption('');

  await card.getByRole('link', { name: 'Deliver lunch in half an hour' }).click();
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await dialog.getByRole('button', { name: 'Close goal' }).click();
  await expect(page.getByText('Partly reached').first()).toBeVisible();
  await go();
  await page.getByLabel('Objectives', { exact: true }).and(page.getByRole('combobox')).selectOption({ label: 'Closed' });
  await expect(card).toContainText('Partly reached');
  await expect(card.getByRole('button')).toHaveCount(0);
  noErrors();
});

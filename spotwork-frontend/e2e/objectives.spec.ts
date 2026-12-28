import { expect, type Page, test } from '@playwright/test';
import { expectAccessible, signIn, watchForErrors } from '../src/shared/testing/e2e';

const go = (page: Page) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Goals & KPIs' }).click();
const view = (page: Page, name: string) => page.getByRole('navigation', { name: 'View' }).getByRole('link', { name, exact: true }).click();

test('a goal is set, updated and closed, and a KPI is kept', async ({ page }) => {
  test.setTimeout(150_000);
  const noErrors = watchForErrors(page);
  const dialog = page.getByRole('dialog');
  await signIn(page, 'zainab');
  await go(page);
  await page.getByRole('button', { name: 'New goal' }).click();
  await dialog.getByLabel('What do you want to reach?').fill('Answer every design review');
  await dialog.getByLabel('What changes?').fill('Reviews answered');
  await dialog.getByLabel('To', { exact: true }).fill('20');
  await dialog.getByLabel('Unit').fill('reviews');
  await expectAccessible(page, 'ws-goal-new');
  await dialog.getByRole('button', { name: 'Create goal' }).click();
  await expect(page.getByRole('heading', { name: 'Answer every design review', level: 1 })).toBeVisible();
  await page.getByRole('button', { name: 'Update progress' }).click();
  await dialog.getByLabel('Now, in reviews').fill('5');
  await dialog.getByLabel('What happened?').fill('A quiet month');
  await dialog.getByRole('button', { name: 'Save update' }).click();
  await expect(page.getByRole('list', { name: 'Updates' })).toContainText('A quiet month');
  await expect(page.getByRole('progressbar', { name: 'Progress of Reviews answered' })).toHaveAttribute('aria-valuenow', '25');
  await expectAccessible(page, 'ws-goal');
  // What was reached stays when the words change.
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await dialog.getByLabel('What changes?').fill('Design reviews answered');
  await dialog.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('progressbar', { name: 'Progress of Design reviews answered' })).toHaveAttribute('aria-valuenow', '25');
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await dialog.getByLabel('How did it end?').selectOption({ label: 'Partly reached' });
  await dialog.getByRole('button', { name: 'Close goal' }).click();
  await expect(page.getByText('Partly reached').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Update progress' })).toHaveCount(0);

  await go(page);
  await page.getByRole('button', { name: 'New KPI' }).click();
  await dialog.getByLabel('Name').fill('Screens drawn');
  await dialog.getByLabel('Target').fill('4');
  await dialog.getByLabel('Unit').fill('screens');
  await dialog.getByRole('button', { name: 'Create KPI' }).click();
  const kpi = page.getByRole('list', { name: 'KPIs' }).getByRole('listitem').filter({ hasText: 'Screens drawn' }).first();
  await page.getByRole('button', { name: 'Enter a figure for Screens drawn' }).click();
  await dialog.getByLabel('Figure, in screens').fill('6');
  await dialog.getByRole('button', { name: 'Save figure' }).click();
  await expect(kpi).toContainText('Target met last week');
  await expectAccessible(page, 'ws-goals');
  await view(page, 'Company');
  await expect(page.getByRole('list', { name: 'Goals' })).toContainText('A checkout that never loses an order');
  await expect(page.getByRole('button', { name: 'New goal' })).toHaveCount(0);
  await expectAccessible(page, 'ws-goals-company');
  noErrors();
});

test('a manager and a person write a review, each in their own words', async ({ browser }) => {
  test.setTimeout(180_000);
  const manager = await (await browser.newContext()).newPage();
  const noErrors = watchForErrors(manager);
  await signIn(manager, 'amara');
  await go(manager);
  await view(manager, 'My people');
  await manager.getByRole('table', { name: 'People' }).getByRole('link', { name: 'Seun Alabi' }).click();
  await expect(manager.getByRole('list', { name: 'Goals' })).toContainText('Learn to run a release on my own');
  await manager.getByRole('button', { name: 'Add to the plan' }).click();
  const dialog = manager.getByRole('dialog');
  await dialog.getByLabel('What?').fill('Lead a release');
  await dialog.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(manager.getByRole('list', { name: 'Development plan' })).toContainText('Lead a release');
  await expectAccessible(manager, 'ws-person-goals');
  await manager.getByRole('button', { name: 'Start a review' }).click();
  await dialog.getByRole('button', { name: 'Start review' }).click();
  await expect(manager.getByRole('heading', { name: 'Review of Seun Alabi', level: 1 })).toBeVisible();
  await manager.getByLabel('Quality of the work').fill('Careful, with tests for every change.');
  await manager.getByLabel('Difficulty, workload').fill('The payment change was hard, and waited two weeks for a bank.');
  await manager.getByRole('button', { name: 'Save draft' }).click();
  await expect(manager.getByText('Draft saved')).toBeVisible();

  const person = await (await browser.newContext()).newPage();
  await signIn(person, 'seun');
  await go(person);
  await view(person, 'Reviews');
  await person.getByRole('link', { name: 'Review of Seun Alabi' }).click();
  await expect(person.getByText('This shows once it is shared.')).toBeVisible();
  await expect(person.getByText('Careful, with tests')).toHaveCount(0);
  await person.getByLabel('How do you see this period?').fill('I waited a long time for the bank.');
  await person.getByRole('button', { name: 'Send', exact: true }).click();
  await person.getByRole('dialog').getByRole('button', { name: 'Send', exact: true }).click();
  await expect(person.getByLabel('How do you see this period?')).toHaveCount(0);

  await manager.reload();
  await expect(manager.getByText('I waited a long time for the bank.')).toBeVisible();
  await expect(manager.getByLabel('Quality of the work')).toHaveValue('Careful, with tests for every change.');
  await expectAccessible(manager, 'ws-review-write');
  await manager.getByRole('button', { name: 'Share with Seun' }).click();
  await dialog.getByRole('button', { name: 'Share review' }).click();
  await expect(manager.getByLabel('Quality of the work')).toHaveCount(0);

  await person.reload();
  await expect(person.getByText('Careful, with tests for every change.')).toBeVisible();
  await person.getByRole('button', { name: 'I have read this' }).click();
  await person.getByRole('dialog').getByLabel('Your answer').fill('Thank you.');
  await person.getByRole('dialog').getByRole('button', { name: 'Confirm' }).click();
  await expect(person.getByText('Thank you.')).toBeVisible();
  await expectAccessible(person, 'ws-review');
  noErrors();
});

test('thanks are read by colleagues, a private word only by two', async ({ browser }) => {
  test.setTimeout(120_000);
  const zainab = await (await browser.newContext()).newPage();
  await signIn(zainab, 'zainab');
  await go(zainab);
  await view(zainab, 'Feedback');
  const dialog = zainab.getByRole('dialog');
  for (const [text, who] of [['Thank you for the late evening', 'Their colleagues too'], ['Please tell me sooner next time', 'Only the two of you']] as const) {
    await zainab.getByRole('button', { name: 'Give feedback' }).click();
    await dialog.getByLabel('To', { exact: true }).selectOption({ label: 'Seun Alabi' });
    await dialog.getByRole('radio', { name: who }).check();
    await dialog.getByLabel('What do you want to say?').fill(text);
    await dialog.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(dialog).toHaveCount(0);
  }
  await expect(zainab.getByRole('list', { name: 'Thanks' })).toContainText('late evening');
  await expectAccessible(zainab, 'ws-feedback');
  const amara = await (await browser.newContext()).newPage();
  await signIn(amara, 'amara');
  await go(amara);
  await view(amara, 'Feedback');
  await expect(amara.getByRole('list', { name: 'Thanks' })).toContainText('late evening');
  await expect(amara.getByText('sooner next time')).toHaveCount(0);
});

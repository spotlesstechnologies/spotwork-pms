import { expect, test } from '@playwright/test';
import { expectAccessible, signIn, watchForErrors } from '../src/shared/testing/e2e';

test('a comment reaches the person it mentions, and a checklist is worked through', async ({ page, browser }) => {
  test.setTimeout(120_000);
  const noErrors = watchForErrors(page);
  await signIn(page, 'folake');
  await page.getByRole('link', { name: 'Projects', exact: true }).click();
  await page.getByRole('link', { name: 'One Spotless campaign' }).click();
  await page.getByRole('button', { name: 'New task' }).click();
  await page.getByRole('dialog').getByLabel('Title').fill('Welcome the new partners');
  await page.getByRole('dialog').getByRole('button', { name: 'Create task' }).click();
  await page.getByRole('link', { name: 'Welcome the new partners' }).click();

  const list = page.getByRole('list', { name: 'Checklist' });
  for (const text of ['Print the handbook', 'Book the room']) {
    await page.getByLabel('New item').fill(text);
    await page.getByLabel('New item').press('Enter');
    await expect(list.getByRole('checkbox', { name: text })).toBeVisible();
  }
  await list.getByRole('checkbox', { name: 'Print the handbook' }).check();
  await expect(page.getByRole('heading', { name: 'Checklist, 1 of 2 done' })).toBeVisible();
  await expect(list.getByRole('checkbox', { name: 'Print the handbook' })).toBeChecked();
  await page.getByRole('button', { name: 'Change Book the room' }).click();
  await page.getByRole('dialog').getByLabel('Item').fill('Book the large room');
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await page.getByRole('button', { name: 'Remove Print the handbook' }).click();
  await expect(page.getByRole('heading', { name: 'Checklist, 0 of 1 done' })).toBeVisible();
  await expect(page.getByText('ticked off “Print the handbook”')).toBeVisible();

  // With the keyboard alone.
  const box = page.getByLabel('Add a comment');
  await box.pressSequentially('Thanks @ib');
  await expect(page.getByRole('option', { name: /Ibrahim Musa/ })).toHaveAttribute('aria-selected', 'true');
  await expectAccessible(page, 'ws-mention');
  await box.press('Escape');
  await expect(page.getByRole('listbox', { name: 'People to mention' })).toHaveCount(0);
  await expect(box).toBeFocused();
  await box.press('Backspace');
  await box.press('Backspace');
  await box.press('Backspace');
  await box.pressSequentially('@i');
  await box.press('Enter');
  await expect(box).toHaveValue('Thanks @Ibrahim Musa ');
  await box.pressSequentially('for the photos.');
  await page.getByRole('button', { name: 'Comment', exact: true }).click();
  await expect(page.getByRole('strong').filter({ hasText: '@Ibrahim Musa' })).toBeVisible();
  await expectAccessible(page, 'ws-task-details');

  const colleague = await (await browser.newContext()).newPage();
  await signIn(colleague, 'ibrahim');
  await expect(colleague.getByRole('heading', { name: 'Mentions, 1 new' })).toBeVisible();
  await expectAccessible(colleague, 'ws-home');
  await colleague.getByRole('link', { name: 'Welcome the new partners' }).click();
  // Home quotes the comment too, so wait for the task itself.
  await expect(colleague.getByRole('heading', { name: 'Welcome the new partners', level: 1 })).toBeVisible();
  await expect(colleague.getByText('Thanks @Ibrahim Musa for the photos.')).toBeVisible();
  await colleague.getByRole('link', { name: 'Dashboard', exact: true }).click();
  await expect(colleague.getByRole('heading', { name: 'Mentions', exact: true })).toBeVisible();
  noErrors();
});

test('risks are shared, but only managers see the budget', async ({ page, browser }) => {
  test.setTimeout(120_000);
  const noErrors = watchForErrors(page);
  await signIn(page, 'folake');
  await page.getByRole('link', { name: 'Projects', exact: true }).click();
  await page.getByRole('link', { name: 'One Spotless campaign' }).click();
  const views = page.getByRole('navigation', { name: 'Project views' });
  const dialog = page.getByRole('dialog');

  await views.getByRole('link', { name: 'Risks' }).click();
  await expect(page.getByText('No open risks.')).toBeVisible();
  await page.getByRole('button', { name: 'Add risk' }).click();
  await dialog.getByLabel('What might happen?').fill('The photographer cancels');
  await dialog.getByLabel('What are we doing about it?').fill('A second photographer is on call.');
  await dialog.getByLabel('Impact').selectOption({ label: 'High' });
  await dialog.getByLabel('Watched by').selectOption({ label: 'Ibrahim Musa' });
  await expectAccessible(page, 'ws-new-risk');
  await dialog.getByRole('button', { name: 'Add risk' }).click();
  const risk = page.getByRole('listitem').filter({ hasText: 'The photographer cancels' });
  await expect(risk).toContainText('High risk');
  await expect(risk).toContainText('Watched by Ibrahim Musa');
  await expectAccessible(page, 'ws-risks');

  await views.getByRole('link', { name: 'Budget' }).click();
  await expect(page.getByText('₦4,615,000')).toBeVisible();
  await page.getByRole('button', { name: 'Add cost' }).click();
  await dialog.getByLabel('What was it for?').fill('Billboards');
  await dialog.getByLabel('Amount').fill('5000000.50');
  await dialog.getByLabel('Kind').selectOption({ label: 'Marketing' });
  await expectAccessible(page, 'ws-new-cost');
  await dialog.getByRole('button', { name: 'Add cost' }).click();
  await expect(page.getByText('Over budget by')).toBeVisible();
  await expect(page.getByText('₦385,000.50')).toBeVisible();
  await expect(page.getByText('107% of the budget is spent.')).toBeVisible();
  await expectAccessible(page, 'ws-budget');
  await page.getByRole('button', { name: 'Change budget' }).click();
  await dialog.getByLabel('Amount').fill('12000000');
  await dialog.getByRole('button', { name: 'Save budget' }).click();
  await expect(page.getByText('₦5,614,999.50')).toBeVisible();

  const member = await (await browser.newContext()).newPage();
  await signIn(member, 'ibrahim');
  await member.getByRole('link', { name: 'Projects', exact: true }).click();
  await member.getByRole('link', { name: 'One Spotless campaign' }).click();
  await expect(member.getByRole('link', { name: 'Budget' })).toHaveCount(0);
  await member.getByRole('link', { name: 'Risks' }).click();
  await member.getByRole('button', { name: 'Edit The photographer cancels' }).click();
  await member.getByLabel('Where it stands').selectOption('CLOSED');
  await member.getByRole('dialog').getByRole('button', { name: 'Save changes' }).click();
  await expect(member.getByText('No open risks.')).toBeVisible();
  await member.getByLabel('Show', { exact: true }).selectOption({ label: 'Closed' });
  await expect(member.getByRole('heading', { name: 'The photographer cancels' })).toBeVisible();
  await expect(member.getByRole('button', { name: /Delete/ })).toHaveCount(0);
  // Typing the address does not help either.
  await member.goto(member.url().replace(/view=\w+/, 'view=budget'));
  await expect(member.getByRole('region', { name: 'Board' })).toBeVisible();
  noErrors();
});

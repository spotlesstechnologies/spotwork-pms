import { expect, type Page, test } from '@playwright/test';
import { expectAccessible, signIn, watchForErrors } from '../src/shared/testing/e2e';

const go = (page: Page) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: /^Forms & Surveys/ }).click();

test('HR writes a form with a question that depends on another, and reads what staff answer', async ({ browser }) => {
  test.setTimeout(180_000);
  const page = await (await browser.newContext()).newPage();
  const noErrors = watchForErrors(page);
  await signIn(page, 'halima');
  await go(page);
  await page.getByRole('button', { name: 'New form' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Title').fill('Company lunch');
  await dialog.getByLabel('Kind').selectOption({ label: 'Survey' });
  await expectAccessible(page, 'ws-form-new');
  await dialog.getByRole('button', { name: 'Create' }).click();
  await expect(page.getByRole('heading', { name: 'Company lunch', level: 1 })).toBeVisible();

  const questions = page.getByRole('list', { name: 'Questions' });
  const at = (n: number) => questions.getByRole('listitem').filter({ has: page.getByRole('heading', { name: `Question ${n}`, exact: true }) });
  await page.getByRole('button', { name: 'Add a question' }).click();
  await at(1).getByLabel('Question', { exact: true }).fill('Will you come?');
  await at(1).getByLabel('Answered with').selectOption({ label: 'Yes or no' });
  await page.getByRole('button', { name: 'Add a question' }).click();
  await at(2).getByLabel('Question', { exact: true }).fill('What would you like to eat?');
  await at(2).getByLabel('Answered with').selectOption({ label: 'Several answers' });
  await at(2).getByLabel('Answers to choose from').fill('Jollof rice\nPounded yam\nSalad');
  await at(2).getByLabel('Ask it').selectOption({ label: 'Depending on “Will you come?”' });
  await expect(at(2).getByRole('checkbox', { name: 'Yes' })).toBeChecked();
  await page.getByRole('button', { name: 'Add a question' }).click();
  await at(3).getByLabel('Question', { exact: true }).fill('Which day suits you?');
  await at(3).getByLabel('Answered with').selectOption({ label: 'One of several answers' });
  await at(3).getByLabel('Answers to choose from').fill('Thursday\nFriday');
  // With the keyboard, then with the mouse.
  await page.getByRole('button', { name: 'Move question 3 up' }).press('Enter');
  await expect(at(2).getByLabel('Question', { exact: true })).toHaveValue('Which day suits you?');
  // Tall enough for both, or the page is scrolled between pressing the button and moving the mouse.
  const size = page.viewportSize()!;
  await page.setViewportSize({ ...size, height: 2000 });
  await at(3).getByTitle('Drag to another place').dragTo(at(2).getByRole('heading'));
  await expect(at(2).getByLabel('Question', { exact: true })).toHaveValue('What would you like to eat?');
  await page.setViewportSize(size);
  await page.getByRole('button', { name: 'Save questions' }).click();
  await expect(page.getByRole('button', { name: 'Save questions' })).toBeDisabled();
  await page.getByLabel('Show the results to those who answered').check();
  await page.getByRole('button', { name: 'Save settings' }).click();
  await expect(page.getByText('Settings saved')).toBeVisible();
  await expect(page.getByText('Settings saved')).toBeHidden({ timeout: 15_000 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await expectAccessible(page, 'ws-form-edit');
  await page.getByRole('button', { name: 'Open', exact: true }).click();
  await dialog.getByRole('button', { name: 'Open form' }).click();
  await expect(page.getByText('Open', { exact: true })).toBeVisible();

  const staff = await (await browser.newContext()).newPage();
  await signIn(staff, 'seun');
  await go(staff);
  await staff.getByRole('main').getByRole('link', { name: 'Company lunch' }).click();
  await expect(staff.getByText('What would you like to eat?')).toHaveCount(0);
  await staff.getByRole('radio', { name: 'Yes' }).check();
  await staff.getByRole('checkbox', { name: 'Jollof rice' }).check();
  await staff.getByRole('checkbox', { name: 'Salad' }).check();
  await staff.getByRole('radio', { name: 'Friday' }).check();
  await expectAccessible(staff, 'ws-form-answer');
  await staff.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(staff.getByText('Thank you. Your answer has been sent.')).toBeVisible();
  await staff.getByRole('link', { name: 'See what others said' }).click();
  await expect(staff.getByRole('list', { name: 'Answers to What would you like to eat?' })).toContainText('Jollof rice1 (100%)');
  await expect(staff.getByRole('link', { name: 'Each answer' })).toHaveCount(0);

  await page.reload();
  await page.getByRole('link', { name: 'Results' }).click();
  await expect(page.getByRole('list', { name: 'Answers to Which day suits you?' })).toContainText('Friday1 (100%)');
  await expectAccessible(page, 'ws-form-results');
  await page.getByRole('link', { name: 'Each answer' }).click();
  await expect(page.getByRole('list', { name: 'Answers', exact: true })).toContainText('Seun Alabi');
  await expectAccessible(page, 'ws-form-answers');
  await page.getByRole('button', { name: 'Download' }).click();
  const [file] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: 'Download' }).click()]);
  expect(file.suggestedFilename()).toBe('Company lunch.csv');
  await go(page);
  await page.getByRole('navigation', { name: 'View' }).getByRole('link', { name: 'Made here' }).click();
  await expect(page.getByRole('row').filter({ hasText: 'Company lunch' })).toContainText('Survey');
  await expectAccessible(page, 'ws-forms');
  noErrors();
});

import { expect, type Page, test } from '@playwright/test';
import { expectAccessible, signIn, watchForErrors } from '../src/shared/testing/e2e';

const go = (page: Page) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: /^Approvals/ }).click();
const title = (page: Page, name: string) => page.getByRole('heading', { name, level: 1 });

test('a request is sent, sent back, changed and approved by each in turn', async ({ browser }) => {
  test.setTimeout(150_000);
  const asker = await (await browser.newContext()).newPage();
  const noErrors = watchForErrors(asker);
  await signIn(asker, 'seun');
  await go(asker);
  await expect(title(asker, 'Requests and approvals')).toBeVisible();
  await asker.getByRole('button', { name: 'New request' }).click();
  const form = asker.getByRole('dialog', { name: 'New request' });
  await form.getByLabel('What do you need?').selectOption({ label: 'Expense' });
  await expect(form).toContainText('Decided by your line manager, then Ngozi Eze.');
  await form.getByLabel('In a few words').fill('Taxi to the restaurant');
  await form.getByLabel('Amount').fill('8500.50');
  const [chooser] = await Promise.all([asker.waitForEvent('filechooser'), form.getByRole('button', { name: 'Add files' }).click()]);
  await chooser.setFiles({ name: 'taxi.txt', mimeType: 'text/plain', buffer: Buffer.from('paid in cash') });
  await expect(form.getByRole('button', { name: 'Leave out taxi.txt' })).toBeVisible();
  await expect(form.getByRole('status')).toContainText('1 file ready');
  await expectAccessible(asker, 'ws-request-new');
  await form.getByRole('button', { name: 'Send request' }).click();
  await expect(title(asker, 'Taxi to the restaurant')).toBeVisible();
  await expect(asker.getByRole('list', { name: 'Stages' })).toContainText('Amara Nwosu. Not decided yet');
  await expect(asker.getByText('₦8,500.50')).toBeVisible();

  const approver = await (await browser.newContext()).newPage();
  await signIn(approver, 'amara');
  await go(approver);
  await approver.getByRole('link', { name: 'Taxi to the restaurant' }).click();
  await expect(title(approver, 'Taxi to the restaurant')).toBeVisible();
  await expect(approver.getByRole('button', { name: 'Download taxi.txt' })).toBeVisible();
  await expectAccessible(approver, 'ws-request');
  await approver.getByRole('button', { name: 'Ask for changes' }).click();
  await approver.getByLabel('What should change?').fill('Say which restaurant');
  await approver.getByRole('button', { name: 'Send back' }).click();
  await expect(approver.getByText('Changes asked for').first()).toBeVisible();

  // Whoever asked sees it without reloading.
  await expect(asker.getByRole('list', { name: 'History' })).toContainText('Say which restaurant', { timeout: 15_000 });
  await asker.getByRole('button', { name: 'Change and send again' }).click();
  await asker.getByLabel('Details').fill('Mama Cass, Yaba');
  await asker.getByRole('button', { name: 'Send again', exact: true }).click();
  await expect(asker.getByText('Mama Cass, Yaba')).toBeVisible();

  await approver.reload();
  await approver.getByRole('button', { name: 'Approve', exact: true }).click();
  await approver.getByRole('dialog').getByRole('button', { name: 'Approve', exact: true }).click();
  await expect(approver.getByRole('list', { name: 'Stages' })).toContainText('Ngozi Eze. Not decided yet');
  await expect(approver.getByRole('button', { name: 'Approve', exact: true })).toHaveCount(0);
  noErrors();
});

test('someone asks for approval of a task, and arranges a stand-in', async ({ page }) => {
  test.setTimeout(90_000);
  await signIn(page, 'seun');
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
  await page.goto('/tasks/EAT-1');
  await page.getByRole('button', { name: 'Ask for approval' }).click();
  const form = page.getByRole('dialog', { name: 'Ask for approval of EAT-1' });
  await expect(form.getByLabel('What do you need?')).toContainText('Work approval');
  await form.getByRole('button', { name: 'Send request' }).click();
  await expect(title(page, 'Approve EAT-1')).toBeVisible();
  await expect(page.getByRole('link', { name: /^EAT-1, / })).toBeVisible();
  await go(page);
  await page.getByRole('button', { name: 'Choose a stand-in' }).click();
  await page.getByLabel('Who decides for you?').selectOption({ label: 'Zainab Yusuf' });
  await page.getByLabel('Last day').fill(await page.getByLabel('First day').inputValue());
  await page.getByRole('button', { name: 'Arrange', exact: true }).click();
  await expect(page.getByText(/^Zainab Yusuf, /)).toBeVisible();
  await expectAccessible(page, 'ws-requests');
  await page.getByRole('button', { name: 'End the arrangement with Zainab Yusuf' }).click();
  await expect(page.getByText('Nobody stands in for you.')).toBeVisible();
});

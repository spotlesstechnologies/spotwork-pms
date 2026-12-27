import { expect, type Page, test } from '@playwright/test';
import { expectAccessible, signIn, watchForErrors } from '../src/shared/testing/e2e';

const bell = (page: Page) => page.getByRole('banner').getByRole('button', { name: /^Notifications/ });
/** The bell changes its name while reminders for the sample data arrive, so what matters is what it lists. */
const open = async (page: Page) => {
  await bell(page).click();
  return page.getByRole('menu', { name: 'Notifications' });
};

test('someone is told at once what happened to their work', async ({ page, browser }) => {
  test.setTimeout(90_000);
  const noErrors = watchForErrors(page);
  await signIn(page, 'kelechi');
  await expect(bell(page)).toBeVisible();

  const chidi = await (await browser.newContext()).newPage();
  await signIn(chidi, 'chidi');
  await expect(chidi.getByRole('navigation', { name: 'Main' })).toBeVisible();
  await chidi.goto('/tasks/EAT-7');
  const comment = async (text: string) => {
    await chidi.getByRole('textbox', { name: /comment/i }).fill(text);
    await chidi.getByRole('button', { name: 'Comment', exact: true }).click();
    await expect(chidi.getByText(text)).toBeVisible();
  };
  await comment('The photographs are ready');

  // Without reloading.
  await expect(bell(page)).toHaveAccessibleName(/unread/);
  let list = await open(page);
  const entry = () => list.getByRole('menuitem', { name: /Chidi Okafor commented on EAT-7/ });
  await expect(entry()).toContainText('Unread');
  await expect(entry()).toContainText('Update the restaurant onboarding guide');
  // Said outside the task, but not what was written in it.
  await expect(list).not.toContainText('The photographs are ready');
  await expectAccessible(page, 'ws-bell');
  await entry().click();
  await expect(page).toHaveURL(/\/tasks\/EAT-7$/);
  await expect(page.getByText('The photographs are ready')).toBeVisible();
  list = await open(page);
  await expect(entry()).not.toContainText('Unread');
  await page.keyboard.press('Escape');

  // Someone already looking at the task has seen it.
  await comment('And the captions');
  list = await open(page);
  await expect(entry()).toHaveCount(2);
  await expect(entry().filter({ hasText: 'Unread' })).toHaveCount(0);
  await list.getByRole('menuitem', { name: 'All notifications' }).click();
  await expect(page.getByRole('heading', { name: 'Notifications', level: 1 })).toBeVisible();
  await expect(page.getByRole('link', { name: /commented on EAT-7/ })).toHaveCount(2);
  await expectAccessible(page, 'ws-notifications');
  await comment('One more thing');
  await expect(page.getByRole('link', { name: /Unread: Chidi Okafor commented on EAT-7/ })).toHaveCount(1);
  await page.getByRole('button', { name: 'Mark all as read' }).click();
  await page.getByRole('button', { name: 'Unread only' }).click();
  await expect(page.getByText('You have read everything.')).toBeVisible();
  await expect(bell(page)).toHaveAccessibleName('Notifications');

  // A topic turned off is quiet from then on, and the choice is remembered.
  await page.getByRole('link', { name: 'Settings', exact: true }).last().click();
  const box = page.getByRole('checkbox', { name: 'Tasks and projects: In SpotWork' });
  await expect(box).toBeChecked();
  await expect(page.getByRole('checkbox', { name: 'Your account: Email' })).toBeDisabled();
  await expectAccessible(page, 'ws-notification-settings');
  const saved = page.waitForResponse((r) => r.url().endsWith('/notifications/choices') && r.request().method() === 'PATCH');
  await box.click();
  await expect(box).not.toBeChecked();
  await saved;
  await comment('Never mind');
  await page.reload();
  await expect(box).not.toBeChecked();
  await expect(bell(page)).toHaveAccessibleName('Notifications');
  await box.click();
  await expect(box).toBeChecked();
  noErrors();
  await chidi.context().close();
});

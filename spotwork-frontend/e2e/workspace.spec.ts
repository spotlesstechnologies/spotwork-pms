import { expect, test } from '@playwright/test';
import { expectAccessible, PASSWORD, signIn, watchForErrors } from '../src/shared/testing/e2e';

test('a signed-out visitor is sent to sign in, then back to where they were going', async ({ page }) => {
  await page.goto('/people');
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fpeople$/);
  await expectAccessible(page, 'ws-sign-in');
  await page.getByLabel('Work email').fill('kelechi@spotwork.example');
  await page.getByLabel('Password').fill('not the password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'incorrect' })).toBeVisible();
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/people$/);
});

test('an employee sees their own organisation only', async ({ page }) => {
  // Four pages, each checked in both themes.
  test.setTimeout(60_000);
  const noErrors = watchForErrors(page);
  await signIn(page, 'kelechi');
  await expect(page.getByRole('heading', { name: 'Welcome, Kelechi!' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Reporting line' })).toBeVisible();
  await expectAccessible(page, 'ws-home');

  await page.getByRole('link', { name: 'Employees', exact: true }).click();
  await expect(page.getByText('6 people')).toBeVisible();
  await expect(page.getByRole('link', { name: /Chidi Okafor/ })).toBeVisible();
  await expect(page.getByText('SpotRide')).toHaveCount(0);
  await expectAccessible(page, 'ws-people');

  await page.getByLabel('Find someone').fill('seun');
  await expect(page.getByText('1 person')).toBeVisible();
  await page.getByRole('link', { name: /Seun Alabi/ }).click();
  await expect(page.getByRole('heading', { name: 'Seun Alabi' })).toBeVisible();
  await expect(page.getByText('SpotCloud')).toHaveCount(0);
  await expect(page.getByText('Employment', { exact: true })).toHaveCount(0);
  await expectAccessible(page, 'ws-profile');

  await page.getByRole('link', { name: 'Teams' }).click();
  await expect(page.getByRole('heading', { name: 'Platform' })).toBeVisible();
  await expectAccessible(page, 'ws-teams');
  noErrors();
});

test('someone can update their profile, and the session survives a reload', async ({ page }) => {
  await signIn(page, 'yetunde');
  await page.getByRole('link', { name: 'Add a phone number' }).click();
  await page.getByLabel('Phone').fill('0801');
  await page.getByRole('button', { name: 'Save profile' }).click();
  await expect(page.getByText('Start with + and the country code')).toBeVisible();
  await page.getByLabel('Phone').fill('+234 801 234 5678');
  await page.getByRole('button', { name: 'Save profile' }).click();
  await expect(page.getByText('Profile saved')).toBeVisible();
  await expectAccessible(page, 'ws-settings');
  await page.reload();
  await expect(page.getByLabel('Phone')).toHaveValue('+2348012345678');
  await expect(page.getByText('This device')).toBeVisible();
});

test('the theme and navigation work from the keyboard and are remembered', async ({ page }) => {
  await signIn(page, 'musa');
  await expect(page.getByRole('heading', { name: 'Welcome, Musa!' })).toBeVisible();
  await page.getByRole('button', { name: /account menu/ }).focus();
  await page.keyboard.press('Enter');
  await page.getByRole('menuitemradio', { name: 'Dark' }).press('Enter');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByRole('button', { name: 'Collapse' }).click();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.getByRole('button', { name: 'Expand navigation' })).toBeVisible();

  await page.setViewportSize({ width: 390, height: 800 });
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await page.getByRole('link', { name: 'Teams' }).click();
  await expect(page.getByRole('heading', { name: 'Teams', level: 1 })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeHidden();
});

test('signing out ends the session', async ({ page }) => {
  await signIn(page, 'bola');
  await page.getByRole('button', { name: /account menu/ }).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
  await page.goto('/people');
  await expect(page).toHaveURL(/\/sign-in/);
});

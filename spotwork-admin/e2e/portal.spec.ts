import { expect, type Page, test } from '@playwright/test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { companyToday, latestWorkingDay, shiftDay } from '../src/shared/lib/format';
import { expectAccessible, signIn, watchForErrors } from '../src/shared/testing/e2e';

const WORKSPACE = process.env.WORKSPACE_URL ?? 'http://localhost:3100';
const MAIL = process.env.MAIL_DIR ?? '../spotwork-backend/.local/mail';

async function open(page: Page, link: string, heading: string) {
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: link }).click();
  await expect(page.getByRole('heading', { name: heading, level: 1 })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'Loading' })).toHaveCount(0);
}

test('every administration screen is accessible', async ({ page }) => {
  test.setTimeout(120_000);
  const noErrors = watchForErrors(page);
  await signIn(page, 'tunde');
  for (const [link, heading] of [
    ['Projects & Portfolio', 'Projects & Portfolio'],
    ['Operations Command', 'Operations Command'],
    ['All Tasks', 'All Tasks'],
    ['Risk Register', 'Risk Register'],
    ['Workflow Boards', 'Boards'],
    ['Meetings', 'Meetings'],
    ['Calendar', 'Calendar'],
    ['Approvals & Requests', 'Requests and approvals'],
    ['Organisations & Brands', 'Organisations & Brands'],
    ['Departments & Teams', 'Departments & Teams'],
    ['Teams & Employees', 'Teams & Employees'],
    ['Approval Workflows', 'Approval Workflows'],
    ['Roles & Permissions', 'Roles & Permissions'],
    ['Integrations', 'Integrations'],
    ['Security', 'Security'],
    ['Audit Log', 'Audit log'],
    ['System Health', 'System health'],
    ['SpotWork AI', 'SpotWork AI'],
    ['Settings', 'Settings'],
  ] as const) {
    await open(page, link, heading);
    await expectAccessible(page, `ad-${link.toLowerCase().replace(/[^a-z]+/g, '-')}`);
  }
  noErrors();
});

test('ordinary staff cannot sign in here', async ({ page }) => {
  await signIn(page, 'emeka');
  await expect(page.getByText('does not have access to the administration portal')).toBeVisible();
});

test('the CEO signs in, reviews the company and brings in a new employee', async ({ page, browser }) => {
  test.setTimeout(120_000);
  const noErrors = watchForErrors(page);
  await signIn(page, 'adaeze');

  await expect(page.getByRole('heading', { name: 'Welcome, Adaeze' })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Business units' })).toContainText('SpotEat');
  await expect(page.getByRole('list', { name: 'Business units' })).toContainText('%');
  await expectAccessible(page, 'ad-overview');
  await open(page, 'Finance & Revenue', 'Finance & Revenue');
  await expectAccessible(page, 'ad-finance');
  await open(page, 'Operations Command', 'Operations Command');
  await expect(page.getByRole('img', { name: /Tasks open at the end of each week/ })).toBeVisible();
  // The last point of the trend is the figure above it.
  await page.getByText('Show as a table').click();
  const figure = (name: string) => page.getByRole('region', { name: 'Figures' }).getByRole('link', { name: new RegExp(`^${name}`) });
  const shown = async (name: string) => parseInt((await figure(name).innerText()).match(/\d+/)![0]);
  await expect(figure('Open tasks')).toContainText(/\d/);
  const openNow = await shown('Open tasks');
  await expect(page.getByRole('table', { name: 'Tasks by week' }).getByRole('row').last().getByRole('cell').last()).toHaveText(String(openNow));
  await page.getByRole('img', { name: /Tasks open at the end of each week/ }).scrollIntoViewIfNeeded();
  await expectAccessible(page, 'ad-trends');

  // Each delivery figure opens exactly the records it counts.
  for (const [name, noun] of [['Open projects', 'project'], ['At risk', 'project'], ['Open tasks', 'task'], ['Overdue tasks', 'task'], ['Tasks nobody has', 'task'], ['High risks', 'risk']] as const) {
    await expect(figure(name)).toContainText(/\d/);
    const count = await shown(name);
    expect(count, name).toBeGreaterThan(0);
    await figure(name).click();
    await expect(page.getByRole('status').filter({ hasText: new RegExp(`^${count} ${noun}s?$`) }), name).toBeVisible();
    await open(page, 'Operations Command', 'Operations Command');
  }
  await page.getByRole('link', { name: /overdue tasks in SpotRide/ }).click();
  await expect(page.getByLabel('Organisation', { exact: true })).toHaveValue(/.+/);
  await expect(page.getByRole('cell', { name: /Translate the training videos/ })).toBeVisible();
  await expect(page.getByText('Payment button can be pressed twice')).toHaveCount(0);
  await page.getByLabel('Organisation', { exact: true }).selectOption({ label: 'All organisations' });

  // The daily summary: each figure opens the people it counts, and a blocker leads to its report.
  await open(page, 'Daily Work Reports', 'Daily Work Reports');
  await page.goto(`/reports?date=${latestWorkingDay(shiftDay(companyToday(), -1))}`);
  const figures = page.getByRole('list', { name: 'Show' });
  for (const name of ['Everyone', 'Not sent', 'Waiting for review', 'Changes requested', 'Approved', 'With blockers']) {
    const figure = figures.getByRole('link', { name });
    const count = parseInt((await figure.innerText()).match(/\d+$/)![0]);
    expect(count, name).toBeGreaterThan(0);
    await figure.click();
    await expect(figure).toHaveAttribute('aria-current', 'true');
    await expect(page.getByRole('status').filter({ hasText: count === 1 ? /^1 person$/ : new RegExp(`^${count} people$`) }), name).toBeVisible();
  }
  await expect(page.getByRole('table', { name: 'Daily reports by organisation' })).toContainText('SpotRide');
  await expectAccessible(page, 'ad-daily-reports');
  await page.getByRole('table', { name: 'People and their reports' }).getByRole('link', { name: /Zainab Yusuf/ }).click();
  await expect(page.getByText('The Android 9 test phone will not charge.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Approve' })).toBeVisible();
  await expectAccessible(page, 'ad-daily-report');

  await open(page, 'Organisations & Brands', 'Organisations & Brands');

  await page.getByRole('button', { name: 'Add organisation' }).click();
  await page.getByLabel('Name', { exact: true }).fill('SpotEat Express');
  await page.getByLabel('Short identifier').fill('spoteat');
  await page.getByRole('dialog').getByRole('button', { name: 'Add organisation' }).click();
  await expect(page.getByText('That already exists.')).toBeVisible();
  await page.getByLabel('Short identifier').fill('spoteat-express');
  await page.getByRole('dialog').getByRole('button', { name: 'Add organisation' }).click();
  await expect(page.getByRole('cell', { name: 'SpotEat Express', exact: true })).toBeVisible();

  await open(page, 'Teams & Employees', 'Teams & Employees');

  const email = `efe.${Date.now()}@spotwork.example`;
  await page.getByRole('button', { name: 'Invite employee' }).click();
  await page.getByLabel('First name').fill('Efe');
  await page.getByLabel('Last name').fill('Martins');
  await page.getByLabel('Work email').fill(email);
  await page.getByLabel('Job title').fill('Site Reliability Engineer');
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Organisation', { exact: true }).selectOption({ label: 'SpotCloud' });
  await dialog.getByLabel('Department', { exact: true }).selectOption({ label: 'Infrastructure' });
  await dialog.getByLabel('Role', { exact: true }).selectOption({ label: 'Software Developer' });
  await expectAccessible(page, 'ad-invite');
  await dialog.getByRole('button', { name: 'Send invitation' }).click();
  await expect(page.getByRole('heading', { name: 'Efe Martins' })).toBeVisible();
  await expect(page.getByText('Invited', { exact: true })).toBeVisible();
  await expectAccessible(page, 'ad-employee');

  const file = readdirSync(MAIL).filter((f) => f.endsWith(`-${email}.txt`)).at(-1)!;
  const emailed = readFileSync(join(MAIL, file), 'utf8').match(/http\S+/)![0];
  expect(emailed.startsWith(`${WORKSPACE}/accept-invite#`)).toBe(true);
  // Someone without email is given the link by hand.
  await page.getByRole('button', { name: 'Get invitation link' }).click();
  const given = page.getByRole('dialog', { name: 'Invitation link for Efe Martins' });
  const link = await given.getByLabel('Invitation link', { exact: true }).inputValue();
  expect(link.startsWith(`${WORKSPACE}/accept-invite#`)).toBe(true);
  expect(link).not.toBe(emailed);
  expect(new URL((await given.getByRole('link', { name: 'Send with WhatsApp' }).getAttribute('href'))!).searchParams.get('text')).toContain(link);
  await expectAccessible(page, 'ad-invitation-link');
  await page.keyboard.press('Escape');
  const guest = await (await browser.newContext()).newPage();
  await guest.goto(link);
  await expect(guest.getByRole('heading', { name: 'Welcome, Efe' })).toBeVisible();
  await expectAccessible(guest, 'ws-invite');
  await guest.getByLabel('New password').fill('granite-willow-compass-7');
  await guest.getByLabel('Repeat the password').fill('granite-willow-compass-7');
  await guest.getByRole('button', { name: 'Save password' }).click();
  await guest.getByRole('link', { name: 'Sign in' }).click();
  await guest.getByLabel('Work email').fill(email);
  await guest.getByLabel('Password').fill('granite-willow-compass-7');
  await guest.getByRole('button', { name: 'Sign in' }).click();
  await expect(guest.getByRole('heading', { name: 'Welcome, Efe!' })).toBeVisible();

  // A forgotten password, for someone without email.
  await page.reload();
  await page.getByRole('button', { name: 'Get password reset link' }).click();
  await expectAccessible(page, 'ad-password-link-ask');
  await page.getByRole('dialog').getByRole('button', { name: 'Make the link' }).click();
  const reset = page.getByRole('dialog', { name: 'Password reset link for Efe Martins' });
  const resetLink = await reset.getByLabel('Password reset link', { exact: true }).inputValue();
  expect(resetLink.startsWith(`${WORKSPACE}/reset-password#`)).toBe(true);
  expect(new URL((await reset.getByRole('link', { name: 'Send with WhatsApp' }).getAttribute('href'))!).searchParams.get('text')).toContain(resetLink);
  await expectAccessible(page, 'ad-password-link');
  await page.keyboard.press('Escape');
  await guest.goto(`${WORKSPACE}/notifications`);
  await expect(guest.getByRole('main').getByText('Adaeze Obi made a link to reset your password')).toBeVisible();
  await guest.goto(resetLink);
  await guest.getByLabel('New password').fill('meadow-copper-lighthouse-9');
  await guest.getByLabel('Repeat the password').fill('meadow-copper-lighthouse-9');
  await guest.getByRole('button', { name: 'Save password' }).click();
  await guest.getByRole('link', { name: 'Sign in' }).click();
  await guest.getByLabel('Work email').fill(email);
  await guest.getByLabel('Password').fill('meadow-copper-lighthouse-9');
  await guest.getByRole('button', { name: 'Sign in' }).click();
  await expect(guest.getByRole('heading', { name: 'Welcome, Efe!' })).toBeVisible();

  // Suspending takes effect on the very next request the person makes. The page may make one by itself, so the menu may be gone.
  await expect(guest.getByRole('link', { name: 'Employees', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Suspend' }).click();
  await page.getByLabel('Reason').fill('Security review');
  await page.getByRole('dialog').getByRole('button', { name: 'Suspend' }).click();
  await expect(page.getByText('Suspended', { exact: true })).toBeVisible();
  await guest.goto(`${WORKSPACE}/notifications`);
  await expect(guest).toHaveURL(/\/sign-in/);
  await expect(guest.getByLabel('Work email')).toBeVisible();

  await open(page, 'Audit Log', 'Audit log');
  await expect(page.getByRole('cell', { name: 'Employee status changed' }).first()).toBeVisible();
  noErrors();

  await page.getByRole('button', { name: /account menu/ }).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
  await signIn(page, 'adaeze');
  await expect(page.getByRole('heading', { name: 'Welcome, Adaeze' })).toBeVisible();
});

test('the dashboard narrows to a company, a department and due dates, and its figures open the same lists', async ({ page }) => {
  await signIn(page, 'adaeze');
  const filters = page.getByRole('region', { name: 'Filters' });
  const figure = (name: string) => page.getByRole('region', { name: 'Figures' }).getByRole('link', { name: new RegExp(`^${name}`) });
  const shown = async (name: string) => {
    await expect(figure(name)).toContainText(/\d/);
    return parseInt((await figure(name).innerText()).match(/\d+/)![0]);
  };
  const reset = filters.getByRole('button', { name: 'Reset' });
  await expect(reset).toBeDisabled();
  const everyone = await shown('Employees');

  await filters.getByLabel('Company').selectOption({ label: 'SpotEat' });
  await filters.getByLabel('Department').selectOption({ label: 'Engineering' });
  await expect.poll(() => shown('Employees')).toBeLessThan(everyone);
  await expectAccessible(page, 'ad-overview-filtered');
  for (const [name, noun] of [['Open projects', 'projects?'], ['Overdue tasks', 'tasks?'], ['Employees', '(person|people)']] as const) {
    const count = await shown(name);
    expect(count, name).toBeGreaterThan(0);
    await figure(name).click();
    await expect(page.getByRole('heading', { level: 1 })).not.toContainText('Welcome');
    await expect(page.getByRole('status').filter({ hasText: new RegExp(`^${count} ${noun}$`) }), name).toBeVisible();
    await expect(filters.getByLabel('Department').locator('option:checked')).toHaveText('Engineering');
    await page.goBack();
    await expect(filters.getByLabel('Department').locator('option:checked')).toHaveText('Engineering');
  }

  // Finished work is never overdue.
  await filters.getByLabel('Task due').selectOption({ label: 'Overdue' });
  await expect(figure('Completed tasks')).toContainText(/^Completed tasks0/);
  await page.getByRole('link', { name: /^View tasks/ }).click();
  await expect(filters.getByLabel('Task due')).toHaveValue('OVERDUE');
  await reset.click();
  await expect(page).toHaveURL(/\/tasks$/);
  await page.goBack();

  // A department of another company does not linger.
  await filters.getByLabel('Company').selectOption({ label: 'SpotRide' });
  await expect(filters.getByLabel('Department')).toHaveValue('');
  await reset.click();
  await expect(filters.getByLabel('Company')).toHaveValue('');
  await expect.poll(() => shown('Employees')).toBe(everyone);
});

test('HR sees staff but neither executive reporting nor security', async ({ page }) => {
  await signIn(page, 'halima');
  await expect(page.getByRole('heading', { name: 'Teams & Employees', level: 1 })).toBeVisible();
  const nav = page.getByRole('navigation', { name: 'Main' });
  await expect(nav.getByRole('link', { name: 'Executive Dashboard' })).toHaveCount(0);
  await expect(nav.getByRole('link', { name: 'Security' })).toHaveCount(0);
  await page.goto('/overview');
  await expect(page.getByText('You do not have permission to do this.')).toBeVisible();

  // The interface offers no way to act on the CEO.
  await page.goto('/employees');
  await page.getByRole('link', { name: /Adaeze Obi/ }).click();
  await expect(page.getByRole('heading', { name: 'Adaeze Obi' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Suspend' })).toHaveCount(0);
});

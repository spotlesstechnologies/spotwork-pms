import { expect, type Page, test } from '@playwright/test';
import { createHmac } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { companyToday, latestWorkingDay, shiftDay } from '../src/shared/lib/format';
import { expectAccessible, PASSWORD, signIn, watchForErrors } from '../src/shared/testing/e2e';

const WORKSPACE = process.env.WORKSPACE_URL ?? 'http://localhost:3100';
const MAIL = process.env.MAIL_DIR ?? '../spotwork-backend/.local/mail';

/** An independent TOTP, so the test does not trust the code it is testing. */
function totp(secret: string) {
  const bits = [...secret].map((c) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5, '0')).join('');
  const key = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const mac = createHmac('sha1', key).update(counter).digest();
  return String((mac.readUInt32BE(mac[19]! & 15) & 0x7fffffff) % 1e6).padStart(6, '0');
}

/** Signs in and passes the MFA gate, returning recovery codes for later sign-ins. */
async function enrol(page: Page, name: string) {
  await signIn(page, name);
  await expect(page.getByRole('heading', { name: 'Set up multi-factor authentication' })).toBeVisible();
  await page.getByLabel('Confirm your password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Set up' }).click();
  const secret = await page.locator('code').innerText();
  await expect(page.getByAltText('QR code for your authenticator app')).toBeVisible();
  await page.getByLabel('Six-digit code').fill(totp(secret));
  await page.getByRole('button', { name: 'Turn on' }).click();
  const list = page.getByRole('list', { name: 'Recovery codes' }).getByRole('listitem');
  await expect(list).toHaveCount(10);
  const codes = await list.allInnerTexts();
  await page.getByRole('button', { name: 'I have saved them' }).click();
  return codes;
}

async function open(page: Page, link: string, heading: string) {
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: link }).click();
  await expect(page.getByRole('heading', { name: heading, level: 1 })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'Loading' })).toHaveCount(0);
}

test('every administration screen is accessible', async ({ page }) => {
  test.setTimeout(120_000);
  const noErrors = watchForErrors(page);
  await enrol(page, 'tunde');
  for (const [link, heading] of [
    ['Projects', 'Projects'],
    ['Tasks', 'Tasks'],
    ['Organisations', 'Organisations'],
    ['Departments', 'Departments and teams'],
    ['Employees', 'Employees'],
    ['Roles', 'Roles'],
    ['Security', 'Security'],
    ['Audit log', 'Audit log'],
    ['System health', 'System health'],
    ['My account', 'My account'],
  ] as const) {
    await open(page, link, heading);
    await expectAccessible(page, `ad-${link.toLowerCase().replaceAll(' ', '-')}`);
  }
  noErrors();
});

test('ordinary staff cannot sign in here', async ({ page }) => {
  await signIn(page, 'emeka');
  await expect(page.getByText('does not have access to the administration portal')).toBeVisible();
});

test('the CEO enrols in MFA, reviews the company and brings in a new employee', async ({ page, browser }) => {
  test.setTimeout(120_000);
  const noErrors = watchForErrors(page);
  const codes = await enrol(page, 'adaeze');

  await expect(page.getByRole('heading', { name: 'Executive overview' })).toBeVisible();
  await expect(page.getByRole('table', { name: 'People by organisation' })).toContainText('SpotEat');
  await expectAccessible(page, 'ad-overview');

  // Each delivery figure opens exactly the records it counts.
  for (const [name, noun] of [['Open projects', 'project'], ['At risk', 'project'], ['Open tasks', 'task'], ['Overdue tasks', 'task'], ['Tasks nobody has', 'task']] as const) {
    const figure = page.locator('dl > div').filter({ hasText: name }).getByRole('link');
    const count = parseInt(await figure.innerText());
    expect(count, name).toBeGreaterThan(0);
    await figure.click();
    await expect(page.getByRole('status').filter({ hasText: new RegExp(`^${count} ${noun}s?$`) }), name).toBeVisible();
    await page.getByRole('link', { name: 'Executive overview' }).click();
  }
  await page.getByRole('link', { name: /overdue tasks in SpotRide/ }).click();
  await expect(page.getByLabel('Organisation', { exact: true })).toHaveValue(/.+/);
  await expect(page.getByRole('cell', { name: /Translate the training videos/ })).toBeVisible();
  await expect(page.getByText('Payment button can be pressed twice')).toHaveCount(0);
  await page.getByLabel('Organisation', { exact: true }).selectOption({ label: 'All organisations' });

  // The daily summary: each figure opens the people it counts, and a blocker leads to its report.
  await open(page, 'Daily reports', 'Daily reports');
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

  await open(page, 'Organisations', 'Organisations');

  await page.getByRole('button', { name: 'Add organisation' }).click();
  await page.getByLabel('Name', { exact: true }).fill('SpotEat Express');
  await page.getByLabel('Short identifier').fill('spoteat');
  await page.getByRole('dialog').getByRole('button', { name: 'Add organisation' }).click();
  await expect(page.getByText('That already exists.')).toBeVisible();
  await page.getByLabel('Short identifier').fill('spoteat-express');
  await page.getByRole('dialog').getByRole('button', { name: 'Add organisation' }).click();
  await expect(page.getByRole('cell', { name: 'SpotEat Express', exact: true })).toBeVisible();

  await open(page, 'Employees', 'Employees');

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
  const link = readFileSync(join(MAIL, file), 'utf8').match(/http\S+/)![0];
  expect(link.startsWith(`${WORKSPACE}/accept-invite#`)).toBe(true);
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
  await expect(guest.getByRole('heading', { name: 'Hello, Efe' })).toBeVisible();

  // Suspending takes effect on the very next request the person makes.
  await page.reload();
  await page.getByRole('button', { name: 'Suspend' }).click();
  await page.getByLabel('Reason').fill('Security review');
  await page.getByRole('dialog').getByRole('button', { name: 'Suspend' }).click();
  await expect(page.getByText('Suspended', { exact: true })).toBeVisible();
  await guest.getByRole('link', { name: 'People', exact: true }).click();
  await expect(guest).toHaveURL(/\/sign-in/);

  await open(page, 'Audit log', 'Audit log');
  await expect(page.getByRole('cell', { name: 'Employee status changed' }).first()).toBeVisible();
  noErrors();

  await page.getByRole('button', { name: /account menu/ }).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
  await signIn(page, 'adaeze');
  await page.getByLabel('Code').fill(codes[0]!);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('heading', { name: 'Executive overview' })).toBeVisible();
});

test('HR sees staff but neither executive reporting nor security', async ({ page }) => {
  await enrol(page, 'halima');
  await expect(page.getByRole('heading', { name: 'Employees', level: 1 })).toBeVisible();
  const nav = page.getByRole('navigation', { name: 'Main' });
  await expect(nav.getByRole('link', { name: 'Executive overview' })).toHaveCount(0);
  await expect(nav.getByRole('link', { name: 'Security' })).toHaveCount(0);
  await page.goto('/overview');
  await expect(page.getByText('You do not have permission to do this.')).toBeVisible();

  // The interface offers no way to act on the CEO.
  await page.goto('/employees');
  await page.getByRole('link', { name: /Adaeze Obi/ }).click();
  await expect(page.getByRole('heading', { name: 'Adaeze Obi' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Suspend' })).toHaveCount(0);
});

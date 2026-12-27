import { expect, type Page, test } from '@playwright/test';
import { companyToday, formatDate, shiftDay } from '../src/shared/lib/format';
import { expectAccessible, signIn, watchForErrors } from '../src/shared/testing/e2e';

const nav = (page: Page, name: string | RegExp) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name });
const view = (page: Page, name: string) => page.getByRole('navigation', { name: 'View' }).getByRole('link', { name });

/** A Wednesday in a later month, in a week without a fixed holiday, so that the days counted are known. */
const soon = (() => {
  let day = shiftDay(companyToday(), 40);
  while (new Date(day).getUTCDay() !== 3 || /-(01-0\d|04-30|05-0[1-3]|06-1[0-4]|09-(29|30)|10-0\d|12-2\d|12-3\d)$/.test(day)) day = shiftDay(day, 1);
  return day;
})();

/** Leave is shown by the year. */
const toItsYear = async (page: Page) => {
  const year = soon.slice(0, 4);
  if (year !== companyToday().slice(0, 4)) await page.getByRole('button', { name: year, exact: true }).click();
};

test('leave is asked for, approved by the manager, and seen by colleagues without the reason', async ({ browser }) => {
  test.setTimeout(150_000);
  const asker = await (await browser.newContext()).newPage();
  const noErrors = watchForErrors(asker);
  await signIn(asker, 'seun');
  await nav(asker, 'Leave').click();
  await expect(asker.getByRole('list', { name: 'Leave left' })).toContainText('Annual leave');
  await asker.getByRole('button', { name: 'Ask for leave' }).click();
  const form = asker.getByRole('dialog', { name: 'Ask for leave' });
  await form.getByLabel('Kind of leave').selectOption({ label: 'Annual leave' });
  await form.getByLabel('First day').fill(soon);
  await form.getByLabel('Last day').fill(shiftDay(soon, 5));
  await expect(form.getByText(/^\d+(\.\d)? days left in/)).toBeVisible();
  await form.getByLabel('Note').fill('A wedding in Enugu');
  await expectAccessible(asker, 'ws-leave-ask');
  await form.getByRole('button', { name: 'Send request' }).click();
  // Wednesday to Monday, without the weekend.
  await expect(asker.getByText('Asked for 4 days of annual leave')).toBeVisible();
  await toItsYear(asker);

  const manager = await (await browser.newContext()).newPage();
  await signIn(manager, 'amara');
  await nav(manager, /^Approvals/).click();
  await manager.getByRole('link', { name: /^Annual leave, / }).click();
  await expect(manager.getByText('A wedding in Enugu')).toBeVisible();
  await manager.getByRole('button', { name: 'Approve', exact: true }).click();
  await manager.getByRole('dialog').getByRole('button', { name: 'Approve', exact: true }).click();
  await expect(manager.getByRole('list', { name: 'Stages' })).toContainText('Approved');
  await nav(manager, 'Leave').click();
  await view(manager, 'My people').click();
  await toItsYear(manager);
  await expect(manager.getByRole('table', { name: 'Leave' })).toContainText('4 taken');
  await expectAccessible(manager, 'ws-leave-people');

  // The asker's page catches up by itself.
  await expect(asker.getByRole('table', { name: 'Leave you asked for' })).toContainText('Approved', { timeout: 15_000 });
  await expectAccessible(asker, 'ws-leave');
  await view(asker, 'Who is away').click();
  await expect(asker.getByRole('heading', { name: 'In the next 30 days' })).toBeVisible();
  await view(asker, 'My leave').click();
  await toItsYear(asker);
  await asker.getByRole('button', { name: /^Cancel leave, / }).click();
  await asker.getByRole('dialog').getByRole('button', { name: 'Cancel leave' }).click();
  await expect(asker.getByRole('table', { name: 'Leave you asked for' })).toContainText('Cancelled');
  noErrors();
});

test('someone clocks in and out, corrects a day and sends the week', async ({ browser }) => {
  test.setTimeout(180_000);
  const page = await (await browser.newContext()).newPage();
  const noErrors = watchForErrors(page);
  await signIn(page, 'emeka');
  await nav(page, 'Attendance & Timesheets').click();
  await page.getByRole('button', { name: 'Clock in remotely' }).click();
  await expect(page.getByText(/^At work since \d\d:\d\d, remotely$/)).toBeVisible();
  await page.getByRole('button', { name: 'Clock out' }).click();
  await expect(page.getByText('You have clocked out')).toBeVisible();

  // Any day that is over, in the month now shown or the one before.
  const day = shiftDay(companyToday(), -1);
  await page.getByLabel('Month').fill(day.slice(0, 7));
  await page.getByRole('button', { name: `Correct ${formatDate(day)}` }).click();
  const form = page.getByRole('dialog');
  await form.getByLabel('From').fill('08:00');
  await form.getByLabel('Until').fill('16:30');
  await form.getByLabel('Why?').fill('The network was down');
  await expectAccessible(page, 'ws-attendance-correct');
  await form.getByRole('button', { name: 'Send for approval' }).click();
  await expect(page.getByRole('link', { name: `Correction waiting for ${formatDate(day)}` })).toBeVisible();
  await expectAccessible(page, 'ws-attendance');

  await view(page, 'My timesheet').click();
  // A day that is certainly over, even on a Monday.
  await page.getByLabel('Week with this day').fill(day);
  const work = async (what: string, hours: string) => {
    await page.getByRole('button', { name: /^Add time on / }).first().click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('What did you do?').fill(what);
    await dialog.getByLabel('Hours').fill(hours);
    await dialog.getByRole('button', { name: 'Add time' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  };
  await work('Trained two drivers', '6.5');
  await work('Weekly meeting', '1');
  await expect(page.getByText('7 h 30 min', { exact: true }).first()).toBeVisible();
  await expectAccessible(page, 'ws-timesheet');
  await page.getByRole('button', { name: 'Send for approval' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Open the request' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Add time on / })).toHaveCount(0);

  const manager = await (await browser.newContext()).newPage();
  await signIn(manager, 'bola');
  await nav(manager, 'Attendance & Timesheets').click();
  await view(manager, 'My people').click();
  await expect(manager.getByRole('row').filter({ hasText: 'Emeka Duru' })).toContainText('Clocked out');
  await expectAccessible(manager, 'ws-team-attendance');
  await view(manager, 'Their timesheets').click();
  await manager.getByLabel('Week with this day').fill(day);
  await expect(manager.getByRole('row').filter({ hasText: 'Emeka Duru' })).toContainText('7 h 30 min');
  await expectAccessible(manager, 'ws-team-timesheets');
  await manager.getByRole('link', { name: 'Emeka Duru', exact: true }).click();
  await expect(manager.getByText('Trained two drivers')).toBeVisible();
  await expect(manager.getByRole('button', { name: /^Edit / })).toHaveCount(0);
  await manager.getByRole('link', { name: 'Open the request' }).click();
  await manager.getByRole('button', { name: 'Approve', exact: true }).click();
  await manager.getByRole('dialog').getByRole('button', { name: 'Approve', exact: true }).click();
  await expect(page.getByText('Approved', { exact: true })).toBeVisible({ timeout: 15_000 });
  noErrors();
});

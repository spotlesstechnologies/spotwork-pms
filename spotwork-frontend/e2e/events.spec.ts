import { type Browser, expect, type Page, test } from '@playwright/test';
import { expectAccessible, signIn, watchForErrors } from '../src/shared/testing/e2e';

const nav = (page: Page) => page.getByRole('navigation', { name: 'Main' });

/** Someone at their own computer, on their calendar. */
async function person(browser: Browser, name: string) {
  const page = await (await browser.newContext()).newPage();
  const noErrors = watchForErrors(page);
  await signIn(page, name);
  await nav(page).getByRole('link', { name: 'Calendar' }).click();
  await expect(page.getByRole('heading', { name: 'Calendar', level: 1 })).toBeVisible();
  return { page, noErrors };
}
/** A day in Lagos, as a date field takes it. */
const inDays = (n: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos' }).format(Date.now() + n * 86_400_000);

test('an event is planned, answered, and cancelled for one day and then altogether', async ({ browser }) => {
  test.setTimeout(120_000);
  const [bola, emeka] = await Promise.all([person(browser, 'bola'), person(browser, 'emeka')]);
  const [a, b] = [bola.page, emeka.page];

  await a.getByRole('button', { name: 'New event' }).click();
  const form = a.getByRole('dialog', { name: 'New event' });
  await form.getByLabel('Title').fill('Fleet review');
  await form.getByLabel('Starts on').fill(inDays(1));
  await form.getByLabel('At', { exact: true }).fill('10:00');
  await form.getByLabel('Until', { exact: true }).fill('10:45');
  await expect(form.getByLabel('Ends on')).toHaveValue(inDays(1));
  await form.getByLabel('Repeats').selectOption('Daily');
  await form.getByLabel('Where').fill('Meeting room 2');
  await form.getByLabel('Find people').fill('Emeka');
  await form.getByRole('checkbox', { name: /Emeka/ }).check();
  await expect(form.getByText('They are free then.')).toBeVisible();
  await expectAccessible(a, 'ws-event-form');
  await form.getByRole('button', { name: 'Create event' }).click();
  await expect(a.getByRole('heading', { name: 'Fleet review', level: 1 })).toBeVisible();
  await expect(a.getByRole('list', { name: 'Invited' })).toContainText('No answer yet');

  // The invitation appears by itself on a calendar that was already open, and on Home, once. It is answered on its page.
  await expect(b.getByRole('table').getByRole('link', { name: /Fleet review \(waiting for your answer\)/ }).first()).toBeVisible();
  await nav(b).getByRole('link', { name: 'Dashboard' }).click();
  await expect(b.getByRole('heading', { name: 'Welcome, Emeka!' })).toBeVisible();
  await b.getByRole('link', { name: 'Fleet review' }).first().click();
  await expect(b.getByRole('heading', { name: 'Fleet review', level: 1 })).toBeVisible();
  await expect(b.getByRole('button', { name: 'Cancel event' })).toHaveCount(0);
  await b.getByRole('group', { name: 'Your answer' }).getByRole('button', { name: 'Yes' }).click();
  await expect(b.getByRole('button', { name: 'Yes' })).toHaveAttribute('aria-pressed', 'true');
  await expectAccessible(b, 'ws-event');

  // Someone else asking for that time learns that they are busy, and not why.
  await nav(a).getByRole('link', { name: 'Calendar' }).click();
  await a.getByRole('button', { name: 'New event' }).click();
  await form.getByLabel('Starts on').fill(inDays(1));
  await form.getByLabel('At', { exact: true }).fill('10:30');
  await form.getByLabel('Until', { exact: true }).fill('11:30');
  await form.getByLabel('Find people').fill('Emeka');
  await form.getByRole('checkbox', { name: /Emeka/ }).check();
  await expect(form.getByText(/is busy from 10:00 to 10:45/)).toBeVisible();
  await a.keyboard.press('Escape');

  // In the month, on several days. The first is tomorrow, which may be next month.
  const entries = a.getByRole('table').getByRole('link', { name: /Event: 10:00 Fleet review/ });
  if (inDays(1).slice(0, 7) !== inDays(0).slice(0, 7)) await a.getByRole('button', { name: 'Next month' }).click();
  await expect(entries.first()).toBeVisible();
  await expectAccessible(a, 'ws-calendar-events');
  await entries.first().click();
  await expect(a.getByRole('list', { name: 'Invited' })).toContainText('Coming');

  // One day, then all of it.
  const cancelDay = a.getByRole('button', { name: /^Cancel \w+day/ });
  await expect(cancelDay).toHaveCount(5);
  const first = (await cancelDay.first().getAttribute('aria-label'))!;
  await cancelDay.first().click();
  await a.getByRole('dialog').getByRole('button', { name: 'Cancel this day' }).click();
  await expect(a.getByRole('button', { name: first })).toHaveCount(0);
  await a.getByRole('button', { name: 'Cancel event' }).click();
  await a.getByRole('dialog').getByRole('button', { name: 'Cancel event' }).click();
  await expect(a.getByText('This event was cancelled.')).toBeVisible();
  await b.reload();
  await expect(b.getByText('This event was cancelled.')).toBeVisible();
  bola.noErrors();
  emeka.noErrors();
});

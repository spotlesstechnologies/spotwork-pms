import { type Browser, expect, type Page, test } from '@playwright/test';
import { expectAccessible, signIn, watchForErrors } from '../src/shared/testing/e2e';

// The browser plays a made up camera and microphone, and does not ask.
test.use({ launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] } });

const STAFF = process.env.WORKSPACE_URL ?? 'http://localhost:3100';

async function person(browser: Browser, name: string, baseURL?: string) {
  const page = await (await browser.newContext(baseURL ? { baseURL } : undefined)).newPage();
  const noErrors = watchForErrors(page);
  await signIn(page, name);
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
  return { page, noErrors };
}
const messages = (page: Page) => page.getByRole('log', { name: 'Messages' });
/** The other person's picture really arrives and moves. */
const seesPicture = (page: Page, of: string) =>
  expect
    .poll(() => page.getByLabel(`Picture of ${of}`).evaluate((v: HTMLVideoElement) => v.videoWidth > 0 && v.currentTime > 0 && !v.paused), { timeout: 30_000 })
    .toBe(true);

test('the CEO writes to and calls a member of staff from the portal', async ({ browser }) => {
  test.setTimeout(180_000);
  const [ceo, staff] = await Promise.all([person(browser, 'adaeze'), person(browser, 'zainab', STAFF)]);
  const [a, b] = [ceo.page, staff.page];

  await a.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Teams & Employees' }).click();
  await a.getByLabel('Find someone').fill('Zainab');
  await a.getByRole('link', { name: /Zainab Yusuf/ }).click();
  await expect(a.getByRole('button', { name: 'Video call with Zainab Yusuf' })).toBeVisible();
  await expectAccessible(a, 'ad-employee');
  await a.getByRole('button', { name: 'Message', exact: true }).click();
  await a.getByRole('textbox', { name: 'Message Zainab Yusuf' }).fill('Can you talk for a minute?');
  await a.keyboard.press('Enter');
  await b.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: /Chat/ }).click();
  await b.getByRole('link', { name: /Adaeze/ }).click();
  await expect(messages(b)).toContainText('Can you talk for a minute?');
  await expectAccessible(a, 'ad-chat');

  // A video call: she answers on whatever page she is.
  await a.getByRole('button', { name: 'Video call with Zainab Yusuf' }).click();
  const herWindow = a.getByRole('region', { name: 'Call with Zainab Yusuf' });
  await expect(herWindow.getByRole('status')).toHaveText('Ringing');
  const ringing = b.getByRole('alertdialog', { name: /Adaeze .* is calling you/ });
  await expect(ringing).toBeVisible();
  await expectAccessible(b, 'ws-ringing');
  await ringing.getByRole('button', { name: 'Answer' }).click();
  const theirWindow = b.getByRole('region', { name: /^Call with Adaeze/ });
  await expect(herWindow.getByRole('status')).toHaveText(/^\d\d:\d\d/, { timeout: 30_000 });
  await expect(theirWindow.getByRole('status')).toHaveText(/^\d\d:\d\d/, { timeout: 30_000 });
  const adaeze = (await theirWindow.getByRole('heading').innerText()).trim();
  await seesPicture(a, 'Zainab Yusuf');
  await seesPicture(b, adaeze);

  // Each hears about the other's microphone and camera, and the call goes on across pages.
  await theirWindow.getByRole('button', { name: 'Turn microphone off' }).click();
  await expect(herWindow.getByRole('status')).toContainText('Their microphone is off');
  await theirWindow.getByRole('button', { name: 'Turn camera off' }).click();
  await expect(b.getByLabel('Your own picture')).toHaveCount(0);
  await b.getByRole('link', { name: 'Dashboard' }).click();
  await expect(b).toHaveURL(/3100\/$/);
  await theirWindow.getByRole('button', { name: 'Turn camera on' }).click();
  await seesPicture(a, 'Zainab Yusuf');
  await a.waitForTimeout(500);
  await expectAccessible(a, 'ad-call');
  await herWindow.getByRole('button', { name: 'End call' }).click();
  await expect(herWindow).toHaveCount(0);
  await expect(theirWindow).toHaveCount(0);

  // The other way round, by voice only, and declined.
  await b.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: /Chat/ }).click();
  await b.getByRole('link', { name: adaeze }).click();
  await b.getByRole('button', { name: `Audio call with ${adaeze}` }).click();
  await a.getByRole('alertdialog', { name: 'Zainab Yusuf is calling you' }).getByRole('button', { name: 'Decline' }).click();
  await expect(b.getByText(`${adaeze} cannot talk now`)).toBeVisible();
  await expect(b.getByRole('region', { name: /^Call with/ })).toHaveCount(0);
  ceo.noErrors();
  staff.noErrors();
});

test('leaders give out projects and tasks, and staff cannot give themselves any', async ({ browser }) => {
  test.setTimeout(150_000);
  const { page, noErrors } = await person(browser, 'adaeze');
  const dialog = page.getByRole('dialog');
  const start = async (name: string) => {
    await page.getByRole('button', { name: 'Create', exact: true }).click();
    await page.getByRole('menuitem', { name }).click();
  };
  await start('Create project');
  await dialog.getByLabel('Name', { exact: true }).fill('Harbour launch');
  await dialog.getByLabel('Belongs to').selectOption({ label: 'SpotEat, whole organisation' });
  await dialog.getByLabel('Owner').selectOption({ label: 'Chidi Okafor' });
  await dialog.getByLabel('Find people').fill('Zainab');
  await dialog.getByRole('checkbox', { name: 'Zainab Yusuf' }).check();
  await expectAccessible(page, 'ad-new-project');
  await dialog.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByRole('heading', { name: 'Harbour launch', level: 1 })).toBeVisible();
  const people = page.getByRole('table', { name: 'People in this project' });
  await expect(people.getByRole('row', { name: /Chidi Okafor.*Owner/ })).toBeVisible();
  await expect(people.getByRole('cell', { name: 'Zainab Yusuf', exact: true })).toBeVisible();
  const path = new URL(page.url()).pathname;

  // Someone outside the project joins it with the task.
  await page.getByRole('button', { name: 'Assign task' }).click();
  await dialog.getByLabel('Title').fill('Paint the pier');
  await dialog.getByRole('button', { name: 'Give it to someone outside the project' }).click();
  await dialog.getByLabel('Find people').fill('Emeka');
  await dialog.getByRole('checkbox', { name: 'Emeka Duru' }).check();
  await dialog.getByRole('button', { name: 'Create task' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(people.getByRole('cell', { name: 'Emeka Duru', exact: true })).toBeVisible();

  const staff = await person(browser, 'emeka', STAFF);
  await staff.page.getByRole('link', { name: /^My Work/ }).click();
  await expect(staff.page.getByRole('link', { name: 'Paint the pier' }).first()).toBeVisible();
  await staff.page.goto(path);
  await staff.page.getByRole('button', { name: 'New task' }).click();
  const form = staff.page.getByRole('dialog');
  await expect(form.getByText('A manager of the project chooses who does it.')).toBeVisible();
  await expect(form.getByRole('group', { name: 'Assigned to' })).toHaveCount(0);
  await form.getByLabel('Title').fill('Buy brushes');
  await form.getByRole('button', { name: 'Create task' }).click();
  await expect(form).toHaveCount(0);
  noErrors();
  staff.noErrors();
});

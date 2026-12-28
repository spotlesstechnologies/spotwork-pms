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

/** Someone's sound is really being played, and there is a sound to hear. The made up microphone beeps every second. */
const hears = (page: Page, people = 1) =>
  expect
    .poll(
      () =>
        page.locator('section audio').evaluateAll(async (all: HTMLAudioElement[]) => {
          const context = new AudioContext();
          await context.resume();
          const loud = await Promise.all(
            all.map(async (el) => {
              if (el.paused || el.currentTime === 0 || !el.srcObject) return false;
              const meter = context.createAnalyser();
              context.createMediaStreamSource(el.srcObject as MediaStream).connect(meter);
              const wave = new Float32Array(meter.fftSize);
              for (let i = 0; i < 60; i++) {
                meter.getFloatTimeDomainData(wave);
                if (wave.some((v) => Math.abs(v) > 0.01)) return true;
                await new Promise((r) => setTimeout(r, 40));
              }
              return false;
            }),
          );
          await context.close();
          return loud.filter(Boolean).length;
        }),
      { timeout: 30_000 },
    )
    .toBe(people);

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
  await Promise.all([hears(a), hears(b)]);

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

  // The other way round, by voice only. They hear each other at once, with no camera on.
  await b.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: /Chat/ }).click();
  await b.getByRole('link', { name: adaeze }).click();
  await b.getByRole('button', { name: `Audio call with ${adaeze}` }).click();
  const incoming = a.getByRole('alertdialog', { name: 'Zainab Yusuf is calling you' });
  await incoming.getByRole('button', { name: 'Answer' }).click();
  await Promise.all([hears(a), hears(b)]);
  await expect(a.locator('section video')).toHaveCount(0);

  // The window goes where it is put: dragged, by its button, and by the arrow keys. It never leaves the screen.
  const at = async () => (await herWindow.boundingBox())!;
  const start = await at();
  await a.mouse.move(start.x + 60, start.y + 20);
  await a.mouse.down();
  await a.mouse.move(start.x - 200, start.y - 100, { steps: 5 });
  await a.mouse.move(-300, 200, { steps: 5 });
  await a.mouse.up();
  expect((await at()).x).toBeLessThan(20);
  const move = herWindow.getByRole('button', { name: 'Move the call window' });
  await move.focus();
  await a.keyboard.press('ArrowRight');
  expect((await at()).x).toBeGreaterThan(40);
  await move.click();
  const size = a.viewportSize()!;
  const corner = await at();
  expect(corner.x < 20 || corner.x + corner.width > size.width - 20).toBe(true);
  expect(corner.y < 20 || corner.y + corner.height > size.height - 20).toBe(true);
  await theirWindow.getByRole('button', { name: 'End call' }).click();
  await expect(herWindow).toHaveCount(0);

  // And declined.
  await b.getByRole('button', { name: `Audio call with ${adaeze}` }).click();
  await incoming.getByRole('button', { name: 'Decline' }).click();
  await expect(b.getByText(`${adaeze} cannot talk now`)).toBeVisible();
  await expect(b.getByRole('region', { name: /^Call with/ })).toHaveCount(0);
  ceo.noErrors();
  staff.noErrors();
});

test('a channel is called, and everyone hears and sees everyone', async ({ browser }) => {
  test.setTimeout(180_000);
  const [ceo, one, two] = await Promise.all([person(browser, 'adaeze'), person(browser, 'zainab', STAFF), person(browser, 'seun', STAFF)]);
  const [a, b, c] = [ceo.page, one.page, two.page];
  const dialog = a.getByRole('dialog');
  await a.getByRole('button', { name: 'Create', exact: true }).click();
  await a.getByRole('menuitem', { name: 'New channel' }).click();
  await dialog.getByLabel('Name').fill('Launch room');
  await dialog.getByLabel('For the people of').selectOption({ label: 'SpotEat' });
  await dialog.getByLabel('Who can read it').selectOption({ label: 'Only people who are added' });
  await dialog.getByRole('button', { name: 'Create channel' }).click();
  await expect(a.getByRole('heading', { name: 'Launch room', level: 1 })).toBeVisible();
  await expect(a.getByText('You are the only one here.')).toBeVisible();
  await a.getByRole('button', { name: 'Add people' }).click();
  const adding = a.getByRole('dialog', { name: 'Add people to Launch room' });
  for (const name of ['Zainab', 'Seun']) {
    await adding.getByLabel('Find people').fill(name);
    await adding.getByRole('checkbox', { name: new RegExp(`^${name}`) }).check();
  }
  await adding.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(adding).toHaveCount(0);
  await expect(a.getByText('You are the only one here.')).toHaveCount(0);

  await a.getByRole('button', { name: 'Audio call with everyone in Launch room' }).click();
  const [wa, wb, wc] = [a, b, c].map((p) => p.getByRole('region', { name: 'Call with Launch room' })) as [ReturnType<Page['getByRole']>, ReturnType<Page['getByRole']>, ReturnType<Page['getByRole']>];
  await expect(wa.getByRole('status')).toContainText('ringing for 2');
  for (const p of [b, c]) {
    const ringing = p.getByRole('alertdialog', { name: 'Adaeze Obi is calling you' });
    await expect(ringing).toContainText('Group audio call, Launch room');
    await ringing.getByRole('button', { name: 'Answer' }).click();
  }
  for (const w of [wa, wb, wc]) {
    await expect(w.getByRole('status')).toContainText('3 in the call');
    await expect(w.getByText(/connecting|cannot be reached/)).toHaveCount(0, { timeout: 30_000 });
  }
  await hears(a, 2);
  await hears(b, 2);
  await hears(c, 2);
  await wb.getByRole('button', { name: 'Turn camera on' }).click();
  await Promise.all([seesPicture(a, 'Zainab Yusuf'), seesPicture(c, 'Zainab Yusuf')]);
  await wa.getByRole('button', { name: 'Turn camera on' }).click();
  await seesPicture(c, 'Adaeze Obi');
  await a.waitForTimeout(500);
  await expectAccessible(a, 'ad-group-call');
  await wa.getByRole('button', { name: 'Make larger' }).click();
  await a.waitForTimeout(300);
  await expectAccessible(a, 'ad-group-call-large');

  // One leaves, the others go on, and the call can be joined again.
  await wc.getByRole('button', { name: 'Leave call' }).click();
  await expect(wa.getByRole('status')).toContainText('2 in the call');
  await hears(a, 1);
  await c.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: /Chat/ }).click();
  await c.getByRole('link', { name: /Launch room/ }).click();
  await c.getByRole('button', { name: 'Join call (2)' }).click();
  await expect(wa.getByRole('status')).toContainText('3 in the call');
  await hears(c, 2);
  await hears(a, 2);

  // Closing the page is leaving, too. With one left it is over.
  await b.close();
  await expect(wa.getByRole('status')).toContainText('2 in the call', { timeout: 15_000 });
  await wa.getByRole('button', { name: 'Leave call' }).click();
  await expect(wc).toHaveCount(0);
  ceo.noErrors();
  one.noErrors();
  two.noErrors();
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

import { expect, test } from '@playwright/test';
import { signIn, watchForErrors } from '../src/shared/testing/e2e';

// The small browser that the other tests use refuses every notification, so this one needs Chrome installed.
test.use({ channel: 'chrome' });

test('a browser shows notifications while SpotWork is elsewhere', async ({ page, context, baseURL }) => {
  const noErrors = watchForErrors(page);
  await context.grantPermissions(['notifications']);
  // The push service of the browser's maker cannot be used in a test. Its part is played here.
  await page.addInitScript(() => {
    let on = false;
    const given = {
      endpoint: 'https://fcm.googleapis.com/fcm/send/spotwork-test',
      toJSON: () => ({ endpoint: given.endpoint, keys: { p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM', auth: 'tBHItJI5svbpez7KI4CCXg' } }),
      unsubscribe: () => Promise.resolve(!(on = false)),
    };
    PushManager.prototype.subscribe = () => Promise.resolve(((on = true), given as unknown as PushSubscription));
    PushManager.prototype.getSubscription = () => Promise.resolve(on ? (given as unknown as PushSubscription) : null);
  });
  await signIn(page, 'yetunde');
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
  await page.goto('/settings');
  await page.getByRole('button', { name: 'Turn on in this browser' }).click();
  await expect(page.getByRole('button', { name: 'Turn off in this browser' })).toBeVisible();

  // What arrives goes to the page's worker exactly as the browser would hand it over.
  const cdp = await context.newCDPSession(page);
  const registration = new Promise<string>((resolve) => {
    cdp.on('ServiceWorker.workerRegistrationUpdated', ({ registrations }) => registrations[0] && resolve(registrations[0].registrationId));
  });
  await cdp.send('ServiceWorker.enable');
  // A browser without a screen shows nothing, so what it is asked to show is written down.
  const [worker] = context.serviceWorkers();
  await worker!.evaluate(() => {
    const scope = self as unknown as { asked: unknown[]; registration: { showNotification: unknown } };
    scope.asked = [];
    scope.registration.showNotification = (title: string, { body, data }: { body: string; data: { link: string } }) => Promise.resolve(void scope.asked.push([title, body, data.link]));
  });
  await cdp.send('ServiceWorker.deliverPushMessage', {
    origin: baseURL!,
    registrationId: await registration,
    data: JSON.stringify({ title: 'Chidi Okafor gave you EAT-7', body: 'Update the guide', link: '/tasks/EAT-7' }),
  });
  const shown = () => worker!.evaluate(() => (self as unknown as { asked: unknown[] }).asked);
  await expect.poll(shown).toEqual([['Chidi Okafor gave you EAT-7', 'Update the guide', '/tasks/EAT-7']]);

  await page.getByRole('button', { name: 'Turn off in this browser' }).click();
  await expect(page.getByRole('button', { name: 'Turn on in this browser' })).toBeVisible();
  noErrors();
});

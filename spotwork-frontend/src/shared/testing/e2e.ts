import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

export const PASSWORD = 'violet-harbour-lantern-42';

export async function signIn(page: Page, name: string, password = PASSWORD) {
  await page.goto('/sign-in');
  await page.getByLabel('Work email').fill(`${name}@spotwork.example`);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

/** WCAG 2.2 A and AA rules, in both themes, and no sideways scrolling on a phone. */
export async function expectAccessible(page: Page, name: string) {
  for (const theme of ['light', 'dark']) {
    await page.evaluate((t) => (document.documentElement.dataset.theme = t), theme);
    // Colour transitions would otherwise be measured half way.
    await page.waitForTimeout(250);
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      // Otherwise it opens an empty tab each time to join the results of embedded sites, which there are none of, and now and then that tab hangs.
      .setLegacyMode(true)
      .analyze();
    expect.soft(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`), `${name}, ${theme}`).toEqual([]);
    if (process.env.SCREENSHOTS) await page.screenshot({ path: `${process.env.SCREENSHOTS}/${name}-${theme}.png` });
  }
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: 360, height: 740 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect.soft(overflow, `${name} scrolls sideways on a phone`).toBeLessThanOrEqual(0);
  if (process.env.SCREENSHOTS) await page.screenshot({ path: `${process.env.SCREENSHOTS}/${name}-phone.png` });
  await page.setViewportSize(size);
}

/** Fails the test when the page logs an error, including blocked content (CSP). */
export function watchForErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => {
    // Browsers log every 4xx response; expected refusals are asserted elsewhere.
    if (m.type() === 'error' && !m.text().includes('Failed to load resource')) errors.push(m.text());
  });
  return () => expect(errors).toEqual([]);
}

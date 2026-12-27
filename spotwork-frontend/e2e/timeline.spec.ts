import { expect, test } from '@playwright/test';
import { companyToday, shiftDay } from '../src/shared/lib/format';
import { expectAccessible, signIn, watchForErrors } from '../src/shared/testing/e2e';

test('a member plans on the timeline, and sees when work would start too soon', async ({ page }) => {
  test.setTimeout(120_000);
  const noErrors = watchForErrors(page);
  await signIn(page, 'zainab');
  await page.getByRole('link', { name: 'Projects', exact: true }).click();
  await page.getByRole('link', { name: 'Checkout refresh' }).click();
  await page.getByRole('navigation', { name: 'Project views' }).getByRole('link', { name: 'Timeline' }).click();
  const chart = page.getByRole('region', { name: 'Timeline' });
  const dialog = page.getByRole('dialog');
  await expect(chart.getByText(/^Milestone: Public launch/)).toBeAttached();
  await expect(chart.getByText(/^Sprint 2,/)).toBeAttached();
  // Today is in view from the start. Only sideways: how far down a task is depends on how many come before it.
  const soon = chart.getByRole('button', { name: /^EAT-1 / });
  const inView = async () => {
    const [bar, view] = [await soon.boundingBox(), await chart.boundingBox()];
    return Boolean(bar && view && bar.x >= view.x && bar.x + bar.width <= view.x + view.width);
  };
  await expect.poll(inView).toBe(true);
  await expectAccessible(page, 'ws-timeline');

  // EAT-5 waits for EAT-1, which is due in three days.
  const bar = chart.getByRole('button', { name: /^EAT-5 / });
  await expect(bar).toHaveAccessibleName(/waits for EAT-1/);
  await bar.click();
  await expect(dialog.getByRole('heading', { name: 'Dates of EAT-5' })).toBeVisible();
  await dialog.getByLabel('Starts').fill(shiftDay(companyToday(), 9));
  await dialog.getByRole('button', { name: 'Save dates' }).click();
  await expect(dialog.getByText('The due date is before the start date.')).toBeVisible();
  await dialog.getByLabel('Starts').fill(shiftDay(companyToday(), 1));
  await expectAccessible(page, 'ws-timeline-dates');
  await dialog.getByRole('button', { name: 'Save dates' }).click();
  await expect(page.getByText('1 task starts before the work it waits for is due: EAT-5.')).toBeVisible();
  await expect(bar).toHaveAccessibleName(/starts too soon/);
  await expectAccessible(page, 'ws-timeline-clash');
  await bar.click();
  await dialog.getByLabel('Starts').fill(shiftDay(companyToday(), 4));
  await dialog.getByRole('button', { name: 'Save dates' }).click();
  await expect(page.getByText(/starts before the work/)).toHaveCount(0);

  const undated = chart.getByRole('button', { name: /^Set dates of EAT-8 / });
  await undated.click();
  await dialog.getByLabel('Due').fill(shiftDay(companyToday(), 15));
  await dialog.getByRole('button', { name: 'Save dates' }).click();
  await expect(undated).toHaveCount(0);
  await expect(chart.getByRole('button', { name: /^EAT-8 / })).toBeVisible();
  for (const zoom of ['Weeks', 'Quarters']) {
    await page.getByLabel('Zoom').selectOption({ label: zoom });
    await expect.poll(inView).toBe(true);
    // Scrolled half under the top bar, a control would be measured as smaller than it is.
    await page.evaluate(() => window.scrollTo(0, 0));
    await expectAccessible(page, `ws-timeline-${zoom.toLowerCase()}`);
  }
  noErrors();
});

test('projects can be compared on one timeline', async ({ page }) => {
  const noErrors = watchForErrors(page);
  await signIn(page, 'chidi');
  await page.getByRole('link', { name: 'Projects', exact: true }).click();
  await page.getByRole('navigation', { name: 'View' }).getByRole('link', { name: 'Timeline' }).click();
  const chart = page.getByRole('region', { name: 'Open projects' });
  await expect(chart.getByText(/^Checkout refresh, .+ to /)).toBeAttached();
  await expect(chart.getByText(/^Milestone: Public launch/)).toBeAttached();
  await expect(chart.getByText('Driver onboarding')).toHaveCount(0);
  await expectAccessible(page, 'ws-projects-timeline');
  await chart.getByRole('link', { name: 'Checkout refresh' }).click();
  await expect(page.getByRole('heading', { name: 'Checkout refresh', level: 1 })).toBeVisible();
  noErrors();
});

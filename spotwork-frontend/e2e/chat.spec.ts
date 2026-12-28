import { type Browser, expect, type Page, test } from '@playwright/test';
import { expectAccessible, signIn, watchForErrors } from '../src/shared/testing/e2e';

/** Someone at their own computer. */
async function person(browser: Browser, name: string) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const noErrors = watchForErrors(page);
  await signIn(page, name);
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
  return { context, page, noErrors };
}
const nav = (page: Page) => page.getByRole('navigation', { name: 'Main' });
const messages = (page: Page) => page.getByRole('log', { name: 'Messages' });
const say = async (page: Page, to: string, text: string) => {
  await page.getByRole('textbox', { name: to }).fill(text);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('textbox', { name: to })).toHaveValue('');
};

test('two people talk, and each sees the other without reloading', async ({ browser }) => {
  test.setTimeout(120_000);
  const [chidi, kelechi] = await Promise.all([person(browser, 'chidi'), person(browser, 'kelechi')]);
  const [a, b] = [chidi.page, kelechi.page];

  // The sample data leaves Kelechi three unread messages, one in each conversation.
  await expect(nav(b).getByRole('link', { name: /Chat/ })).toHaveText(/3 unread/);
  await nav(b).getByRole('link', { name: /Chat/ }).click();
  await expect(b.getByRole('heading', { name: 'Talk with your colleagues', level: 1 })).toBeVisible();
  await expectAccessible(b, 'ws-chat');
  await b.getByRole('link', { name: /Chidi Okafor/ }).click();
  await expect(messages(b)).toContainText('Please do, about ten copies.');
  await expect(nav(b).getByRole('link', { name: /Chat/ })).toHaveText(/2 unread/);

  await nav(a).getByRole('link', { name: /Chat/ }).click();
  await a.getByRole('link', { name: /Kelechi Umeh/ }).click();
  await expect(a.getByText('Read', { exact: true })).toBeVisible();
  await expect(a.locator('header').filter({ hasText: 'Restaurant Partnerships Associate' })).toContainText('Online');

  // Typing, then the message itself, reach the other screen by themselves.
  await b.getByRole('textbox', { name: 'Message Chidi Okafor' }).pressSequentially('They are printed', { delay: 30 });
  await expect(a.getByText('Kelechi is typing')).toBeVisible();
  await b.keyboard.press('Enter');
  await expect(messages(a)).toContainText('They are printed');
  await expect(a.getByText('Kelechi is typing')).toHaveCount(0);
  await expect(b.getByText('Read', { exact: true })).toBeVisible();

  // Reacting, editing and deleting show on both.
  const theirs = messages(a).getByRole('listitem').filter({ hasText: 'They are printed' });
  await theirs.getByRole('button', { name: /React to Kelechi/ }).click();
  await a.getByRole('menuitem', { name: 'Celebration' }).click();
  await expect(messages(b).getByRole('button', { name: '🎉 1, from Chidi Okafor' })).toBeVisible();
  const own = messages(b).getByRole('listitem').filter({ hasText: 'They are printed' });
  await own.getByRole('button', { name: /More for Kelechi/ }).click();
  await b.getByRole('menuitem', { name: 'Edit' }).click();
  await b.getByRole('textbox', { name: 'Edit message' }).fill('They are printed and packed');
  await b.keyboard.press('Enter');
  await expect(messages(a)).toContainText('They are printed and packed');
  await expect(messages(a)).toContainText('Edited');
  await expectAccessible(a, 'ws-conversation');

  // A thread keeps a side question out of the way.
  await theirs.getByRole('link', { name: /Reply to Kelechi/ }).click();
  await say(a, 'Reply in thread', 'How many boxes?');
  await expect(a.getByRole('log', { name: 'Replies' })).toContainText('How many boxes?');
  await expect(messages(b).getByRole('link', { name: '1 reply' })).toBeVisible();
  await expect(messages(b)).not.toContainText('How many boxes?');
  await expectAccessible(a, 'ws-thread');
  await a.getByRole('link', { name: 'Close thread' }).click();

  // What is written while the network is away arrives once, when it is back.
  await kelechi.context.setOffline(true);
  await say(b, 'Message Chidi Okafor', 'Written on the bus');
  await expect(b.getByRole('alert').filter({ hasText: 'Not sent.' })).toBeVisible();
  await say(a, 'Message Kelechi Umeh', 'Meet at nine');
  await kelechi.context.setOffline(false);
  for (const page of [a, b]) {
    await expect(messages(page).getByText('Written on the bus')).toHaveCount(1);
    await expect(messages(page).getByText('Meet at nine')).toHaveCount(1);
  }
  await expect(b.getByRole('alert').filter({ hasText: 'Not sent.' })).toHaveCount(0);

  await b.getByRole('searchbox', { name: 'Search messages' }).fill('printed menus');
  await b.keyboard.press('Enter');
  await expect(b.getByRole('region', { name: 'Results' })).toContainText('Shall I bring the printed menus?');
  await b.getByRole('link', { name: 'Show in conversation' }).click();
  await expect(messages(b).getByText('Shall I bring the printed menus?')).toBeInViewport();
  chidi.noErrors();
  kelechi.noErrors();
  await Promise.all([chidi.context.close(), kelechi.context.close()]);
});

test('a private channel closes at once to someone who is removed', async ({ browser }) => {
  test.setTimeout(90_000);
  const [halima, zainab] = await Promise.all([person(browser, 'halima'), person(browser, 'zainab')]);
  const [a, b] = [halima.page, zainab.page];
  await nav(a).getByRole('link', { name: /Chat/ }).click();
  await a.getByRole('button', { name: 'New', exact: true }).click();
  await a.getByRole('menuitem', { name: 'Channel', exact: true }).click();
  const dialog = a.getByRole('dialog');
  await dialog.getByLabel('Name').fill('Launch week');
  await dialog.getByLabel('For the people of').selectOption({ label: 'SpotEat' });
  await dialog.getByLabel('Who can read it').selectOption('PRIVATE');
  await expectAccessible(a, 'ws-new-channel');
  await dialog.getByRole('button', { name: 'Create channel' }).click();
  await expect(a.getByRole('heading', { name: 'Launch week', level: 1 })).toBeVisible();
  await a.getByRole('button', { name: 'About this channel' }).click();
  await a.getByRole('button', { name: 'Add people' }).click();
  const add = a.getByRole('dialog', { name: 'Add people to Launch week' });
  await add.getByLabel('Find people').fill('zainab');
  await add.getByLabel('Zainab Yusuf').check();
  await add.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(a.getByRole('dialog', { name: 'About Launch week' })).toContainText('2 people');
  await expectAccessible(a, 'ws-channel-details');
  await a.keyboard.press('Escape');

  await nav(b).getByRole('link', { name: /Chat/ }).click();
  await b.getByRole('link', { name: /Launch week/ }).click();
  // Only administrators make channels and add people.
  await expect(b.getByRole('heading', { name: 'Launch week', level: 1 })).toBeVisible();
  await expect(b.getByRole('button', { name: 'Add people' })).toHaveCount(0);
  await b.getByRole('button', { name: 'New', exact: true }).click();
  await expect(b.getByRole('menuitem', { name: 'Join a channel' })).toBeVisible();
  await expect(b.getByRole('menuitem', { name: 'Channel', exact: true })).toHaveCount(0);
  await b.keyboard.press('Escape');
  await a.getByRole('textbox', { name: 'Message Launch week' }).pressSequentially('Ready, @zai');
  await a.getByRole('option', { name: /Zainab Yusuf/ }).waitFor();
  await a.keyboard.press('Enter');
  await a.keyboard.press('Enter');
  await expect(messages(b)).toContainText('Ready, @Zainab Yusuf');

  await a.getByRole('button', { name: 'About this channel' }).click();
  await a.getByRole('button', { name: 'Remove Zainab Yusuf' }).click();
  await a.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(a.getByRole('dialog', { name: 'About Launch week' })).toContainText('1 person');
  await a.keyboard.press('Escape');
  await say(a, 'Message Launch week', 'Only for those who stayed');
  await expect(messages(a)).toContainText('Only for those who stayed');
  await expect(b.getByText('That channel was not found.')).toBeVisible();
  await expect(b.getByText('Ready, @Zainab Yusuf')).toHaveCount(0);
  await expect(b.getByRole('link', { name: /Launch week/ })).toHaveCount(0);

  // Everyone hears an announcement; only its managers can answer there.
  await b.getByRole('link', { name: /Announcements/ }).click();
  await expect(b.getByText('Only the managers of this channel write here.')).toBeVisible();
  await b.getByRole('button', { name: 'New', exact: true }).click();
  await b.getByRole('menuitem', { name: 'Join a channel' }).click();
  await expect(b.getByRole('dialog')).toContainText('You are in every public channel here.');
  halima.noErrors();
  zainab.noErrors();
  await Promise.all([halima.context.close(), zainab.context.close()]);
});

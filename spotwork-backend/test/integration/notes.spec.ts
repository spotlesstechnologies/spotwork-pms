import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NoteRemindersService } from '../../src/notes/note-reminders.service.js';
import { createTestApp, type TestApp } from '../support/app.js';

type Caller = Awaited<ReturnType<TestApp['as']>>;
let t: TestApp;
let seun: Caller;
let zainab: Caller;
let ceo: Caller;
beforeAll(async () => {
  t = await createTestApp();
  [seun, zainab, ceo] = await Promise.all([t.as('seun', 'WORKSPACE'), t.as('zainab', 'WORKSPACE'), t.as('adaeze', 'WORKSPACE')]);
});
afterAll(() => t.close());

const text = (line: string) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: line }] }] });
const make = async (more: object = {}) => (await seun.post('/notes', { title: 'Shopping', text: 'Bread\nMilk', ...more }).expect(201)).body;
const ids = async (who: Caller, query: string) => (await who.get(`/notes?pageSize=100&${query}`).expect(200)).body.items.map((n: any) => n.id);

describe('notes', () => {
  it('are nobody else’s business, whatever role they hold', async () => {
    const n = await make();
    expect(n).toMatchObject({ excerpt: 'Bread Milk', isOwner: true, canEdit: true });
    for (const who of [zainab, ceo]) {
      await who.get(`/notes/${n.id}`).expect(404);
      await who.patch(`/notes/${n.id}`, { version: 1, title: 'x' }).expect(404);
      await who.delete(`/notes/${n.id}`).expect(404);
      expect(await ids(who, 'search=Bread')).toEqual([]);
    }
  });

  it('are read and changed by those they are shared with, as far as the owner allows', async () => {
    const n = await make();
    await seun.post(`/notes/${n.id}/shares`, { people: [{ personId: t.userId('zainab'), canEdit: false }] }).expect(200);
    expect(await ids(zainab, 'view=shared')).toContain(n.id);
    const told = await t.prisma.notification.findFirstOrThrow({ where: { userId: t.userId('zainab'), link: `/notes/${n.id}` } });
    expect(told.title).not.toContain('Shopping');
    await zainab.patch(`/notes/${n.id}`, { version: 1, title: 'x' }).expect(403);
    await zainab.post(`/notes/${n.id}/shares`, { people: [] }).expect(403);
    await seun.post(`/notes/${n.id}/shares`, { people: [{ personId: t.userId('zainab'), canEdit: true }] }).expect(200);
    const changed = (await zainab.patch(`/notes/${n.id}`, { version: 1, content: text('Rice') }).expect(200)).body;
    expect((await seun.patch(`/notes/${n.id}`, { version: 1, content: text('Yam') })).body.code).toBe('CHANGED_MEANWHILE');
    expect(changed).toMatchObject({ version: 2, notebookId: null, pinned: false });
    // What only matters to the owner stays with them.
    await zainab.patch(`/notes/${n.id}`, { pinned: true }).expect(403);
    // Leaving it does not delete it.
    await zainab.delete(`/notes/${n.id}`).expect(204);
    await zainab.get(`/notes/${n.id}`).expect(404);
    await seun.get(`/notes/${n.id}`).expect(200);
  });

  it('go to the bin first, and then for good', async () => {
    const n = await make();
    await seun.post(`/notes/${n.id}/shares`, { people: [{ personId: t.userId('zainab'), canEdit: true }] }).expect(200);
    await seun.delete(`/notes/${n.id}`).expect(204);
    await zainab.get(`/notes/${n.id}`).expect(404);
    expect(await ids(seun, 'view=bin')).toContain(n.id);
    await seun.post(`/notes/${n.id}/restore`).expect(200);
    await seun.delete(`/notes/${n.id}`).expect(204);
    await seun.delete(`/notes/${n.id}`).expect(204);
    await seun.get(`/notes/${n.id}`).expect(404);
  });

  it('lie in notebooks and link only to what the owner can open', async () => {
    const [book] = (await seun.post('/notes/notebooks', { name: 'Home' }).expect(201)).body.items;
    const n = await make({ notebookId: book.id });
    expect(await ids(seun, `notebookId=${book.id}`)).toEqual([n.id]);
    await zainab.post('/notes', { notebookId: book.id }).expect(404);
    await zainab.delete(`/notes/notebooks/${book.id}`).expect(404);
    await seun.delete(`/notes/notebooks/${book.id}`).expect(204);
    expect((await seun.get(`/notes/${n.id}`).expect(200)).body.notebookId).toBeNull();
    const other = await t.prisma.project.findFirstOrThrow({ where: { members: { none: { userId: t.userId('seun') } } } });
    await seun.patch(`/notes/${n.id}`, { projectId: other.id }).expect(404);
    const mine = await t.prisma.project.findFirstOrThrow({ where: { members: { some: { userId: t.userId('seun') } } } });
    expect((await seun.patch(`/notes/${n.id}`, { projectId: mine.id }).expect(200)).body.project).toEqual({ id: mine.id, name: mine.name });
  });

  it('remind their owner once', async () => {
    const n = await make();
    expect((await seun.patch(`/notes/${n.id}`, { remindAt: '2020-01-01T10:00:00Z' })).body.code).toBe('INVALID_TIME');
    const at = new Date(Date.now() + 3_600_000);
    await seun.patch(`/notes/${n.id}`, { remindAt: at.toISOString() }).expect(200);
    const reminders = t.app.get(NoteRemindersService);
    expect(await reminders.run()).toBe(0);
    const later = new Date(at.getTime() + 1000);
    expect((await Promise.all([reminders.run(later), reminders.run(later)])).reduce((a, b) => a + b)).toBe(1);
    expect(await t.prisma.notification.count({ where: { userId: t.userId('seun'), link: `/notes/${n.id}` } })).toBe(1);
  });
});

it('bookmarks open only what is safe to open', async () => {
  const add = (url: string) => seun.post('/notes/bookmarks', { title: 'A place', url });
  for (const url of ['javascript:alert(1)', 'data:text/html,x', '//evil.example', 'just words']) expect((await add(url)).body.code).toBe('INVALID_LINK');
  expect((await add('example.com/help').expect(201)).body.items[0].url).toBe('https://example.com/help');
  const { items } = (await add('/projects').expect(201)).body;
  expect((await zainab.get('/notes/bookmarks').expect(200)).body.items).toEqual([]);
  await zainab.delete(`/notes/bookmarks/${items[0].id}`).expect(404);
  await seun.delete(`/notes/bookmarks/${items[0].id}`).expect(204);
});

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, type TestApp } from '../support/app.js';

type Caller = Awaited<ReturnType<TestApp['as']>>;
let t: TestApp;
let halima: Caller; // HR, looks after knowledge for the whole company
let chidi: Caller; // department head
let seun: Caller; // works in Chidi's department
let bola: Caller; // another company of the group, and project manager there
let eat: string;
let root: string;
let department: string;
beforeAll(async () => {
  t = await createTestApp();
  [halima, chidi, seun, bola] = await Promise.all([t.as('halima'), t.as('chidi', 'WORKSPACE'), t.as('seun', 'WORKSPACE'), t.as('bola', 'WORKSPACE')]);
  root = (await t.prisma.organisation.findFirstOrThrow({ where: { slug: 'spotless' } })).id;
  const team = await t.prisma.team.findFirstOrThrow({ where: { leadId: t.userId('amara') } });
  [eat, department] = [team.organisationId, team.departmentId];
});
afterAll(() => t.close());

const text = (...lines: string[]) => ({ type: 'doc', content: lines.map((l) => ({ type: 'paragraph', content: [{ type: 'text', text: l }] })) });
const newSpace = async (by: Caller, more: object = {}) => (await by.post('/knowledge/spaces', { name: 'Handbook', organisationId: root, ...more }).expect(201)).body;
const newPage = async (by: Caller, spaceId: string, title: string, more: object = {}) => (await by.post(`/knowledge/spaces/${spaceId}/pages`, { title, ...more }).expect(201)).body;
const write = async (by: Caller, p: { id: string; version: number }, ...lines: string[]) => (await by.patch(`/knowledge/pages/${p.id}`, { version: p.version, content: text(...lines) }).expect(200)).body;
const publish = async (by: Caller, p: { id: string; version: number }) => (await by.post(`/knowledge/pages/${p.id}/publish`, { version: p.version }).expect(200)).body;
const published = async (by: Caller, spaceId: string, title: string, line = 'Words', more: object = {}) => publish(by, await write(by, await newPage(by, spaceId, title, more), line));

describe('reading', () => {
  it('shows what was published, and a draft only to its writers', async () => {
    const space = await newSpace(halima);
    let page = await newPage(halima, space.id, 'Working from home', { template: 'policy', kind: 'POLICY' });
    expect(page.content.content[0]).toMatchObject({ type: 'heading', content: [{ text: 'In short' }] });
    await seun.get(`/knowledge/pages/${page.id}`).expect(404);
    page = await publish(halima, await write(halima, page, 'Two days a week'));
    expect((await seun.get(`/knowledge/pages/${page.id}`).expect(200)).body).toMatchObject({ title: 'Working from home', state: 'PUBLISHED', canWrite: false, hasChanges: false });
    // Rewritten, but not published: readers still see the first words, and nothing of the second.
    await write(halima, page, 'Secret plan');
    const seen = (await seun.get(`/knowledge/pages/${page.id}`).expect(200)).body;
    expect(JSON.stringify(seen)).toContain('Two days a week');
    expect(JSON.stringify(seen)).not.toContain('Secret plan');
    expect(seen.hasChanges).toBe(false);
    await seun.get(`/knowledge/pages/${page.id}?draft=true`).expect(403);
    expect((await halima.get(`/knowledge/pages/${page.id}?draft=true`).expect(200)).body).toMatchObject({ hasChanges: true, state: 'DRAFT' });
    expect((await seun.get('/knowledge/search?search=Secret%20plan').expect(200)).body.total).toBe(0);
    const [hit] = (await seun.get('/knowledge/search?search=two%20days').expect(200)).body.items;
    expect(hit).toMatchObject({ id: page.id, kind: 'POLICY', excerpt: 'Two days a week' });
  });

  it('keeps a space to the people of its place', async () => {
    const company = await newSpace(halima, { name: 'Eat only', organisationId: eat });
    const inside = await newSpace(chidi, { name: 'Department only', organisationId: eat, departmentId: department });
    const page = await published(chidi, inside.id, 'How we release');
    const names = async (who: Caller) => (await who.get('/knowledge/spaces?pageSize=100').expect(200)).body.items.map((s: any) => s.name);
    expect(await names(seun)).toEqual(expect.arrayContaining(['Eat only', 'Department only']));
    expect(await names(bola)).not.toEqual(expect.arrayContaining(['Eat only']));
    expect(await names(bola)).not.toEqual(expect.arrayContaining(['Department only']));
    for (const path of [`/knowledge/spaces/${company.id}`, `/knowledge/pages/${page.id}`, `/knowledge/pages/${page.id}/versions`, `/knowledge/pages/${page.id}/comments`]) await bola.get(path).expect(404);
    expect((await bola.get('/knowledge/search?search=release').expect(200)).body.items.map((h: any) => h.id)).not.toContain(page.id);
    // A department head decides for the department, not for the company.
    await chidi.post('/knowledge/spaces', { name: 'Everyone', organisationId: root }).expect(403);
    await seun.post('/knowledge/spaces', { name: 'Mine', organisationId: eat }).expect(403);
  });

  it('follows the people of a project', async () => {
    const project = await t.prisma.project.findFirstOrThrow({ where: { members: { some: { userId: t.userId('seun') }, none: { userId: t.userId('bola') } }, archivedAt: null }, include: { members: true } });
    const manager = project.members.find((m) => m.role === 'MANAGER')!;
    const space = await t.prisma.wikiSpace.create({ data: { name: 'Project papers', organisationId: project.organisationId, projectId: project.id } });
    expect((await seun.get(`/knowledge/spaces/${space.id}`).expect(200)).body).toMatchObject({ canWrite: true, canManage: manager.userId === t.userId('seun') });
    await bola.get(`/knowledge/spaces/${space.id}`).expect(404);
  });
});

describe('writing', () => {
  it('never overwrites what someone else wrote meanwhile', async () => {
    const page = await newPage(halima, (await newSpace(halima)).id, 'Together');
    await write(halima, page, 'First');
    expect((await halima.patch(`/knowledge/pages/${page.id}`, { version: page.version, content: text('Second') })).body.code).toBe('CHANGED_MEANWHILE');
    expect((await halima.post(`/knowledge/pages/${page.id}/publish`, { version: page.version })).body.code).toBe('CHANGED_MEANWHILE');
  });

  it('stores nothing that a browser could run', async () => {
    const page = await newPage(halima, (await newSpace(halima)).id, 'Links');
    const save = (content: object) => halima.patch(`/knowledge/pages/${page.id}`, { version: page.version, content });
    for (const node of [{ type: 'script' }, { type: 'constructor' }, { type: 'iframe', attrs: { src: 'https://x.example' } }, { type: 'picture', attrs: { fileId: 'https://x.example/a.png' } }]) expect((await save({ type: 'doc', content: [node] })).body.code).toBe('INVALID_CONTENT');
    const linked = (href: string) => ({ type: 'text', text: href, marks: [{ type: 'link', attrs: { href, onclick: 'x' } }, { type: 'evil' }] });
    const { body } = await save({ type: 'doc', content: [{ type: 'paragraph', attrs: { style: 'x' }, content: ['javascript:alert(1)', '//evil.example', '/projects', 'https://ok.example'].map(linked) }] });
    const [paragraph] = body.content.content;
    expect(paragraph.attrs).toBeUndefined();
    expect(paragraph.content.map((n: any) => n.marks)).toEqual([undefined, undefined, [{ type: 'link', attrs: { href: '/projects' } }], [{ type: 'link', attrs: { href: 'https://ok.example' } }]]);
  });

  it('goes through review where a space asks for it', async () => {
    const space = await newSpace(chidi, { name: 'Reviewed', organisationId: eat, departmentId: department, reviewed: true });
    await chidi.patch(`/knowledge/spaces/${space.id}`, { writerIds: [t.userId('seun')] }).expect(200);
    let page = await write(seun, await newPage(seun, space.id, 'Deploying'), 'Step one');
    await seun.post(`/knowledge/pages/${page.id}/publish`, { version: page.version }).expect(403);
    await seun.post(`/knowledge/pages/${page.id}/submit`).expect(200);
    expect(await t.prisma.notification.count({ where: { userId: t.userId('chidi'), topic: 'KNOWLEDGE', link: `/knowledge/${page.id}?draft=true` } })).toBe(1);
    expect((await chidi.get('/knowledge/waiting').expect(200)).body.items.map((p: any) => p.id)).toContain(page.id);
    expect((await seun.get('/knowledge/waiting').expect(200)).body.items).toEqual([]);
    await chidi.post(`/knowledge/pages/${page.id}/decline`, { note: 'Add step two' }).expect(200);
    page = (await seun.get(`/knowledge/pages/${page.id}?draft=true`).expect(200)).body;
    expect(page).toMatchObject({ state: 'DRAFT', reviewNote: 'Add step two' });
    page = await write(seun, page, 'Step one', 'Step two');
    await seun.post(`/knowledge/pages/${page.id}/submit`).expect(200);
    await publish(chidi, page);
    // Nor may a writer take away what is published.
    await seun.delete(`/knowledge/pages/${page.id}`).expect(403);
  });

  it('keeps every published version, and brings one back as a draft', async () => {
    const space = await newSpace(halima);
    let page = await published(halima, space.id, 'Opening hours', 'Nine to five');
    page = await publish(halima, await write(halima, page, 'Eight to four'));
    const versions = (await seun.get(`/knowledge/pages/${page.id}/versions`).expect(200)).body;
    expect(versions.items.map((v: any) => v.number)).toEqual([2, 1]);
    expect(JSON.stringify((await seun.get(`/knowledge/pages/${page.id}/versions/1`).expect(200)).body.content)).toContain('Nine to five');
    await seun.post(`/knowledge/pages/${page.id}/versions/1/restore`).expect(403);
    const draft = (await halima.post(`/knowledge/pages/${page.id}/versions/1/restore`).expect(200)).body;
    expect(JSON.stringify(draft.content)).toContain('Nine to five');
    expect(JSON.stringify((await seun.get(`/knowledge/pages/${page.id}`).expect(200)).body.content)).toContain('Eight to four');
  });
});

describe('the tree', () => {
  it('moves pages without circles, and hangs a page from the nearest one a reader can open', async () => {
    const space = await newSpace(halima);
    const a = await published(halima, space.id, 'A');
    const hidden = await newPage(halima, space.id, 'Hidden', { parentId: a.id });
    const c = await published(halima, space.id, 'C', 'Words', { parentId: hidden.id });
    const tree = async (who: Caller) => (await who.get(`/knowledge/spaces/${space.id}`).expect(200)).body.tree.map((p: any) => [p.title, p.parentId]);
    expect(await tree(halima)).toEqual([['A', null], ['Hidden', a.id], ['C', hidden.id]]);
    expect(await tree(seun)).toEqual([['A', null], ['C', a.id]]);
    expect((await seun.get(`/knowledge/pages/${c.id}`).expect(200)).body.above.map((p: any) => p.title)).toEqual(['A']);
    expect((await halima.post(`/knowledge/pages/${a.id}/move`, { parentId: c.id })).body.code).toBe('INVALID_PLACE');
    await halima.post(`/knowledge/pages/${c.id}/move`, { parentId: null, beforeId: a.id }).expect(200);
    expect(await tree(seun)).toEqual([['C', null], ['A', null]]);
    await seun.post(`/knowledge/pages/${c.id}/move`, { parentId: null }).expect(403);
  });

  it('puts a page aside with what lies beneath it, and brings it back', async () => {
    const space = await newSpace(halima);
    const a = await published(halima, space.id, 'A');
    const b = await published(halima, space.id, 'B', 'Words', { parentId: a.id });
    const after = (await halima.delete(`/knowledge/pages/${a.id}`).expect(200)).body;
    expect([after.tree.length, after.bin.length]).toEqual([0, 2]);
    await seun.get(`/knowledge/pages/${b.id}`).expect(404);
    await halima.post(`/knowledge/pages/${b.id}/restore`).expect(200);
    expect((await seun.get(`/knowledge/pages/${b.id}`).expect(200)).body.above).toEqual([]);
  });
});

it('comments are open to readers, and deleted by their author or whoever looks after the space', async () => {
  const page = await published(halima, (await newSpace(halima)).id, 'Lunch');
  const [comment] = (await seun.post(`/knowledge/pages/${page.id}/comments`, { body: 'Is there rice?' }).expect(201)).body.items;
  expect(await t.prisma.notification.count({ where: { userId: t.userId('halima'), topic: 'KNOWLEDGE', link: `/knowledge/${page.id}` } })).toBe(1);
  await bola.delete(`/knowledge/pages/${page.id}/comments/${comment.id}`).expect(403);
  await halima.delete(`/knowledge/pages/${page.id}/comments/${comment.id}`).expect(204);
});

it('tells nobody of a comment on a page they can no longer open', async () => {
  const project = await t.prisma.project.findFirstOrThrow({ where: { archivedAt: null, members: { some: { userId: t.userId('bola'), role: 'MANAGER' } } } });
  const seunId = t.userId('seun');
  const joined = { projectId: project.id, userId: seunId };
  await t.prisma.projectMember.upsert({ where: { projectId_userId: joined }, create: joined, update: {} });
  const page = await published(bola, (await newSpace(bola, { organisationId: undefined, projectId: project.id })).id, 'Drivers');
  await seun.post(`/knowledge/pages/${page.id}/comments`, { body: 'How many?' }).expect(201);
  const told = () => t.prisma.notification.count({ where: { userId: seunId, link: `/knowledge/${page.id}` } });
  await bola.post(`/knowledge/pages/${page.id}/comments`, { body: 'Forty.' }).expect(201);
  expect(await told()).toBe(1);
  await t.prisma.projectMember.delete({ where: { projectId_userId: joined } });
  await seun.get(`/knowledge/pages/${page.id}`).expect(404);
  await bola.post(`/knowledge/pages/${page.id}/comments`, { body: 'Fifty now.' }).expect(201);
  expect(await told()).toBe(1);
});

it('the files of a draft are seen by readers only once it is published', async () => {
  const space = await newSpace(halima);
  const page = await newPage(halima, space.id, 'Map');
  const file = await t.prisma.storedFile.create({ data: { id: crypto.randomUUID(), name: 'map.png', size: 10, mime: 'image/png', sha256: '0'.repeat(64), uploadedById: t.userId('halima') } });
  const shown = { type: 'doc', content: [{ type: 'picture', attrs: { fileId: file.id, alt: 'The way in' } }] };
  const saved = (await halima.patch(`/knowledge/pages/${page.id}`, { version: page.version, content: shown }).expect(200)).body;
  const listed = async (who: Caller) => (await who.get('/files?pageSize=100&search=map.png').expect(200)).body.items.map((f: any) => f.id);
  expect(await listed(halima)).toContain(file.id);
  expect(await listed(seun)).not.toContain(file.id);
  expect((await halima.delete(`/knowledge/pages/${page.id}/files/${file.id}`)).body.code).toBe('IN_USE');
  await publish(halima, saved);
  expect(await listed(seun)).toContain(file.id);
  expect((await seun.get(`/knowledge/pages/${page.id}`).expect(200)).body.files).toHaveLength(1);
});

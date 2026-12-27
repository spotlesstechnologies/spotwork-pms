import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addDays, today } from '../../src/common/company-day.js';
import { createTestApp, type TestApp } from '../support/app.js';

type Caller = Awaited<ReturnType<TestApp['as']>>;
let t: TestApp;
let ceo: Caller;
let chidi: Caller; // manages EAT
let seun: Caller; // member of EAT
let bola: Caller; // manages RIDE, outside EAT
let eat: string;
let ride: string;
let keys = 0;

beforeAll(async () => {
  t = await createTestApp();
  [ceo, chidi, seun, bola] = await Promise.all([t.as('adaeze'), t.as('chidi'), t.as('seun'), t.as('bola')]);
  eat = t.seed.projects.get('EAT')!;
  ride = t.seed.projects.get('RIDE')!;
});
afterAll(() => t.close());

const day = (offset: number) => addDays(today(), offset).toISOString().slice(0, 10);

async function setUp() {
  const { body: p } = await ceo.post('/projects', { organisationId: t.seed.organisations.get('spot-os'), key: `MT${++keys}`, name: `Many ${keys}` }).expect(201);
  const root = `/projects/${p.id}`;
  return {
    id: p.id as string,
    root,
    status: (name: string) => p.statuses.find((s: any) => s.name === name).id as string,
    task: async (title: string, body: object = {}) => (await ceo.post(`${root}/tasks`, { title, ...body }).expect(201)).body,
    get: async (id: string) => (await ceo.get(`/tasks/${id}`).expect(200)).body,
  };
}
const bulk = async (who: Caller, body: object) => (await who.post('/tasks/bulk', body).expect(200)).body;

describe('changing many tasks', () => {
  it('changes each by the usual rules, and says which were left and why', async () => {
    const p = await setUp();
    const main = await p.task('Main');
    const part = await p.task('Part', { parentId: main.id });
    const other = await p.task('Other');
    expect(await bulk(ceo, { ids: [main.id, part.id, other.id], priority: 'URGENT', dueDate: day(3) })).toEqual({ changed: 3, left: [] });
    expect(await p.get(part.id)).toMatchObject({ priority: 'URGENT', activity: expect.arrayContaining([expect.objectContaining({ field: 'priority', to: 'URGENT' })]) });

    const { body: withLabel } = await ceo.post(`${p.root}/labels`, { name: 'Web', colour: 'BLUE' }).expect(201);
    const labelId = withLabel.labels.find((l: any) => l.name === 'Web').id;
    expect(await bulk(ceo, { ids: [main.id, other.id], addLabelId: labelId })).toMatchObject({ changed: 2 });
    expect(await bulk(ceo, { ids: [main.id], addLabelId: labelId })).toMatchObject({ changed: 1 });
    expect((await p.get(main.id)).labels).toHaveLength(1);

    // The workflow does not go straight from To Do to Completed.
    const refused = await bulk(ceo, { ids: [other.id], statusId: p.status('Completed'), priority: 'LOW' });
    expect(refused).toEqual({ changed: 0, left: [{ ref: other.ref, reason: expect.stringContaining('workflow') }] });
    expect(await p.get(other.id)).toMatchObject({ priority: 'URGENT', status: { name: 'To Do' } });
  });

  it('finishes subtasks before their main task, whatever the order given', async () => {
    const p = await setUp();
    const main = await p.task('Main');
    const part = await p.task('Part', { parentId: main.id });
    for (const name of ['In Progress', 'Testing', 'Approved']) expect(await bulk(ceo, { ids: [main.id, part.id], statusId: p.status(name) })).toEqual({ changed: 2, left: [] });
    expect(await bulk(ceo, { ids: [main.id, part.id], statusId: p.status('Completed') })).toEqual({ changed: 2, left: [] });
  });

  it('leaves what the caller may not change, and does not name what they cannot see', async () => {
    const [mine] = (await seun.get(`/tasks?projectId=${eat}`).expect(200)).body.items;
    const [theirs] = (await bola.get(`/tasks?projectId=${ride}`).expect(200)).body.items;
    expect(await bulk(seun, { ids: [mine.id, theirs.id], priority: 'HIGH' })).toEqual({ changed: 1, left: [{ ref: null, reason: 'That task was not found.' }] });
    expect((await bola.get(`/tasks/${theirs.id}`)).body.priority).toBe(theirs.priority);
    await chidi.post(`/projects/${eat}/members`, { userId: t.userId('grace'), role: 'VIEWER' }).expect(200);
    const grace = await t.as('grace');
    expect(await bulk(grace, { ids: [mine.id], priority: 'LOW' })).toEqual({ changed: 0, left: [{ ref: mine.ref, reason: expect.any(String) }] });
  });

  it('needs something to change', async () => {
    const p = await setUp();
    const task = await p.task('Alone');
    await ceo.post('/tasks/bulk', { ids: [task.id] }).expect(400);
    await ceo.post('/tasks/bulk', { ids: [], priority: 'LOW' }).expect(400);
  });
});

describe('copying a task', () => {
  it('starts afresh with the same content', async () => {
    const p = await setUp();
    const from = await p.task('Prepare the launch', { description: 'All of it', points: 5, assigneeIds: [t.userId('adaeze')], dueDate: day(9) });
    await p.task('Book the hall', { parentId: from.id });
    await ceo.post(`/tasks/${from.id}/checklist`, { text: 'Ask first' }).expect(201);
    await ceo.post(`/tasks/${from.id}/comments`, { body: 'Not to be copied' }).expect(201);
    await ceo.post(`/tasks/${from.id}/move`, { statusId: p.status('In Progress') }).expect(200);
    const { body: copy } = await ceo.post(`/tasks/${from.id}/copy`, { title: 'Prepare the second launch', subtasks: true, assignees: true }).expect(201);
    expect(copy).toMatchObject({
      title: 'Prepare the second launch', description: 'All of it', points: 5, status: { name: 'To Do' }, comments: [],
      assignees: [{ id: t.userId('adaeze') }], subtasks: [{ title: 'Book the hall' }], checklist: [{ text: 'Ask first', done: false }],
    });
    expect(copy.ref).not.toBe(from.ref);
    const { body: bare } = await ceo.post(`/tasks/${from.id}/copy`, { title: 'Bare', subtasks: false, assignees: false }).expect(201);
    expect(bare).toMatchObject({ assignees: [], subtasks: [] });
  });

  it('is for people who work on the project', async () => {
    const [task] = (await seun.get(`/tasks?projectId=${eat}`).expect(200)).body.items;
    const body = { title: 'Mine now', subtasks: false, assignees: false };
    await bola.post(`/tasks/${task.id}/copy`, body).expect(404);
    await seun.post(`/tasks/${task.id}/copy`, body).expect(201);
  });
});

describe('order and groups', () => {
  it('sorts and keeps groups together', async () => {
    const p = await setUp();
    await p.task('Beta', { priority: 'LOW', dueDate: day(1) });
    await p.task('Alpha', { priority: 'URGENT', dueDate: day(5) });
    await p.task('Gamma', { priority: 'LOW' });
    const titles = async (query: string) => (await ceo.get(`/tasks?projectId=${p.id}&${query}`).expect(200)).body.items.map((x: any) => x.title);
    expect(await titles('')).toEqual(['Beta', 'Alpha', 'Gamma']);
    expect(await titles('sort=TITLE')).toEqual(['Alpha', 'Beta', 'Gamma']);
    expect(await titles('sort=NEWEST')).toEqual(['Gamma', 'Alpha', 'Beta']);
    expect(await titles('sort=NEWEST&group=PRIORITY')).toEqual(['Alpha', 'Gamma', 'Beta']);
    await ceo.get('/tasks?sort=ANYHOW').expect(400);
  });
});

describe('saved views', () => {
  it('belong to one person', async () => {
    const settings = { list: 'mine', state: 'OVERDUE', sort: 'PRIORITY' };
    const { body: view } = await seun.post('/tasks/views', { name: 'Late first', settings }).expect(201);
    expect(view).toMatchObject({ name: 'Late first', projectId: null, settings });
    await seun.post('/tasks/views', { name: 'late FIRST', settings }).expect(409);
    await seun.post('/tasks/views', { name: 'Odd', settings: { state: 'NEVER' } }).expect(400);
    await seun.post('/tasks/views', { name: 'Odd', settings: { password: 'x' } }).expect(400);
    await seun.post('/tasks/views', { name: 'Elsewhere', projectId: ride, settings }).expect(404);
    expect((await seun.get('/tasks/views').expect(200)).body).toMatchObject({ total: 1, items: [{ id: view.id }] });
    expect((await chidi.get('/tasks/views').expect(200)).body.total).toBe(0);
    await chidi.patch(`/tasks/views/${view.id}`, { name: 'Taken' }).expect(404);
    await chidi.delete(`/tasks/views/${view.id}`).expect(404);
    expect((await seun.patch(`/tasks/views/${view.id}`, { settings: { state: 'OPEN' } }).expect(200)).body.settings).toEqual({ state: 'OPEN' });
    await seun.delete(`/tasks/views/${view.id}`).expect(204);
  });
});

describe('project updates', () => {
  it('are written by managers, read by the project, and set its health', async () => {
    const root = `/projects/${eat}/updates`;
    await seun.post(root, { health: 'OFF_TRACK', body: 'No' }).expect(403);
    await bola.get(root).expect(404);
    const { body: posted } = await chidi.post(root, { health: 'OFF_TRACK', body: 'The payment partner is late.' }).expect(201);
    expect(posted).toMatchObject({ health: 'OFF_TRACK', author: { firstName: 'Chidi' } });
    expect((await seun.get(root).expect(200)).body).toMatchObject({ total: 1, items: [{ id: posted.id }] });
    expect((await seun.get(`/projects/${eat}`).expect(200)).body.health).toBe('OFF_TRACK');
    expect((await seun.get('/notifications').expect(200)).body.items[0].title).toContain('off track');
    expect(await t.prisma.auditLog.count({ where: { action: 'project.status_reported', resourceId: eat } })).toBe(1);
  });
});

describe('workload', () => {
  it('divides shared tasks, and includes people with nothing to do', async () => {
    const p = await setUp();
    for (const name of ['yetunde', 'musa']) await ceo.post(`${p.root}/members`, { userId: t.userId(name), role: 'MEMBER' }).expect(200);
    await p.task('Shared', { estimateHours: 8, dueDate: day(2), assigneeIds: [t.userId('adaeze'), t.userId('yetunde')] });
    await p.task('Late', { dueDate: day(-1), assigneeIds: [t.userId('yetunde')] });
    const { items } = (await ceo.get(`/projects/workload?projectId=${p.id}`).expect(200)).body;
    const of = (name: string) => items.find((i: any) => i.person.id === t.userId(name));
    expect(of('yetunde')).toMatchObject({ openTasks: 2, overdueTasks: 1, dueThisWeek: 1, hours: 4, withoutEstimate: 1, projects: 1 });
    expect(of('adaeze')).toMatchObject({ openTasks: 1, hours: 4 });
    expect(of('musa')).toMatchObject({ openTasks: 0, hours: 0 });
  });

  it('covers only projects the caller can see', async () => {
    const names = (await bola.get('/projects/workload').expect(200)).body.items.map((i: any) => i.person.firstName);
    expect(names).toContain('Bola');
    expect(names).not.toContain('Zainab');
  });
});

describe('the files of a project', () => {
  it('are those of its tasks', async () => {
    const { body: file } = await seun.upload('notes.txt', 'Hello').expect(201);
    const [task] = (await seun.get(`/tasks?projectId=${eat}`)).body.items;
    await seun.post(`/tasks/${task.id}/files`, { fileIds: [file.id] }).expect(201);
    expect((await chidi.get(`/files?projectId=${eat}`).expect(200)).body.items.map((f: any) => f.id)).toContain(file.id);
    expect((await ceo.get(`/files?projectId=${ride}`).expect(200)).body.items.map((f: any) => f.id)).not.toContain(file.id);
    expect((await bola.get(`/files?projectId=${eat}`).expect(200)).body.total).toBe(0);
  });
});

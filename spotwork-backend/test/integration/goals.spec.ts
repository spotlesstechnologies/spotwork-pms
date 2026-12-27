import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addDays, today } from '../../src/common/company-day.js';
import { RecurringService } from '../../src/projects/recurring.service.js';
import { createTestApp, type TestApp } from '../support/app.js';

type Caller = Awaited<ReturnType<TestApp['as']>>;
let t: TestApp;
let chidi: Caller; // manages EAT, and creates projects in SpotEat
let seun: Caller; // member of EAT
let bola: Caller; // manages RIDE, outside EAT
let ceo: Caller;
let eat: string;

beforeAll(async () => {
  t = await createTestApp();
  [chidi, seun, bola, ceo] = await Promise.all([t.as('chidi'), t.as('seun'), t.as('bola'), t.as('adaeze')]);
  eat = t.seed.projects.get('EAT')!;
});
afterAll(() => t.close());

const day = (offset: number) => addDays(today(), offset).toISOString().slice(0, 10);
const newTask = async (body: object) => (await chidi.post(`/projects/${eat}/tasks`, body).expect(201)).body;
const project = async (id = eat) => (await chidi.get(`/projects/${id}`).expect(200)).body;
/** Through every status the default workflow asks for. */
async function finish(task: { id: string }) {
  for (const name of ['In Progress', 'Completed']) {
    const { moves } = (await chidi.get(`/tasks/${task.id}`)).body;
    await chidi.post(`/tasks/${task.id}/move`, { statusId: moves.find((m: any) => m.name === name).id }).expect(200);
  }
}
let keys = 0;
const newProject = async (body: object = {}) => {
  const { id: departmentId, organisationId } = await t.prisma.department.findFirstOrThrow({ where: { name: 'Engineering', organisationId: t.seed.organisations.get('spoteat') } });
  return chidi.post('/projects', { name: 'Another', key: `GO${++keys}`, organisationId, departmentId, ...body }).expect(201);
};

describe('epics', () => {
  it('gather main tasks, and their subtasks follow', async () => {
    const { epics } = (await chidi.post(`/projects/${eat}/epics`, { name: 'Faster checkout', description: 'Under a minute.' }).expect(201)).body;
    const epic = epics.find((e: any) => e.name === 'Faster checkout');
    const main = await newTask({ title: 'Fewer screens', epicId: epic.id });
    const sub = await newTask({ title: 'Merge two of them', parentId: main.id });
    expect(sub.epic).toEqual({ id: epic.id, name: 'Faster checkout' });
    expect((await newTask({ title: 'Elsewhere' })).epic).toBeNull();

    const listed = (await seun.get(`/tasks?epicId=${epic.id}`)).body.items.map((x: any) => x.title).sort();
    expect(listed).toEqual(['Fewer screens', 'Merge two of them']);
    expect((await project()).epics.find((e: any) => e.id === epic.id)).toMatchObject({ openTasks: 1, doneTasks: 0 });

    const refused = await chidi.patch(`/tasks/${sub.id}`, { epicId: epic.id }).expect(400);
    expect(refused.body.code).toBe('SUBTASK');
    await chidi.post(`/projects/${eat}/tasks`, { title: 'No', epicId: t.userId('chidi') }).expect(400);

    await chidi.patch(`/projects/${eat}/epics/${epic.id}`, { completed: true, name: 'Quick checkout' }).expect(200);
    expect((await project()).epics.find((e: any) => e.id === epic.id)).toMatchObject({ name: 'Quick checkout', completedAt: expect.any(String) });
    await chidi.delete(`/projects/${eat}/epics/${epic.id}`).expect(204);
    const after = (await chidi.get(`/tasks/${main.id}`)).body;
    expect(after.epic).toBeNull();
  });

  it('are run by managers, and hidden from outsiders', async () => {
    await seun.post(`/projects/${eat}/epics`, { name: 'Mine' }).expect(403);
    await bola.post(`/projects/${eat}/epics`, { name: 'Mine' }).expect(404);
    await chidi.post(`/projects/${eat}/epics`, { name: 'Payments' }).expect(201);
    expect((await chidi.post(`/projects/${eat}/epics`, { name: 'PAYMENTS' }).expect(409)).body.code).toBe('ALREADY_EXISTS');
    await chidi.post(`/projects/${eat}/releases`, { name: 'Payments' }).expect(201);
  });
});

describe('releases', () => {
  it('go out with what is finished, and never change afterwards', async () => {
    await chidi.post(`/projects/${eat}/releases`, { name: '1.0', targetDate: day(-1) }).expect(201);
    const { releases } = (await chidi.post(`/projects/${eat}/releases`, { name: '1.1' }).expect(201)).body;
    const [one, next] = ['1.0', '1.1'].map((name) => releases.find((r: any) => r.name === name));
    expect([one.overdue, next.overdue]).toEqual([true, false]);
    const ready = await newTask({ title: 'Ready', releaseId: one.id });
    const late = await newTask({ title: 'Late', releaseId: one.id });
    const publish = (body: object, status: number, who = chidi) => who.post(`/projects/${eat}/releases/${one.id}/publish`, body).expect(status);

    expect((await publish({}, 409)).body.code).toBe('EMPTY_RELEASE');
    await finish(ready);
    await publish({}, 403, seun);
    await publish({ moveToReleaseId: one.id }, 400);
    const out = (await publish({ moveToReleaseId: next.id }, 200)).body.releases;
    expect(out.find((r: any) => r.id === one.id)).toMatchObject({ releasedAt: expect.any(String), overdue: false, openTasks: 0, doneTasks: 1 });
    // Those to come are listed before those that are out.
    expect(out.at(-1).id).toBe(one.id);
    const moved = (await chidi.get(`/tasks/${late.id}`)).body;
    expect(moved.release.name).toBe('1.1');
    expect(moved.activity[0]).toMatchObject({ field: 'release', from: '1.0', to: '1.1' });

    for (const [method, path, body] of [
      ['patch', `/projects/${eat}/releases/${one.id}`, { name: '1.0.1' }],
      ['delete', `/projects/${eat}/releases/${one.id}`, undefined],
      ['post', `/projects/${eat}/releases/${one.id}/publish`, {}],
      ['patch', `/tasks/${ready.id}`, { releaseId: null }],
      ['patch', `/tasks/${ready.id}`, { releaseId: next.id }],
    ] as const) {
      expect((await chidi[method](path, body).expect(409)).body.code, path).toBe('RELEASED');
    }
    expect((await chidi.patch(`/tasks/${late.id}`, { releaseId: one.id }).expect(400)).body.code).toBe('INVALID_RELEASE');
    // Editing the task otherwise still works, with the release sent back unchanged.
    await chidi.patch(`/tasks/${ready.id}`, { title: 'Ready then', releaseId: one.id }).expect(200);
    await chidi.patch(`/projects/${eat}/releases/${one.id}`, { notes: 'Saved addresses.' }).expect(200);

    await chidi.delete(`/projects/${eat}/releases/${next.id}`).expect(204);
    expect((await chidi.get(`/tasks/${late.id}`)).body.release).toBeNull();
  });
});

describe('watching', () => {
  it('is each person’s own list, and ends with their access', async () => {
    const task = await newTask({ title: 'Worth following' });
    const watched = async (who: Caller) => (await who.get('/tasks?watching=true').expect(200)).body.items.map((x: any) => x.ref);
    await Promise.all([1, 2].map(() => seun.post(`/tasks/${task.id}/watch`).expect(200)));
    const body = (await ceo.post(`/tasks/${task.id}/watch`).expect(200)).body;
    expect(body.watchers.map((w: any) => w.firstName).sort()).toEqual(['Adaeze', 'Seun']);
    expect(body.watching).toBe(true);
    expect((await chidi.get(`/tasks/${task.id}`)).body.watching).toBe(false);
    expect(await watched(seun)).toContain(task.ref);
    expect(await watched(chidi)).toEqual([]);
    await bola.post(`/tasks/${task.id}/watch`).expect(404);

    await ceo.delete(`/tasks/${task.id}/watch`).expect(204);
    expect(await watched(ceo)).toEqual([]);
    await chidi.delete(`/projects/${eat}/members/${t.userId('grace')}`);
    await chidi.delete(`/projects/${eat}/members/${t.userId('seun')}`).expect(204);
    expect((await chidi.get(`/tasks/${task.id}`)).body.watchers).toEqual([]);
    expect(await watched(seun)).toEqual([]);
    await chidi.post(`/projects/${eat}/members`, { userId: t.userId('seun'), role: 'MEMBER' }).expect(200);
  });
});

describe('repeating tasks', () => {
  const run = () => t.app.get(RecurringService).run();
  const list = async () => (await seun.get(`/projects/${eat}/recurring-tasks`).expect(200)).body.items;
  const rule = async (title: string) => (await list()).find((r: any) => r.title === title);
  const made = (title: string) => t.prisma.task.findMany({ where: { projectId: eat, title }, orderBy: { number: 'asc' } });
  const create = (body: object) => chidi.post(`/projects/${eat}/recurring-tasks`, { frequency: 'WEEKLY', startDate: day(0), ...body });
  /** As though time had passed. */
  const age = (title: string, by: number) =>
    t.prisma.$executeRaw`UPDATE "RecurringTask" SET "startDate" = "startDate" - ${by}::int, "nextDate" = "nextDate" - ${by}::int, "lastDate" = "lastDate" - ${by}::int WHERE "title" = ${title}`;

  it('create one task on the day, however many servers look', async () => {
    await create({ title: 'Check the alerts', assigneeIds: [t.userId('seun')], dueInDays: 1, priority: 'HIGH' }).expect(201);
    const [first, ...none] = await made('Check the alerts');
    expect(none).toEqual([]);
    expect(first).toMatchObject({ priority: 'HIGH', startDate: today(), dueDate: addDays(today(), 1) });
    const seen = (await seun.get(`/tasks/${first!.id}`)).body;
    expect(seen).toMatchObject({ repeats: true, creator: { firstName: 'Chidi' }, assignees: [{ firstName: 'Seun' }] });
    expect(seen.activity).toMatchObject([{ field: 'recurring', actor: null }]);
    expect((await rule('Check the alerts')).nextDate).toContain(day(7));
    await run();
    expect(await made('Check the alerts')).toHaveLength(1);

    // Three weeks later, after the server was off for a while.
    await age('Check the alerts', 21);
    await Promise.all([run(), run(), run()]);
    const all = await made('Check the alerts');
    expect(all.map((x) => x.startDate)).toEqual([today(), today()]);
    expect(new Set(all.map((x) => x.number)).size).toBe(2);
  });

  it('can be paused, moved and ended without a pile of tasks', async () => {
    const title = 'Water the plants';
    await create({ title, startDate: day(1), endDate: day(8) }).expect(201);
    const { id } = await rule(title);
    const change = (body: object) => chidi.patch(`/projects/${eat}/recurring-tasks/${id}`, body).expect(200);
    await change({ paused: true });
    await age(title, 1);
    await run();
    expect(await made(title)).toHaveLength(0);
    // Its first day is today again, and today counts.
    await change({ paused: false });
    expect(await made(title)).toHaveLength(1);
    // A new pattern never adds a second task for today.
    await change({ frequency: 'DAILY' });
    await change({ title: 'Water the plants twice' });
    expect(await made(title)).toHaveLength(1);
    expect((await rule('Water the plants twice')).nextDate).toContain(day(1));
    await change({ endDate: day(0) });
    expect((await rule('Water the plants twice')).nextDate).toBeNull();
    await chidi.delete(`/projects/${eat}/recurring-tasks/${id}`).expect(204);
    expect((await made(title))[0]!.recurringId).toBeNull();
  });

  it('wait while the project is on hold, and leave out people who have gone', async () => {
    const title = 'Send the summary';
    await create({ title, startDate: day(1), assigneeIds: [t.userId('zainab'), t.userId('kelechi')] }).expect(201);
    await age(title, 1);
    await chidi.patch(`/projects/${eat}`, { status: 'ON_HOLD' }).expect(200);
    await run();
    expect(await made(title)).toHaveLength(0);
    await chidi.patch(`/projects/${eat}`, { status: 'ACTIVE' }).expect(200);
    await t.prisma.user.update({ where: { id: t.userId('zainab') }, data: { status: 'SUSPENDED' } });
    await chidi.post(`/projects/${eat}/members`, { userId: t.userId('kelechi'), role: 'VIEWER' }).expect(200);
    await run();
    const [task] = await made(title);
    expect((await chidi.get(`/tasks/${task!.id}`)).body.assignees).toEqual([]);
    await t.prisma.user.update({ where: { id: t.userId('zainab') }, data: { status: 'ACTIVE' } });
  });

  it('are set up by managers, with sensible days', async () => {
    await seun.post(`/projects/${eat}/recurring-tasks`, { title: 'No', frequency: 'DAILY', startDate: day(0) }).expect(403);
    await bola.get(`/projects/${eat}/recurring-tasks`).expect(404);
    await create({ title: 'Yesterday', startDate: day(-1) }).expect(400);
    await create({ title: 'Backwards', startDate: day(3), endDate: day(2) }).expect(400);
    await create({ title: 'Odd', frequency: 'WEEKDAYS', every: 2 }).expect(400);
    await create({ title: 'Stranger', assigneeIds: [t.userId('bola')] }).expect(400);
  });
});

describe('templates', () => {
  it('start a project with the shape of another, and none of its people or history', async () => {
    const source = (await newProject({ name: 'Launch', startDate: day(-30), dueDate: day(10) })).body;
    const at = `/projects/${source.id}`;
    const tasks = `${at}/tasks`;
    const label = (await chidi.post(`${at}/labels`, { name: 'Legal', colour: 'RED' }).expect(201)).body.labels[0];
    const milestone = (await chidi.post(`${at}/milestones`, { name: 'Open day', dueDate: day(-10) }).expect(201)).body.milestones[0];
    const epic = (await chidi.post(`${at}/epics`, { name: 'Be ready' }).expect(201)).body.epics[0];
    const send = async (body: object) => (await chidi.post(tasks, body).expect(201)).body;
    const permit = await send({ title: 'Get the permit', dueDate: day(-20), labelIds: [label.id], milestoneId: milestone.id, epicId: epic.id, points: 3, assigneeIds: [t.userId('chidi')] });
    const open = await send({ title: 'Open the doors' });
    const form = await send({ title: 'Fill the form', parentId: permit.id });
    const dropped = await send({ title: 'Hire a band' });
    await send({ title: 'Choose the songs', parentId: dropped.id });
    await chidi.post(`/tasks/${open.id}/blockers`, { ref: permit.ref }).expect(201);
    await chidi.post(`/tasks/${permit.id}/checklist`, { text: 'Two photos' }).expect(201);
    await chidi.post(`/tasks/${permit.id}/comments`, { body: 'Private words' }).expect(201);
    await finish(form);
    const cancel = (await chidi.get(`/tasks/${dropped.id}`)).body.moves.find((m: any) => m.name === 'Cancelled');
    await chidi.post(`/tasks/${dropped.id}/move`, { statusId: cancel.id }).expect(200);

    await chidi.post(`${at}/template`, { name: 'Opening a place', includeTasks: true }).expect(204);
    await chidi.post(`${at}/template`, { name: 'opening a PLACE', includeTasks: true }).expect(409);
    const [template] = (await chidi.get('/project-templates').expect(200)).body;
    expect(template).toMatchObject({ name: 'Opening a place', taskCount: 3, milestoneCount: 1, canDelete: true, organisation: { name: 'SpotEat' } });
    expect(JSON.stringify(await t.prisma.projectTemplate.findFirst())).not.toMatch(/Private words|Hire a band|Choose the songs|Chidi/);

    const copy = (await newProject({ name: 'Second place', startDate: day(100), templateId: template.id })).body;
    expect(copy).toMatchObject({ labels: [{ name: 'Legal' }], epics: [{ name: 'Be ready', openTasks: 1 }], openTasks: 3, doneTasks: 0 });
    expect(copy.milestones[0].dueDate).toContain(day(120));
    expect(copy.members).toHaveLength(1);
    expect(copy.statuses.map((s: any) => [s.name, s.nextIds.length])).toEqual(source.statuses.map((s: any) => [s.name, s.nextIds.length]));
    const get = async (n: number) => (await chidi.get(`/tasks/${copy.key}-${n}`).expect(200)).body;
    expect(await get(1)).toMatchObject({
      title: 'Get the permit', points: 3, assignees: [], comments: [], checklist: [{ text: 'Two photos', done: false }],
      labels: [{ name: 'Legal' }], milestone: { name: 'Open day' }, epic: { name: 'Be ready' }, status: { category: 'TODO' }, subtasks: [{ title: 'Fill the form' }],
    });
    expect((await get(1)).dueDate).toContain(day(110));
    expect((await get(2)).blockedBy).toMatchObject([{ ref: `${copy.key}-1` }]);
    // The next task carries on from there.
    expect((await chidi.post(`/projects/${copy.id}/tasks`, { title: 'One more' }).expect(201)).body.ref).toBe(`${copy.key}-4`);
  });

  it('can leave the tasks out', async () => {
    await chidi.post(`/projects/${eat}/template`, { name: 'Shape only', includeTasks: false }).expect(204);
    const { id } = (await chidi.get('/project-templates')).body.find((x: any) => x.name === 'Shape only');
    const copy = (await newProject({ templateId: id })).body;
    expect(copy.openTasks + copy.doneTasks).toBe(0);
    expect(copy.milestones.length).toBeGreaterThan(0);
    expect((await chidi.post(`/projects/${copy.id}/tasks`, { title: 'First' }).expect(201)).body.ref).toBe(`${copy.key}-1`);
  });

  it('stay inside their organisation', async () => {
    const [template] = (await chidi.get('/project-templates')).body;
    expect((await bola.get('/project-templates').expect(200)).body).toEqual([]);
    await bola.delete(`/project-templates/${template.id}`).expect(404);
    const organisationId = t.seed.organisations.get('spotride');
    const stolen = await bola.post('/projects', { name: 'Stolen', key: 'STEAL', organisationId, templateId: template.id });
    expect(stolen.body.code).toBe('INVALID_TEMPLATE');
    await seun.get('/project-templates').expect(403);
    await seun.post(`/projects/${eat}/template`, { name: 'Mine', includeTasks: true }).expect(403);
    await bola.post(`/projects/${eat}/template`, { name: 'Mine', includeTasks: true }).expect(404);
    expect((await ceo.get('/project-templates')).body.length).toBeGreaterThan(1);
    await chidi.delete(`/project-templates/${template.id}`).expect(204);
    expect(await t.prisma.auditLog.count({ where: { action: 'project.template_deleted', resourceId: template.id } })).toBe(1);
  });
});

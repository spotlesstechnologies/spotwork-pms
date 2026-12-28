import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addDays, today } from '../../src/common/company-day.js';
import { createTestApp, type TestApp } from '../support/app.js';

type Caller = Awaited<ReturnType<TestApp['as']>>;
let t: TestApp;
let seun: Caller; // reports to Amara
let amara: Caller; // a team lead, and a line manager without any role over people
let zainab: Caller; // a colleague
let chidi: Caller; // department head
let halima: Caller; // HR
let ceo: Caller;
let place: { organisationId: string; departmentId: string; teamId: string };
beforeAll(async () => {
  t = await createTestApp();
  [seun, amara, zainab, chidi, halima, ceo] = await Promise.all([t.as('seun', 'WORKSPACE'), t.as('amara', 'WORKSPACE'), t.as('zainab', 'WORKSPACE'), t.as('chidi', 'WORKSPACE'), t.as('halima'), t.as('adaeze')]);
  const team = await t.prisma.team.findFirstOrThrow({ where: { leadId: t.userId('amara') } });
  place = { organisationId: team.organisationId, departmentId: team.departmentId, teamId: team.id };
});
afterAll(() => t.close());

const iso = (d: Date) => d.toISOString().slice(0, 10);
const dates = () => ({ startDate: iso(addDays(today(), -49)), endDate: iso(addDays(today(), 50)) });
const result = (more: object = {}) => ({ name: 'Tests written', unit: 'tests', start: 0, target: 10, ...more });
const goal = (more: object = {}) => ({ level: 'PERSON', personId: t.userId('seun'), title: 'Write more tests', ...dates(), keyResults: [result()], ...more });
const set = async (who: Caller, more: object = {}) => (await who.post('/objectives', goal(more)).expect(201)).body;
const titles = async (who: Caller, view: string) => (await who.get(`/objectives?view=${view}&pageSize=100`).expect(200)).body.items.map((o: any) => o.title);

describe('goals', () => {
  it('of a person are seen by them, their manager and HR, and by nobody else', async () => {
    const { id } = await set(seun, { title: 'Private goal' });
    expect(await titles(seun, 'MINE')).toContain('Private goal');
    expect(await titles(amara, 'PEOPLE')).toContain('Private goal');
    expect(await titles(halima, 'PEOPLE')).toContain('Private goal');
    for (const view of ['MINE', 'COMPANY', 'PEOPLE']) expect(await titles(zainab, view)).not.toContain('Private goal');
    await zainab.get(`/objectives/${id}`).expect(404);
    await chidi.get(`/objectives/${id}`).expect(404);
    await halima.patch(`/objectives/${id}`, { title: 'Changed' }).expect(403);
    await zainab.post('/objectives', goal()).expect(403);
  });

  it('of a place are open to everyone there, and set by whoever leads it', async () => {
    const team = { level: 'TEAM', personId: undefined, ...place, title: 'Team goal' };
    await set(amara, team);
    expect(await titles(seun, 'COMPANY')).toContain('Team goal');
    await seun.post('/objectives', goal(team)).expect(403);
    await amara.post('/objectives', goal({ ...team, level: 'DEPARTMENT', teamId: undefined })).expect(403);
    await set(chidi, { ...team, level: 'DEPARTMENT', teamId: undefined, title: 'Department goal' });
    await chidi.post('/objectives', goal({ ...team, level: 'COMPANY' })).expect(403);
    await set(ceo, { ...team, level: 'COMPANY', title: 'Company goal' });
    // Those of a department include its teams.
    const inDepartment = async (who: Caller) => (await who.get(`/objectives?view=COMPANY&departmentId=${place.departmentId}&pageSize=100`).expect(200)).body.items;
    const names = (await inDepartment(ceo)).map((o: any) => o.title);
    expect(names).toEqual(expect.arrayContaining(['Team goal', 'Department goal']));
    expect(names).not.toContain('Company goal');
    // Whoever may say how far it came is told so in the list.
    const teamGoal = async (who: Caller) => (await inDepartment(who)).find((o: any) => o.title === 'Team goal');
    expect(await teamGoal(amara)).toMatchObject({ canCheckIn: true });
    expect(await teamGoal(seun)).toMatchObject({ canCheckIn: false });
    const places = async (who: Caller) => (await who.get('/objectives/places').expect(200)).body.items;
    expect((await places(seun)).map((p: any) => p.name)).toEqual(['Me']);
    expect((await places(amara)).map((p: any) => p.level)).toContain('TEAM');
    expect((await places(ceo)).map((p: any) => p.level)).toContain('COMPANY');
  });

  it('move with each update, compared with the time that has passed', async () => {
    const o = await set(seun, { keyResults: [result(), result({ name: 'Errors a week', unit: 'errors', start: 20, target: 10 })] });
    expect(o).toMatchObject({ progress: 0, pace: 'BEHIND' }); // half of the time is over
    const [tests, errors] = o.keyResults;
    await seun.post(`/objectives/${o.id}/check-ins`, { keyResultId: tests.id, value: 6, note: 'Going well' }).expect(201);
    const now = (await amara.post(`/objectives/${o.id}/check-ins`, { keyResultId: errors.id, value: 16 }).expect(201)).body;
    expect(now.keyResults.map((k: any) => k.progress)).toEqual([60, 40]); // fewer errors is better
    expect(now).toMatchObject({ progress: 50, pace: 'ON_TRACK' });
    expect(now.checkIns.map((c: any) => [c.author.firstName, c.value, c.note])).toEqual([['Amara', 16, ''], ['Seun', 6, 'Going well']]);
    expect((await seun.delete(`/objectives/${o.id}`).expect(409)).body.code).toBe('HAS_HISTORY');

    // What was reached survives a change of wording.
    const changed = (await seun.patch(`/objectives/${o.id}`, { keyResults: [{ ...result({ name: 'Good tests written' }), id: tests.id }] }).expect(200)).body;
    expect(changed.keyResults).toMatchObject([{ id: tests.id, name: 'Good tests written', current: 6 }]);

    const closed = (await seun.post(`/objectives/${o.id}/close`, { outcome: 'PARTLY', note: 'Started late' }).expect(200)).body;
    expect(closed).toMatchObject({ outcome: 'PARTLY', closingNote: 'Started late', canCheckIn: false });
    expect((await seun.post(`/objectives/${o.id}/check-ins`, { keyResultId: tests.id, value: 9 }).expect(409)).body.code).toBe('CLOSED');
    await seun.post(`/objectives/${o.id}/reopen`).expect(200);
  });

  it('can follow a project, and contribute to another goal without going in circles', async () => {
    const project = await t.prisma.project.findFirstOrThrow({ where: { key: 'EAT' } });
    const [all, finished] = await Promise.all([
      t.prisma.task.count({ where: { projectId: project.id, status: { category: { not: 'CANCELLED' } } } }),
      t.prisma.task.count({ where: { projectId: project.id, status: { category: 'DONE' } } }),
    ]);
    const o = await set(seun, { keyResults: [result({ projectId: project.id })] });
    expect(o.keyResults[0]).toMatchObject({ automatic: true, unit: '%', target: 100, current: Math.round((finished / all) * 100), projectName: project.name });
    expect((await seun.post(`/objectives/${o.id}/check-ins`, { keyResultId: o.keyResults[0].id, value: 99 }).expect(409)).body.code).toBe('AUTOMATIC');
    const hidden = await t.prisma.project.findFirstOrThrow({ where: { members: { none: { userId: t.userId('seun') } } } });
    await seun.post('/objectives', goal({ keyResults: [result({ projectId: hidden.id })] })).expect(400);

    const child = await set(seun, { parentId: o.id });
    expect((await seun.get(`/objectives/${o.id}`)).body.children).toMatchObject([{ id: child.id }]);
    expect((await seun.patch(`/objectives/${o.id}`, { parentId: child.id }).expect(400)).body.code).toBe('INVALID_PARENT');
  });
});

describe('KPIs', () => {
  it('are entered by hand, week by week, and judged once a week is over', async () => {
    const kpi = (await seun.post('/kpis', { level: 'PERSON', personId: t.userId('seun'), name: 'Errors found by customers', unit: 'errors', cadence: 'WEEKLY', target: 5, lowerIsBetter: true }).expect(201)).body;
    expect(kpi).toMatchObject({ met: null, canRecord: true, metric: null });
    expect(kpi.values).toHaveLength(12);
    const enter = (who: Caller, day: Date, value: number) => who.post(`/kpis/${kpi.id}/values`, { day: iso(day), value });
    await enter(seun, today(), 9).expect(200);
    expect((await enter(amara, addDays(today(), -7), 4).expect(200)).body).toMatchObject({ met: true });
    expect((await enter(seun, addDays(today(), -7), 6).expect(200)).body).toMatchObject({ met: false });
    await enter(seun, addDays(today(), 8), 1).expect(400);
    await enter(zainab, today(), 1).expect(404);
    await seun.delete(`/kpis/${kpi.id}`).expect(204);
    expect((await seun.get('/kpis?view=MINE')).body.total).toBe(0);
  });

  it('can be worked out by the same rules as reports', async () => {
    const kpi = (await ceo.post('/kpis', { level: 'COMPANY', organisationId: place.organisationId, name: 'Tasks finished', unit: 'tasks', cadence: 'MONTHLY', target: 1, lowerIsBetter: false, metric: 'TASKS_FINISHED' }).expect(201)).body;
    const report = (await ceo.post('/analytics/run', { metrics: ['TASKS_FINISHED'], by: 'TOTAL', period: 'THIS_MONTH', organisationId: place.organisationId }).expect(200)).body;
    expect(kpi.values.at(-1).value).toBe(report.totals[0]);
    expect((await ceo.post(`/kpis/${kpi.id}/values`, { day: iso(today()), value: 99 }).expect(409)).body.code).toBe('AUTOMATIC');
    await ceo.post('/kpis', { level: 'COMPANY', organisationId: place.organisationId, name: 'Hours', unit: 'h', cadence: 'WEEKLY', target: 40, lowerIsBetter: false, metric: 'HOURS_PRESENT' }).expect(400);
  });
});

describe('a review', () => {
  it('is written by both, shared by the manager, and frozen after that', async () => {
    const period = { startDate: iso(addDays(today(), -90)), endDate: iso(today()) };
    await zainab.post('/performance/reviews', { personId: t.userId('seun'), ...period }).expect(403);
    await halima.post('/performance/reviews', { personId: t.userId('seun'), ...period }).expect(403);
    const { id } = (await amara.post('/performance/reviews', { personId: t.userId('seun'), ...period }).expect(201)).body;
    await amara.post('/performance/reviews', { personId: t.userId('seun'), ...period }).expect(409);
    const read = async (who: Caller) => (await who.get(`/performance/reviews/${id}`).expect(200)).body;

    await seun.post(`/performance/reviews/${id}/self`, { text: 'A draft', send: false }).expect(200);
    expect((await read(amara)).selfText).toBeNull();
    await seun.post(`/performance/reviews/${id}/self`, { text: 'I learned a lot', send: true }).expect(200);
    expect((await read(amara)).selfText).toBe('I learned a lot');
    await seun.post(`/performance/reviews/${id}/self`, { text: 'Changed', send: false }).expect(409);

    await amara.patch(`/performance/reviews/${id}`, { quality: 'Careful work', summary: 'MEETS' }).expect(200);
    for (const who of [seun, halima]) expect(await read(who)).toMatchObject({ quality: null, summary: null, canWrite: false });
    await zainab.get(`/performance/reviews/${id}`).expect(404);
    // Figures alone say too little.
    expect((await amara.post(`/performance/reviews/${id}/share`).expect(400)).body.code).toBe('INCOMPLETE');
    await amara.patch(`/performance/reviews/${id}`, { context: 'Waited two weeks for test data' }).expect(200);
    await amara.post(`/performance/reviews/${id}/share`).expect(200);
    expect(await read(seun)).toMatchObject({ state: 'SHARED', quality: 'Careful work', context: 'Waited two weeks for test data', summary: 'MEETS', canAcknowledge: true });
    expect((await amara.patch(`/performance/reviews/${id}`, { quality: 'Other' }).expect(409)).body.code).toBe('ALREADY_SHARED');

    const before = (await read(seun)).facts.openTasks;
    await t.prisma.taskAssignee.deleteMany({ where: { userId: t.userId('seun') } });
    expect((await read(seun)).facts.openTasks).toBe(before);
    expect((await seun.post(`/performance/reviews/${id}/acknowledge`, { reply: 'Thank you' }).expect(200)).body).toMatchObject({ state: 'ACKNOWLEDGED', reply: 'Thank you' });
    expect(await t.prisma.auditLog.count({ where: { resourceId: id } })).toBe(3);
  });
});

describe('a person', () => {
  const period = () => `from=${iso(addDays(today(), -30))}&to=${iso(today())}`;
  it('has a page for themselves, their manager and HR', async () => {
    const path = `/performance/people/${t.userId('seun')}?${period()}`;
    expect((await seun.get(path).expect(200)).body).toMatchObject({ isManager: false, canPlan: true });
    expect((await amara.get(path).expect(200)).body).toMatchObject({ isManager: true, canPlan: true });
    expect((await halima.get(path).expect(200)).body).toMatchObject({ isManager: false, canPlan: false });
    await zainab.get(path).expect(404);
    const people = (await amara.get('/performance/people').expect(200)).body;
    expect(people.items.map((p: any) => p.person.firstName)).toContain('Seun');
    expect((await zainab.get('/performance/people').expect(200)).body.total).toBe(0);
  });

  it('plans what to learn, together with their manager', async () => {
    const path = `/performance/people/${t.userId('seun')}/development`;
    const item = (await amara.post(path, { title: 'Speak at the monthly meeting', dueDate: iso(addDays(today(), 30)) }).expect(201)).body;
    expect((await seun.patch(`/performance/development/${item.id}`, { done: true }).expect(200)).body.doneAt).not.toBeNull();
    await halima.post(path, { title: 'Something else' }).expect(403);
    await zainab.delete(`/performance/development/${item.id}`).expect(404);
    await seun.delete(`/performance/development/${item.id}`).expect(204);
  });

  it('is thanked in the open, and told the rest in private', async () => {
    const say = (body: string, isPublic: boolean) => amara.post('/performance/feedback', { toId: t.userId('seun'), body, public: isPublic }).expect(201);
    await say('Thank you for staying late', true);
    const { id } = (await say('Ask for help sooner', false)).body;
    const read = async (who: Caller, view: string) => (await who.get(`/performance/feedback?view=${view}`).expect(200)).body.items.map((f: any) => f.body);
    expect(await read(zainab, 'THANKS')).toEqual(['Thank you for staying late']);
    expect(await read(seun, 'RECEIVED')).toEqual(['Ask for help sooner', 'Thank you for staying late']);
    expect(await read(ceo, 'THANKS')).not.toContain('Ask for help sooner');
    // A notification says who, never what.
    const told = await t.prisma.notification.findMany({ where: { userId: t.userId('seun'), topic: 'GOALS', link: '/goals?view=feedback' } });
    expect(told.map((n) => n.title).sort()).toEqual(['Amara Nwosu gave you feedback', 'Amara Nwosu thanked you']);
    // A contractor sees no further than their own team, here as in the directory.
    const grace = await t.as('grace');
    expect(await read(grace, 'THANKS')).toEqual([]);
    await grace.post('/performance/feedback', { toId: t.userId('seun'), body: 'Hello', public: true }).expect(400);
    await grace.post('/performance/feedback', { toId: t.userId('zainab'), body: 'Thank you for testing it', public: true }).expect(201);
    expect(await read(grace, 'THANKS')).toEqual(['Thank you for testing it']);
    await seun.delete(`/performance/feedback/${id}`).expect(404);
    await amara.delete(`/performance/feedback/${id}`).expect(204);
  });
});

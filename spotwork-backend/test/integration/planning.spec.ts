import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addDays, today } from '../../src/common/company-day.js';
import { createTestApp, type TestApp } from '../support/app.js';

type Caller = Awaited<ReturnType<TestApp['as']>>;
let t: TestApp;
let chidi: Caller; // manages EAT
let seun: Caller; // member of EAT
let bola: Caller; // manages RIDE, outside EAT
let ceo: Caller;
let eat: string;
let ride: string;

beforeAll(async () => {
  t = await createTestApp();
  [chidi, seun, bola, ceo] = await Promise.all([t.as('chidi'), t.as('seun'), t.as('bola'), t.as('adaeze')]);
  eat = t.seed.projects.get('EAT')!;
  ride = t.seed.projects.get('RIDE')!;
});
afterAll(() => t.close());

const day = (offset: number) => addDays(today(), offset).toISOString().slice(0, 10);
const project = async (id = eat) => (await ceo.get(`/projects/${id}`).expect(200)).body;
const milestone = async (name: string, id = eat) => (await project(id)).milestones.find((m: any) => m.name === name);
const label = async (name: string, id = eat) => (await project(id)).labels.find((l: any) => l.name === name);
const newTask = async (title: string, body: object = {}) =>
  (await chidi.post(`/projects/${eat}/tasks`, { title, ...body }).expect(201)).body;

describe('milestones', () => {
  it('count the tasks that belong to them, and the list behind each agrees', async () => {
    const { milestones } = await project();
    expect(milestones.map((m: any) => m.name)).toEqual(['Beta with ten restaurants', 'Public launch']);
    for (const m of milestones) {
      expect((await ceo.get(`/tasks?milestoneId=${m.id}&state=OPEN`)).body.total).toBe(m.openTasks);
      expect((await ceo.get(`/tasks?milestoneId=${m.id}&state=OVERDUE`)).body.total).toBe(m.overdueTasks);
    }
    expect(milestones[0]).toMatchObject({ openTasks: 5, overdueTasks: 1, completedAt: null, overdue: false });
  });

  it('are run by project managers only, and unseen by outsiders', async () => {
    const body = { name: 'Soft launch', dueDate: day(5) };
    await seun.post(`/projects/${eat}/milestones`, body).expect(403);
    await bola.post(`/projects/${eat}/milestones`, body).expect(404);
    const { id } = await milestone('Public launch');
    await seun.patch(`/projects/${eat}/milestones/${id}`, { completed: true }).expect(403);
    await seun.delete(`/projects/${eat}/milestones/${id}`).expect(403);
    // Managing one project gives no hold on another's milestone.
    await bola.patch(`/projects/${ride}/milestones/${id}`, { name: 'Taken' }).expect(404);
    await bola.delete(`/projects/${ride}/milestones/${id}`).expect(404);
  });

  it('can be completed, reopened and moved, with a record of it', async () => {
    const created = await chidi.post(`/projects/${eat}/milestones`, { name: ' Soft launch ', dueDate: day(-1) }).expect(201);
    const { id } = created.body.milestones.find((m: any) => m.name === 'Soft launch');
    expect(await milestone('Soft launch')).toMatchObject({ overdue: true });
    await chidi.patch(`/projects/${eat}/milestones/${id}`, { completed: true }).expect(200);
    const first = await milestone('Soft launch');
    expect(first).toMatchObject({ overdue: false, completedAt: expect.any(String) });
    await chidi.patch(`/projects/${eat}/milestones/${id}`, { completed: true, dueDate: day(3) }).expect(200);
    expect((await milestone('Soft launch')).completedAt).toBe(first.completedAt);
    await chidi.patch(`/projects/${eat}/milestones/${id}`, { completed: false }).expect(200);
    expect(await milestone('Soft launch')).toMatchObject({ completedAt: null, overdue: false });
    const row = await t.prisma.auditLog.findFirstOrThrow({ where: { action: 'project.milestone_updated' }, orderBy: { id: 'desc' } });
    expect(row).toMatchObject({ actorId: t.userId('chidi'), resourceId: eat, metadata: { key: 'EAT', name: 'Soft launch', changes: { completed: false } } });
  });

  it('refuse duplicate names and impossible dates', async () => {
    const same = await chidi.post(`/projects/${eat}/milestones`, { name: 'PUBLIC LAUNCH', dueDate: day(1) }).expect(409);
    expect(same.body.code).toBe('ALREADY_EXISTS');
    for (const dueDate of ['2027-02-30', '2027-1-1', '2027-01-01T10:00:00Z', null]) {
      await chidi.post(`/projects/${eat}/milestones`, { name: 'Never', dueDate }).expect(400);
    }
    const results = await Promise.all([1, 2, 3].map(() => chidi.post(`/projects/${eat}/milestones`, { name: 'Race', dueDate: day(1) })));
    expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409]);
  });

  it('leave their tasks in place when deleted', async () => {
    await chidi.post(`/projects/${eat}/milestones`, { name: 'Short lived', dueDate: day(9) }).expect(201);
    const { id } = await milestone('Short lived');
    const task = await newTask('Stays behind', { milestoneId: id });
    expect(task.milestone).toEqual({ id, name: 'Short lived' });
    await chidi.delete(`/projects/${eat}/milestones/${id}`).expect(204);
    expect((await chidi.get(`/tasks/${task.ref}`)).body.milestone).toBeNull();
  });
});

describe('labels', () => {
  it('are added, renamed and deleted by managers', async () => {
    await seun.post(`/projects/${eat}/labels`, { name: 'Mine', colour: 'RED' }).expect(403);
    await bola.post(`/projects/${eat}/labels`, { name: 'Mine', colour: 'RED' }).expect(404);
    await chidi.post(`/projects/${eat}/labels`, { name: 'Loud', colour: 'NEON' }).expect(400);
    await chidi.post(`/projects/${eat}/labels`, { name: 'Urgent client', colour: 'RED' }).expect(201);
    expect((await chidi.post(`/projects/${eat}/labels`, { name: 'urgent CLIENT', colour: 'BLUE' }).expect(409)).body.code).toBe('ALREADY_EXISTS');
    const { id } = await label('Urgent client');
    const task = await newTask('Call them back', { labelIds: [id] });
    // Changing only its case is not a clash with itself.
    await chidi.patch(`/projects/${eat}/labels/${id}`, { name: 'Urgent Client', colour: 'PINK' }).expect(200);
    expect((await seun.get(`/tasks/${task.ref}`)).body.labels).toEqual([{ id, name: 'Urgent Client', colour: 'PINK' }]);
    await chidi.delete(`/projects/${eat}/labels/${id}`).expect(204);
    expect((await seun.get(`/tasks/${task.ref}`)).body.labels).toEqual([]);
  });

  it('and milestones are set on tasks by any member, and kept in the history', async () => {
    const [partner, payments, beta] = [await label('Partner'), await label('Payments'), await milestone('Beta with ten restaurants')];
    const task = await newTask('Tag me');
    const { body } = await seun
      .patch(`/tasks/${task.id}`, { labelIds: [payments.id, partner.id], milestoneId: beta.id })
      .expect(200);
    expect(body.labels.map((l: any) => l.name)).toEqual(['Partner', 'Payments']);
    expect(body.activity.map((a: any) => [a.field, a.from, a.to]).reverse().slice(1)).toEqual([
      ['milestone', null, 'Beta with ten restaurants'],
      ['labels', null, 'Partner, Payments'],
    ]);
    const cleared = await seun.patch(`/tasks/${task.id}`, { labelIds: [], milestoneId: null }).expect(200);
    expect(cleared.body).toMatchObject({ labels: [], milestone: null });
    // A change that says nothing about them leaves them alone.
    await seun.patch(`/tasks/${task.id}`, { labelIds: [partner.id] }).expect(200);
    expect((await seun.patch(`/tasks/${task.id}`, { title: 'Renamed' }).expect(200)).body.labels).toHaveLength(1);
    const listed = (await seun.get(`/tasks?projectId=${eat}&labelId=${partner.id}&pageSize=100`)).body.items;
    expect(listed.map((x: any) => x.ref)).toContain(task.ref);
    expect(listed.every((x: any) => x.labels.some((l: any) => l.id === partner.id))).toBe(true);
  });

  it('cannot cross from one project into another', async () => {
    const [foreignLabel, foreignMilestone] = [await label('Compliance', ride), await milestone('First twenty drivers', ride)];
    const task = await newTask('Stay inside');
    expect((await chidi.patch(`/tasks/${task.id}`, { labelIds: [foreignLabel.id] }).expect(400)).body.code).toBe('INVALID_LABEL');
    expect((await chidi.patch(`/tasks/${task.id}`, { milestoneId: foreignMilestone.id }).expect(400)).body.code).toBe('INVALID_MILESTONE');
    expect((await chidi.post(`/projects/${eat}/tasks`, { title: 'Nor at birth', labelIds: [foreignLabel.id] }).expect(400)).body.code).toBe('INVALID_LABEL');
    await expect(t.prisma.taskLabel.create({ data: { taskId: task.id, labelId: foreignLabel.id, projectId: eat } })).rejects.toThrow();
    await expect(t.prisma.task.update({ where: { id: task.id }, data: { milestoneId: foreignMilestone.id } })).rejects.toThrow();
  });

  it('are fixed once the project is archived', async () => {
    const { body: p } = await ceo
      .post('/projects', { organisationId: t.seed.organisations.get('spot-os'), key: 'DONE', name: 'Finished' })
      .expect(201);
    await ceo.post(`/projects/${p.id}/milestones`, { name: 'The end', dueDate: day(2) }).expect(201);
    await ceo.patch(`/projects/${p.id}`, { archived: true }).expect(200);
    expect((await ceo.post(`/projects/${p.id}/labels`, { name: 'Late', colour: 'GREY' }).expect(409)).body.code).toBe('PROJECT_ARCHIVED');
    const names = async (query: string) => (await ceo.get(`/calendar?from=${day(0)}&to=${day(5)}${query}`)).body.milestones.map((m: any) => m.name);
    expect(await names('')).not.toContain('The end');
    expect(await names(`&projectId=${p.id}`)).toEqual(['The end']);
  });
});

describe('the calendar', () => {
  const range = `from=${day(-10)}&to=${day(45)}`;
  const calendar = async (who: Caller, query = '') => (await who.get(`/calendar?${range}${query}`).expect(200)).body;

  it('shows each person only the projects they can see', async () => {
    const keys = async (who: Caller) => {
      const { tasks, milestones } = await calendar(who);
      return [...new Set([...tasks, ...milestones].map((x: any) => x.project.key))].sort();
    };
    expect(await keys(seun)).toEqual(['EAT']);
    expect(await keys(bola)).toEqual(['RIDE']);
    expect(await keys(ceo)).toEqual(['BRAND', 'EAT', 'RIDE']);
    expect(await keys(await t.as('musa'))).toEqual([]);
    expect(await calendar(bola, `&projectId=${eat}`)).toEqual({ tasks: [], milestones: [], truncated: false });
  });

  it('narrows to my own tasks and the milestones of my projects', async () => {
    const mine = await calendar(seun, '&mine=true');
    expect(mine.tasks.length).toBeGreaterThan(0);
    expect(mine.tasks.every((x: any) => x.assignees.some((a: any) => a.firstName === 'Seun'))).toBe(true);
    expect(mine.milestones.every((m: any) => m.project.key === 'EAT')).toBe(true);
    // The CEO sees every project but belongs to none.
    expect(await calendar(ceo, '&mine=true')).toMatchObject({ tasks: [], milestones: [] });
    expect((await calendar(seun, '&mine=false')).tasks.length).toBeGreaterThan(mine.tasks.length);
  });

  it('includes both ends of the range, and leaves out cancelled tasks', async () => {
    const [kept, dropped] = [await newTask('On the day', { dueDate: day(40) }), await newTask('Called off', { dueDate: day(40) })];
    const cancelled = dropped.moves.find((m: any) => m.name === 'Cancelled').id;
    await chidi.post(`/tasks/${dropped.id}/move`, { statusId: cancelled }).expect(200);
    const { tasks } = (await chidi.get(`/calendar?from=${day(40)}&to=${day(40)}`).expect(200)).body;
    expect(tasks.map((x: any) => x.ref)).toEqual([kept.ref]);
  });

  it('refuses a range that is backwards, too long or not made of dates', async () => {
    for (const q of [`from=${day(1)}&to=${day(0)}`, `from=${day(0)}&to=${day(63)}`]) {
      expect((await seun.get(`/calendar?${q}`).expect(400)).body.code).toBe('INVALID_RANGE');
    }
    await seun.get(`/calendar?from=yesterday&to=${day(0)}`).expect(400);
    await seun.get('/calendar').expect(400);
  });
});

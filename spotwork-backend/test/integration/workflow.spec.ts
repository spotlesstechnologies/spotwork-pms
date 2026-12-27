import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addDays, today } from '../../src/common/company-day.js';
import { createTestApp, type TestApp } from '../support/app.js';

type Caller = Awaited<ReturnType<TestApp['as']>>;
let t: TestApp;
let ceo: Caller;
let keys = 0;

beforeAll(async () => {
  t = await createTestApp();
  ceo = await t.as('adaeze');
});
afterAll(() => t.close());

type Draft = { key: string; name: string; category: string; next: string[] };
const toDraft = (p: any): Draft[] => p.statuses.map((s: any) => ({ key: s.id, name: s.name, category: s.category, next: s.nextIds }));

async function setUp() {
  const { body: p } = await ceo
    .post('/projects', { organisationId: t.seed.organisations.get('spot-os'), key: `WF${++keys}`, name: `Workflow test ${keys}` })
    .expect(201);
  const status = (name: string) => p.statuses.find((s: any) => s.name === name).id as string;
  const draft = toDraft(p);
  return {
    id: p.id as string,
    version: p.workflowVersion as number,
    status,
    draft,
    without: (...names: string[]) => {
      const gone = names.map(status);
      return draft.filter((s) => !gone.includes(s.key)).map((s) => ({ ...s, next: s.next.filter((k) => !gone.includes(k)) }));
    },
    save: (body: object) => ceo.post(`/projects/${p.id}/workflow`, { version: p.workflowVersion, ...body }),
    project: async () => (await ceo.get(`/projects/${p.id}`).expect(200)).body,
    task: async (title: string, ...path: string[]) => {
      const { body } = await ceo.post(`/projects/${p.id}/tasks`, { title }).expect(201);
      for (const name of path) await ceo.post(`/tasks/${body.id}/move`, { statusId: status(name) }).expect(200);
      return body;
    },
  };
}

describe('changing a workflow', () => {
  it('is for managers of that project', async () => {
    const eat = t.seed.projects.get('EAT')!;
    const { body: p } = await ceo.get(`/projects/${eat}`).expect(200);
    const body = { version: p.workflowVersion, statuses: toDraft(p) };
    await (await t.as('bola')).post(`/projects/${eat}/workflow`, body).expect(404);
    await (await t.as('seun')).post(`/projects/${eat}/workflow`, body).expect(403);
    await (await t.as('chidi')).post(`/projects/${eat}/workflow`, body).expect(200);
    expect(await t.prisma.auditLog.count({ where: { action: 'project.workflow_changed', resourceId: eat } })).toBe(1);
  });

  it('adds, reorders and swaps names, and new moves work at once', async () => {
    const w = await setUp();
    const task = await w.task('Lay out the page', 'In Progress');
    const statuses = w.draft.map((s) => {
      if (s.name === 'Under Review') return { ...s, name: 'Testing' };
      if (s.name === 'Testing') return { ...s, name: 'Under Review' };
      if (s.name === 'In Progress') return { ...s, name: 'Doing', next: [...s.next, 'design'] };
      return s;
    });
    statuses.splice(2, 0, { key: 'design', name: 'Design', category: 'ACTIVE', next: [w.status('In Progress')] });
    const { body: p } = await w.save({ statuses }).expect(200);
    expect(p.statuses.map((s: any) => s.name)).toEqual([
      'Backlog', 'To Do', 'Design', 'Doing', 'Blocked', 'Testing', 'Under Review', 'Approved', 'Completed', 'Reopened', 'Cancelled',
    ]);
    expect(p.statuses[5].id).toBe(w.status('Under Review'));
    expect(p.workflowVersion).toBe(w.version + 1);

    expect((await ceo.post(`/tasks/${task.id}/move`, { statusId: p.statuses[2].id }).expect(200)).body.status.name).toBe('Design');
    // Only the one way out it was given.
    expect((await ceo.post(`/tasks/${task.id}/move`, { statusId: w.status('Blocked') }).expect(409)).body.code).toBe('MOVE_NOT_ALLOWED');
  });

  it('asks where the tasks of a deleted status go, and keeps their order and history', async () => {
    const w = await setUp();
    const stay = await w.task('Already going', 'In Progress');
    const first = await w.task('First blocked', 'Blocked');
    const second = await w.task('Second blocked', 'Blocked');
    const statuses = w.without('Blocked');
    expect((await w.save({ statuses }).expect(409)).body.code).toBe('STATUS_IN_USE');
    expect((await w.project()).statuses).toHaveLength(10);

    const { body: p } = await w.save({ statuses, replacements: [{ from: w.status('Blocked'), to: w.status('In Progress') }] }).expect(200);
    expect(p.statuses.find((s: any) => s.name === 'In Progress').taskCount).toBe(3);
    const board = (await ceo.get(`/projects/${w.id}/board`).expect(200)).body;
    expect(board.filter((c: any) => c.status.name === 'In Progress').map((c: any) => c.id)).toEqual([stay.id, first.id, second.id]);
    const { activity } = (await ceo.get(`/tasks/${first.id}`).expect(200)).body;
    expect(activity[0]).toMatchObject({ field: 'status', from: 'Blocked', to: 'In Progress' });
  });

  it('never finishes, cancels or reopens a task', async () => {
    const w = await setUp();
    await w.task('Finished', 'In Progress', 'Completed');
    const statuses = w.without('Completed', 'Reopened').map((s) => (s.name === 'In Progress' ? { ...s, next: [...s.next, 'shipped'] } : s));
    statuses.push({ key: 'shipped', name: 'Shipped', category: 'DONE', next: [] });
    const send = (to: string) => w.save({ statuses, replacements: [{ from: w.status('Completed'), to }] });
    expect((await send(w.status('To Do')).expect(400)).body.code).toBe('OUTCOME_FIXED');
    expect((await send(w.status('Cancelled')).expect(400)).body.code).toBe('OUTCOME_FIXED');
    const before = await t.prisma.task.findFirstOrThrow({ where: { projectId: w.id } });
    await send('shipped').expect(200);
    const after = await t.prisma.task.findFirstOrThrow({ where: { projectId: w.id }, include: { status: true } });
    expect([after.status.name, after.completedAt]).toEqual(['Shipped', before.completedAt]);

    const other = await setUp();
    const turned = other.draft.map((s) => (s.name === 'Cancelled' ? { ...s, category: 'DONE' } : s));
    expect((await other.save({ statuses: turned }).expect(400)).body.code).toBe('OUTCOME_FIXED');
  });

  it("leaves a completed sprint's figures alone", async () => {
    const w = await setUp();
    const day = (n: number) => addDays(today(), n).toISOString().slice(0, 10);
    const { body } = await ceo.post(`/projects/${w.id}/sprints`, { name: 'One', startDate: day(0), endDate: day(6) }).expect(201);
    const sprintId = body.sprints[0].id;
    const sprint = `/projects/${w.id}/sprints/${sprintId}`;
    const task = await w.task('Counted');
    await ceo.patch(`/tasks/${task.id}`, { points: 5, sprintId }).expect(200);
    await ceo.post(`${sprint}/start`, {}).expect(200);
    for (const name of ['In Progress', 'Completed']) await ceo.post(`/tasks/${task.id}/move`, { statusId: w.status(name) }).expect(200);
    await ceo.post(`${sprint}/complete`, {}).expect(200);
    const { days, donePoints } = (await ceo.get(sprint).expect(200)).body;
    expect(donePoints).toBe(5);

    const statuses = w.without('Completed', 'Reopened').map((s) => (s.name === 'Approved' ? { ...s, next: [...s.next, 'live'] } : s));
    statuses.push({ key: 'live', name: 'Live', category: 'DONE', next: [] });
    await w.save({ statuses, replacements: [{ from: w.status('Completed'), to: 'live' }] }).expect(200);
    expect((await ceo.get(sprint).expect(200)).body).toMatchObject({ days, donePoints });
  });

  it('refuses one that would trap tasks, and changes nothing', async () => {
    const w = await setUp();
    const statuses = w.draft.map((s) => (s.name === 'Blocked' ? { ...s, name: 'Stuck', next: [] } : s));
    const { body } = await w.save({ statuses }).expect(400);
    expect(body).toMatchObject({ code: 'INVALID_WORKFLOW', message: expect.stringContaining('Stuck') });
    const p = await w.project();
    expect(p.workflowVersion).toBe(w.version);
    expect(toDraft(p).map((s) => s.name)).toEqual(w.draft.map((s) => s.name));
  });

  it('lets one of two managers win when both save at once', async () => {
    const w = await setUp();
    const named = (name: string) => ({ statuses: w.draft.map((s) => (s.name === 'To Do' ? { ...s, name } : s)) });
    const results = await Promise.all([w.save(named('Next')), w.save(named('Queue'))]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(results.find((r) => r.status === 409)!.body.code).toBe('WORKFLOW_CHANGED');
  });

  it('is refused while the project is archived', async () => {
    const w = await setUp();
    await ceo.patch(`/projects/${w.id}`, { archived: true }).expect(200);
    expect((await w.save({ statuses: w.draft }).expect(409)).body.code).toBe('PROJECT_ARCHIVED');
  });
});

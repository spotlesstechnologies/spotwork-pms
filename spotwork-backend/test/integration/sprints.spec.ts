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
let keys = 0;

beforeAll(async () => {
  t = await createTestApp();
  [chidi, seun, bola, ceo] = await Promise.all([t.as('chidi'), t.as('seun'), t.as('bola'), t.as('adaeze')]);
  eat = t.seed.projects.get('EAT')!;
  ride = t.seed.projects.get('RIDE')!;
});
afterAll(() => t.close());

const day = (offset: number) => addDays(today(), offset).toISOString().slice(0, 10);
const refs = (tasks: any[]) => tasks.map((x) => x.ref);

/** A new project with its own numbering, managed by the CEO, and shortcuts to work on it. */
async function setUp() {
  const { body: p } = await ceo
    .post('/projects', { organisationId: t.seed.organisations.get('spot-os'), key: `SP${++keys}`, name: `Sprint test ${keys}` })
    .expect(201);
  const root = `/projects/${p.id}`;
  const backlog = async () => (await ceo.get(`${root}/backlog`).expect(200)).body;
  const inPlan = async (sprintId: string | null = null) => refs((await backlog()).tasks.filter((x: any) => (x.sprint?.id ?? null) === sprintId));
  return {
    id: p.id as string,
    root,
    backlog,
    inPlan,
    task: async (title: string, body: object = {}) => (await ceo.post(`${root}/tasks`, { title, ...body }).expect(201)).body,
    sprint: async (name: string, from = 0, to = 13) => {
      const { body } = await ceo.post(`${root}/sprints`, { name, startDate: day(from), endDate: day(to) }).expect(201);
      return body.sprints.find((s: any) => s.name === name).id as string;
    },
    report: async (id: string) => (await ceo.get(`${root}/sprints/${id}`).expect(200)).body,
    move: async (id: string, ...names: string[]) => {
      for (const name of names) {
        const statusId = p.statuses.find((s: any) => s.name === name).id;
        await ceo.post(`/tasks/${id}/move`, { statusId }).expect(200);
      }
    },
  };
}

describe('access to sprints', () => {
  it('follows the project: members read and plan tasks, managers run sprints, outsiders see nothing', async () => {
    const { sprints } = (await seun.get(`/projects/${eat}/backlog`).expect(200)).body;
    expect(sprints.map((s: any) => [s.name, s.state])).toEqual([['Sprint 2', 'ACTIVE'], ['Sprint 3', 'PLANNED'], ['Sprint 1', 'COMPLETED']]);
    const [running, planned] = sprints;
    const body = { name: 'Mine', startDate: day(0), endDate: day(6) };
    await bola.get(`/projects/${eat}/backlog`).expect(404);
    await bola.get(`/projects/${eat}/sprints/${running.id}`).expect(404);
    await bola.post(`/projects/${eat}/sprints`, body).expect(404);
    await seun.post(`/projects/${eat}/sprints`, body).expect(403);
    await seun.patch(`/projects/${eat}/sprints/${planned.id}`, { goal: 'Mine' }).expect(403);
    await seun.post(`/projects/${eat}/sprints/${planned.id}/start`, {}).expect(403);
    await seun.post(`/projects/${eat}/sprints/${running.id}/complete`, {}).expect(403);
    await seun.delete(`/projects/${eat}/sprints/${planned.id}`).expect(403);
    // Managing one project gives no hold on another's sprint.
    await bola.get(`/projects/${ride}/sprints/${running.id}`).expect(404);
    await bola.post(`/projects/${ride}/sprints/${running.id}/complete`, {}).expect(404);
    await bola.delete(`/projects/${ride}/sprints/${planned.id}`).expect(404);

    const task = (await chidi.post(`/projects/${eat}/tasks`, { title: 'For anyone to plan' }).expect(201)).body;
    expect((await seun.post(`/tasks/${task.id}/plan`, { sprintId: planned.id }).expect(200)).body.sprint).toEqual({ id: planned.id, name: 'Sprint 3' });
    await bola.post(`/tasks/${task.id}/plan`, { sprintId: null }).expect(404);
    await seun.post(`/tasks/${task.id}/plan`, { sprintId: null }).expect(200);
  });

  it('keeps tasks and sprints of different projects apart', async () => {
    const [a, b] = [await setUp(), await setUp()];
    const [sprint, task] = [await a.sprint('Theirs'), await b.task('Ours')];
    expect((await ceo.post(`/tasks/${task.id}/plan`, { sprintId: sprint }).expect(400)).body.code).toBe('INVALID_SPRINT');
    expect((await ceo.patch(`/tasks/${task.id}`, { sprintId: sprint }).expect(400)).body.code).toBe('INVALID_SPRINT');
    expect((await ceo.post(`${b.root}/tasks`, { title: 'At birth', sprintId: sprint }).expect(400)).body.code).toBe('INVALID_SPRINT');
    await expect(t.prisma.task.update({ where: { id: task.id }, data: { sprintId: sprint } })).rejects.toThrow();
  });
});

describe('sprints across projects', () => {
  it('lists those running and planned in projects the caller can see', async () => {
    const list = async (who: Caller, query = '') => (await who.get(`/projects/sprints${query}`).expect(200)).body;
    const mine = await list(seun);
    expect(mine.items.filter((s: any) => s.project.id === eat).map((s: any) => [s.name, s.state])).toEqual([['Sprint 2', 'ACTIVE'], ['Sprint 3', 'PLANNED']]);
    expect(mine.total).toBe(mine.items.length);
    expect((await list(bola)).items.some((s: any) => s.project.id === eat)).toBe(false);
    const a = await setUp();
    await a.sprint('Later', 20, 30);
    const states = (await list(ceo)).items.map((s: any) => s.state);
    expect(states).toContain('ACTIVE');
    expect(states.lastIndexOf('ACTIVE')).toBeLessThan(states.indexOf('PLANNED'));
    const os = (await list(ceo, `?organisationId=${t.seed.organisations.get('spot-os')}`)).items;
    expect(os.map((s: any) => s.name)).toContain('Later');
    expect(os.some((s: any) => s.project.id === eat)).toBe(false);
  });
});

describe('the backlog', () => {
  it('keeps the order people give it', async () => {
    const p = await setUp();
    const [a, b, c] = [await p.task('Task A'), await p.task('Task B'), await p.task('Task C')];
    expect(await p.inPlan()).toEqual([a.ref, b.ref, c.ref]);
    await ceo.post(`/tasks/${c.id}/plan`, { beforeId: a.id }).expect(200);
    await ceo.post(`/tasks/${a.id}/plan`, {}).expect(200);
    expect(await p.inPlan()).toEqual([c.ref, b.ref, a.ref]);
    const s = await p.sprint('First');
    await ceo.post(`/tasks/${a.id}/plan`, { sprintId: s }).expect(200);
    await ceo.post(`/tasks/${b.id}/plan`, { sprintId: s, beforeId: a.id }).expect(200);
    expect([await p.inPlan(), await p.inPlan(s)]).toEqual([[c.ref], [b.ref, a.ref]]);
    // Changing the plan does not change the work.
    expect((await ceo.get(`/tasks/${b.ref}`)).body.status.name).toBe('To Do');
  });

  it('loses and repeats nothing when several people reorder it at once', async () => {
    const p = await setUp();
    const tasks: { id: string }[] = [];
    for (let i = 0; i < 6; i++) tasks.push(await p.task(`Task ${i}`));
    const s = await p.sprint('Busy');
    const answers = await Promise.all(
      tasks.flatMap((x, i) => [
        ceo.post(`/tasks/${x.id}/plan`, { beforeId: tasks[(i + 2) % 6]!.id }),
        ceo.post(`/tasks/${x.id}/plan`, { sprintId: i % 2 ? s : null }),
      ]),
    );
    expect(answers.map((r) => r.status)).toEqual(Array(12).fill(200));
    const all = [...(await p.inPlan()), ...(await p.inPlan(s))];
    expect(all.sort()).toEqual(refs(tasks).sort());
    const rows = await t.prisma.task.findMany({ where: { sprintId: s }, select: { rank: true } });
    expect(new Set(rows.map((r) => r.rank)).size).toBe(rows.length);
  });

  it('plans main tasks only; subtasks go with them', async () => {
    const p = await setUp();
    const s = await p.sprint('Parents');
    const main = await p.task('Main', { sprintId: s, points: 5 });
    const sub = await p.task('Part', { parentId: main.id });
    expect(sub).toMatchObject({ points: null, sprint: { id: s, name: 'Parents' } });
    expect(await p.inPlan(s)).toEqual([main.ref]);
    expect((await ceo.get(`/tasks?projectId=${p.id}&sprintId=${s}`)).body.items.map((x: any) => x.ref).sort()).toEqual([main.ref, sub.ref].sort());
    for (const refused of [
      ceo.post(`/tasks/${sub.id}/plan`, { sprintId: null }),
      ceo.patch(`/tasks/${sub.id}`, { points: 3 }),
      ceo.patch(`/tasks/${sub.id}`, { sprintId: s }),
      ceo.post(`${p.root}/tasks`, { title: 'Sized part', parentId: main.id, points: 1 }),
    ]) {
      expect((await refused.expect(400)).body.code).toBe('SUBTASK');
    }
    // An edit form sends the empty fields along with the rest.
    await ceo.patch(`/tasks/${sub.id}`, { title: 'Renamed part', points: null, sprintId: null }).expect(200);
  });

  it('accepts whole points from 0 to 100, and remembers every change', async () => {
    const p = await setUp();
    const s = await p.sprint('History');
    const task = await p.task('Size me');
    for (const points of [-1, 101, 2.5, '3']) await ceo.patch(`/tasks/${task.id}`, { points }).expect(400);
    await ceo.patch(`/tasks/${task.id}`, { points: 3, sprintId: s }).expect(200);
    await ceo.patch(`/tasks/${task.id}`, { points: 8 }).expect(200);
    const { activity } = (await ceo.post(`/tasks/${task.id}/plan`, { sprintId: null }).expect(200)).body;
    expect(activity.map((a: any) => [a.field, a.from, a.to]).reverse().slice(1)).toEqual([
      ['sprint', null, 'History'],
      ['points', null, '3'],
      ['points', '3', '8'],
      ['sprint', 'History', null],
    ]);
  });
});

describe('a sprint', () => {
  it('needs a free name and sensible dates', async () => {
    const p = await setUp();
    await p.sprint('Sprint 1');
    const create = (body: object) => ceo.post(`${p.root}/sprints`, { name: 'Another', startDate: day(0), endDate: day(13), ...body });
    expect((await create({ name: 'SPRINT 1' }).expect(409)).body.code).toBe('ALREADY_EXISTS');
    expect((await create({ endDate: day(-1) }).expect(400)).body.code).toBe('INVALID_DATES');
    expect((await create({ endDate: day(56) }).expect(400)).body.code).toBe('INVALID_DATES');
    await create({ endDate: '2027-02-30' }).expect(400);
    await create({ endDate: day(55) }).expect(201);
  });

  it('starts today with what it holds, leaving out work already finished', async () => {
    const p = await setUp();
    const s = await p.sprint('Early', 3, 10);
    expect((await ceo.post(`${p.root}/sprints/${s}/start`, {}).expect(409)).body.code).toBe('EMPTY_SPRINT');
    const [before, a] = [await p.task('Done before', { sprintId: s, points: 13 }), await p.task('Task A', { sprintId: s, points: 5 })];
    await p.task('No size', { sprintId: s });
    await p.move(before.id, 'In Progress', 'Completed');
    await ceo.post(`${p.root}/sprints/${s}/start`, {}).expect(200);
    const report = await p.report(s);
    expect(report).toMatchObject({ state: 'ACTIVE', committedPoints: 5, committedTasks: 2, donePoints: 0, unestimatedTasks: 1 });
    expect(report.startDate.slice(0, 10)).toBe(day(0));
    expect(refs(report.tasks)).toContain(a.ref);
    expect(refs(report.tasks)).not.toContain(before.ref);
    expect((await ceo.post(`${p.root}/sprints/${s}/start`, {}).expect(409)).body.code).toBe('SPRINT_STARTED');
    expect((await ceo.patch(`${p.root}/sprints/${s}`, { startDate: day(1) }).expect(409)).body.code).toBe('SPRINT_STARTED');
    expect((await ceo.delete(`${p.root}/sprints/${s}`).expect(409)).body.code).toBe('SPRINT_STARTED');
    await ceo.patch(`${p.root}/sprints/${s}`, { startDate: day(0), endDate: day(12), goal: 'Longer' }).expect(200);
    const row = await t.prisma.auditLog.findFirstOrThrow({ where: { action: 'project.sprint_started', resourceId: p.id } });
    expect(row).toMatchObject({ actorId: t.userId('adaeze'), metadata: { name: 'Early', committedPoints: 5, committedTasks: 2 } });
  });

  it('cannot start after its last day', async () => {
    const p = await setUp();
    const s = await p.sprint('Late', -20, -7);
    await p.task('Task A', { sprintId: s });
    expect((await ceo.post(`${p.root}/sprints/${s}/start`, {}).expect(409)).body.code).toBe('SPRINT_DATES');
  });

  it('runs alone in its project, even when two are started at once', async () => {
    const p = await setUp();
    const sprints = [await p.sprint('One'), await p.sprint('Two'), await p.sprint('Three')];
    for (const sprintId of sprints) await p.task('Work', { sprintId });
    const answers = await Promise.all(sprints.map((s) => ceo.post(`${p.root}/sprints/${s}/start`, {})));
    expect(answers.map((r) => r.status).sort()).toEqual([200, 409, 409]);
    const idle = await t.prisma.sprint.findFirstOrThrow({ where: { projectId: p.id, startedAt: null } });
    const forced = { startedAt: new Date(), committedPoints: 0, committedTasks: 0 };
    await expect(t.prisma.sprint.update({ where: { id: idle.id }, data: forced })).rejects.toThrow();
  });

  it('returns its tasks to the top of the backlog when deleted', async () => {
    const p = await setUp();
    const s = await p.sprint('Never mind');
    const old = await p.task('Already waiting');
    const [a, b] = [await p.task('Task A', { sprintId: s }), await p.task('Task B', { sprintId: s })];
    await ceo.delete(`${p.root}/sprints/${s}`).expect(204);
    expect(await p.inPlan()).toEqual([a.ref, b.ref, old.ref]);
    expect((await p.backlog()).sprints).toEqual([]);
  });

  it('is fixed once the project is archived', async () => {
    const p = await setUp();
    const s = await p.sprint('Frozen');
    const task = await p.task('Task A', { sprintId: s });
    await ceo.patch(p.root, { archived: true }).expect(200);
    expect((await ceo.post(`${p.root}/sprints/${s}/start`, {}).expect(409)).body.code).toBe('PROJECT_ARCHIVED');
    expect((await ceo.post(`/tasks/${task.id}/plan`, { sprintId: null }).expect(409)).body.code).toBe('PROJECT_ARCHIVED');
    expect(await p.inPlan(s)).toEqual([task.ref]);
  });
});

describe('sprint progress', () => {
  const figures = ({ totalPoints, donePoints, totalTasks, doneTasks }: any) => [totalPoints, donePoints, totalTasks, doneTasks];

  it('follows every change, and always agrees with the tasks', async () => {
    const p = await setUp();
    const s = await p.sprint('Follow me');
    const [a, b] = [await p.task('Task A', { sprintId: s, points: 5 }), await p.task('Task B', { sprintId: s, points: 3 })];
    await ceo.post(`${p.root}/sprints/${s}/start`, {}).expect(200);
    const check = async (...expected: number[]) => {
      const report = await p.report(s);
      expect(figures(report)).toEqual(expected);
      expect(figures(report.days.at(-1))).toEqual(expected);
      expect(report.committedPoints).toBe(8);
    };
    await check(8, 0, 2, 0);
    await p.move(a.id, 'In Progress', 'Completed');
    await check(8, 5, 2, 1);
    const late = await p.task('Added late', { sprintId: s, points: 2 });
    await check(10, 5, 3, 1);
    await ceo.patch(`/tasks/${b.id}`, { points: 8 }).expect(200);
    await check(15, 5, 3, 1);
    await p.move(late.id, 'Cancelled');
    await check(13, 5, 2, 1);
    await p.move(a.id, 'Reopened');
    await check(13, 0, 2, 0);
    await ceo.post(`/tasks/${b.id}/plan`, { sprintId: null }).expect(200);
    await check(5, 0, 1, 0);
    await ceo.patch(`/tasks/${b.id}`, { sprintId: s }).expect(200);
    await check(13, 0, 2, 0);
  });

  it('fills the days on which nothing happened', async () => {
    const p = await setUp();
    const s = await p.sprint('Quiet week');
    const task = await p.task('Task A', { sprintId: s, points: 5 });
    await ceo.post(`${p.root}/sprints/${s}/start`, {}).expect(200);
    // As if it had started four days ago and rested since.
    await t.prisma.sprint.update({ where: { id: s }, data: { startDate: addDays(today(), -4) } });
    await t.prisma.sprintDay.updateMany({ where: { sprintId: s }, data: { date: addDays(today(), -4) } });
    expect((await p.report(s)).days.map((d: any) => d.donePoints)).toEqual([0, 0, 0, 0, 0]);
    await p.move(task.id, 'In Progress', 'Completed');
    const { days } = await p.report(s);
    expect(days.map((d: any) => [d.date.slice(0, 10), d.donePoints])).toEqual([[day(-4), 0], [day(-3), 0], [day(-2), 0], [day(-1), 0], [day(0), 5]]);
  });

  it('is frozen on completion, when unfinished work moves on', async () => {
    const p = await setUp();
    const [s, next] = [await p.sprint('Now'), await p.sprint('Next', 14, 27)];
    const [done, open, waiting] = [
      await p.task('Done', { sprintId: s, points: 5 }),
      await p.task('Open', { sprintId: s, points: 3 }),
      await p.task('Waiting', { sprintId: next }),
    ];
    expect((await ceo.post(`${p.root}/sprints/${s}/complete`, {}).expect(409)).body.code).toBe('SPRINT_NOT_STARTED');
    await ceo.post(`${p.root}/sprints/${s}/start`, {}).expect(200);
    await p.move(done.id, 'In Progress', 'Completed');
    expect((await ceo.post(`/tasks/${done.id}/plan`, { sprintId: next }).expect(409)).body.code).toBe('TASK_CLOSED');
    expect((await ceo.post(`${p.root}/sprints/${s}/complete`, { moveToSprintId: s }).expect(400)).body.code).toBe('INVALID_SPRINT');
    const { body } = await ceo.post(`${p.root}/sprints/${s}/complete`, { moveToSprintId: next }).expect(200);
    expect(body.averagePoints).toBe(5);
    expect(await p.inPlan(next)).toEqual([open.ref, waiting.ref]);
    const frozen = await p.report(s);
    expect(frozen).toMatchObject({ state: 'COMPLETED', completedAt: expect.any(String), committedPoints: 8, totalPoints: 8, donePoints: 5, totalTasks: 2, doneTasks: 1 });
    expect(refs(frozen.tasks)).toEqual([done.ref]);

    // Reopened work goes back to the backlog, and the record stays as it was.
    await p.move(done.id, 'Reopened');
    expect(await p.inPlan()).toEqual([done.ref]);
    const after = await p.report(s);
    expect([figures(after), after.days, after.tasks]).toEqual([figures(frozen), frozen.days, []]);
    for (const refused of [
      ceo.post(`${p.root}/sprints/${s}/complete`, {}),
      ceo.post(`${p.root}/sprints/${s}/start`, {}),
      ceo.patch(`${p.root}/sprints/${s}`, { name: 'Rewritten' }),
    ]) {
      expect((await refused.expect(409)).body.code).toBe('SPRINT_COMPLETED');
    }
    expect((await ceo.post(`/tasks/${done.id}/plan`, { sprintId: s }).expect(400)).body.code).toBe('INVALID_SPRINT');
  });

  it('averages the last three completed sprints', async () => {
    const p = await setUp();
    for (const points of [100, 4, 5, 9]) {
      const s = await p.sprint(`Of ${points}`);
      const task = await p.task('Work', { sprintId: s, points });
      await ceo.post(`${p.root}/sprints/${s}/start`, {}).expect(200);
      await p.move(task.id, 'In Progress', 'Completed');
      await ceo.post(`${p.root}/sprints/${s}/complete`, {}).expect(200);
    }
    const { averagePoints, sprints } = await p.backlog();
    expect(averagePoints).toBe(6);
    expect(sprints.map((s: any) => s.name)).toEqual(['Of 9', 'Of 5', 'Of 4', 'Of 100']);
  });

  it('of the sample data ends where its tasks are', async () => {
    const { sprints } = (await chidi.get(`/projects/${eat}/backlog`)).body;
    const report = (await chidi.get(`/projects/${eat}/sprints/${sprints[0].id}`)).body;
    expect(report.days).toHaveLength(6);
    expect(figures(report.days.at(-1))).toEqual(figures(report));
    expect(report).toMatchObject({ committedPoints: 24, totalPoints: 24, donePoints: 5 });
  });
});

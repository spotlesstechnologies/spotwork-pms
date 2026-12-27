import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addDays, startOf, today } from '../../src/common/company-day.js';
import { createTestApp, type TestApp } from '../support/app.js';

type Caller = Awaited<ReturnType<TestApp['as']>>;
let t: TestApp;
let chidi: Caller; // manages EAT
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

describe('a project timeline', () => {
  const timeline = async () => (await seun.get(`/projects/${eat}/timeline`).expect(200)).body;
  const refs = async () => (await timeline()).tasks.map((x: any) => x.ref);
  const newTask = async (title: string, body: object = {}) => (await chidi.post(`/projects/${eat}/tasks`, { title, ...body }).expect(201)).body;
  const moveTo = async (task: any, ...names: string[]) => {
    for (const name of names) {
      const { moves } = (await chidi.get(`/tasks/${task.ref}`)).body;
      await chidi.post(`/tasks/${task.id}/move`, { statusId: moves.find((m: any) => m.name === name).id }).expect(200);
    }
  };

  it('has dates, what waits for what, milestones and sprints', async () => {
    const { tasks, milestones, sprints, truncated } = await timeline();
    const [first, waiting] = ['EAT-1', 'EAT-5'].map((ref) => tasks.find((x: any) => x.ref === ref));
    expect(waiting.blockedByIds).toEqual([first.id]);
    expect(first.dueDate.slice(0, 10)).toBe(day(3));
    expect(milestones.map((m: any) => [m.name, m.completed, m.overdue])).toEqual([['Beta with ten restaurants', false, false], ['Public launch', false, false]]);
    expect(sprints.map((s: any) => s.name)).toEqual(['Sprint 1', 'Sprint 2', 'Sprint 3']);
    expect(truncated).toBe(false);
    await bola.get(`/projects/${eat}/timeline`).expect(404);
  });

  it('keeps open work without dates, and drops what is cancelled, undated and finished, or long finished', async () => {
    const undated = await newTask('Some day');
    const [cancelled, finished, old] = await Promise.all(['Called off', 'Done lately', 'Done long ago'].map((title) => newTask(title, { startDate: day(-2), dueDate: day(1) })));
    const vague = await newTask('Done, never dated');
    await moveTo(cancelled, 'Cancelled');
    for (const task of [finished, old, vague]) await moveTo(task, 'In Progress', 'Completed');
    await t.prisma.task.update({ where: { id: old.id }, data: { createdAt: startOf(addDays(today(), -100)), completedAt: startOf(addDays(today(), -91)) } });
    const shown = await refs();
    expect(shown).toEqual(expect.arrayContaining([undated.ref, finished.ref]));
    for (const task of [cancelled, old, vague]) expect(shown).not.toContain(task.ref);
  });

  it('follows a change of dates by anyone who works on the project', async () => {
    const task = await newTask('Reschedule me');
    await seun.patch(`/tasks/${task.id}`, { startDate: day(2), dueDate: day(6) }).expect(200);
    expect((await timeline()).tasks.find((x: any) => x.id === task.id)).toMatchObject({ startDate: `${day(2)}T00:00:00.000Z`, dueDate: `${day(6)}T00:00:00.000Z` });
    expect((await seun.patch(`/tasks/${task.id}`, { dueDate: day(1) }).expect(400)).body.code).toBe('INVALID_DATES');
  });
});

describe('the timeline of projects', () => {
  const portfolio = async (who: Caller, query = '') => (await who.get(`/projects/timeline${query}`).expect(200)).body;

  it('shows each person the open projects they can see, with milestones', async () => {
    expect((await portfolio(seun)).items.map((p: any) => p.key)).toEqual(['EAT']);
    expect((await portfolio(bola)).items.map((p: any) => p.key)).toEqual(['RIDE']);
    const all = await portfolio(ceo);
    expect(all.total).toBe(3);
    // All start on the same day, so the soonest to finish comes first.
    expect(all.items.map((p: any) => [p.key, p.milestones.length])).toEqual([['EAT', 2], ['BRAND', 1], ['RIDE', 1]]);
    expect((await portfolio(ceo, `?organisationId=${t.seed.organisations.get('spotride')}`)).items.map((p: any) => p.key)).toEqual(['RIDE']);
  });

  it('leaves out finished and archived projects', async () => {
    const make = async (key: string, change: object) => {
      const { body } = await ceo.post('/projects', { organisationId: t.seed.organisations.get('spot-os'), key, name: key, startDate: day(0) }).expect(201);
      await ceo.patch(`/projects/${body.id}`, change).expect(200);
    };
    await make('OVER', { status: 'COMPLETED' });
    await make('GONE', { archived: true });
    expect((await portfolio(ceo)).total).toBe(3);
  });
});

describe('trends', () => {
  const trends = async (query = '') => (await ceo.get(`/projects/trends${query}`).expect(200)).body.weeks;

  it('need permission to see every project', async () => {
    await seun.get('/projects/trends').expect(403);
  });

  it('cover twelve whole weeks, ending today', async () => {
    const weeks = await trends();
    expect(weeks).toHaveLength(12);
    expect(weeks.every((w: any) => new Date(w.start).getUTCDay() === 1)).toBe(true);
    expect(weeks[11].end.slice(0, 10)).toBe(day(0));
    for (let i = 1; i < 12; i++) expect(Date.parse(weeks[i].start) - Date.parse(weeks[i - 1].start)).toBe(7 * 86_400_000);
    for (let i = 0; i < 11; i++) expect(Date.parse(weeks[i].end) - Date.parse(weeks[i].start)).toBe(6 * 86_400_000);
  });

  it('end where the delivery figures stand today', async () => {
    const [weeks, { body: now }] = [await trends(), await ceo.get('/projects/delivery')];
    expect(weeks[11].open).toBe(now.openTasks);
    const ride = `?organisationId=${t.seed.organisations.get('spotride')}`;
    expect((await trends(ride))[11].open).toBe((await ceo.get(`/projects/delivery${ride}`)).body.openTasks);
  });

  it('put each task in its week, at the turn of the Lagos day, and cancelled work apart', async () => {
    const { body: p } = await ceo.post('/projects', { organisationId: t.seed.organisations.get('spotcloud'), key: 'WEEK', name: 'Weeks' }).expect(201);
    const only = `?organisationId=${t.seed.organisations.get('spotcloud')}`;
    const monday = new Date((await trends(only))[5].start);
    const [todo, done, cancelled] = await Promise.all(
      ['To Do', 'Completed', 'Cancelled'].map((name) => t.prisma.workflowStatus.findFirstOrThrow({ where: { projectId: p.id, name } })),
    );
    const at = (days: number, ms = 0) => new Date(startOf(addDays(monday, days)).getTime() + ms);
    const rows = [
      // Long before the first week, and still open.
      { statusId: todo!.id, createdAt: at(-300), completedAt: null },
      // Long before, and finished on the last moment of the Sunday before week 5.
      { statusId: done!.id, createdAt: at(-300), completedAt: at(0, -1) },
      // Created the moment week 5 begins; cancelled the week after.
      { statusId: cancelled!.id, createdAt: at(0), completedAt: at(8) },
      { statusId: done!.id, createdAt: at(3), completedAt: at(4) },
    ];
    await t.prisma.task.createMany({ data: rows.map((r, i) => ({ ...r, projectId: p.id, number: i + 1, position: i + 1, title: `Task ${i}` })) });
    const weeks = (await trends(only)).map((w: any) => [w.created, w.finished, w.open]);
    expect(weeks.slice(3, 8)).toEqual([[0, 0, 2], [0, 1, 1], [2, 1, 2], [0, 0, 1], [0, 0, 1]]);
    expect(weeks[0]).toEqual([0, 0, 2]);
    expect(weeks[11]).toEqual([0, 0, 1]);
  });
});

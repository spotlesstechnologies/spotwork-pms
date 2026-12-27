import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, type TestApp } from '../support/app.js';

let t: TestApp;
beforeAll(async () => {
  t = await createTestApp();
});
afterAll(() => t.close());
const GROUPS = ['COMPLETED', 'IN_PROGRESS', 'PENDING', 'BLOCKED'];

describe('task summary', () => {
  it('puts every task in one group, and each figure matches its list', async () => {
    for (const name of ['adaeze', 'chidi', 'kelechi']) {
      const who = await t.as(name);
      for (const scope of ['', `&assigneeId=${t.userId(name)}`]) {
        const { body: s } = await who.get(`/tasks/summary?${scope.slice(1)}`).expect(200);
        const totalOf = async (state: string) => (await who.get(`/tasks?state=${state}${scope}&pageSize=1`).expect(200)).body.total;
        for (const group of GROUPS) expect(s.items.find((i: any) => i.group === group)?.count ?? 0, `${name} ${group}`).toBe(await totalOf(group));
        expect(s.total).toBe(await totalOf('KEPT'));
        expect(s.overdue).toBe(await totalOf('OVERDUE'));
        expect(s.dueToday).toBe(await totalOf('DUE_TODAY'));
        expect(s.items.reduce((n: number, i: any) => n + i.count, 0)).toBe(s.total);
      }
    }
  });

  it('counts a task that waits for another as blocked, and not also as pending', async () => {
    const chidi = await t.as('chidi');
    const project = (await chidi.post('/projects', { name: 'Figures', key: 'FIG', organisationId: t.seed.organisations.get('spoteat'), departmentId: t.seed.departments.get('spoteat/Engineering') }).expect(201)).body;
    const make = async (title: string) => (await chidi.post(`/projects/${project.id}/tasks`, { title, assigneeIds: [t.userId('chidi')] }).expect(201)).body;
    const mine = async () => (await chidi.get(`/tasks/summary?assigneeId=${t.userId('chidi')}`)).body;
    const count = (s: any, group: string) => s.items.find((i: any) => i.group === group)?.count ?? 0;
    const before = await mine();
    const [first, second] = [await make('Lay the table'), await make('Serve')];
    await chidi.post(`/tasks/${second.id}/blockers`, { ref: first.ref }).expect((r: any) => expect(r.status).toBeLessThan(300));
    const after = await mine();
    expect(count(after, 'BLOCKED') - count(before, 'BLOCKED')).toBe(1);
    expect(count(after, 'PENDING') - count(before, 'PENDING')).toBe(1);
    expect(after.total - before.total).toBe(2);
    expect(after.createdLately - before.createdLately).toBe(2);
    expect((await chidi.get(`/tasks?creatorId=${t.userId('chidi')}&projectId=${project.id}`)).body.total).toBe(2);
  });
});

describe('activity', () => {
  it('tells what happened, newest first, only in projects the reader can see', async () => {
    const chidi = await t.as('chidi');
    const project = (await chidi.get('/projects?search=FIG')).body.items[0];
    const task = (await chidi.post(`/projects/${project.id}/tasks`, { title: 'Clear up' }).expect(201)).body;
    const doing = task.moves.find((m: any) => m.name === 'In Progress');
    const moved = (await chidi.post(`/tasks/${task.id}/move`, { statusId: doing.id }).expect(200)).body;
    await chidi.post(`/tasks/${task.id}/comments`, { body: 'Nearly there' }).expect((r: any) => expect(r.status).toBeLessThan(300));
    await chidi.post(`/tasks/${task.id}/move`, { statusId: moved.moves.find((m: any) => m.name === 'Completed').id }).expect(200);
    const { items, total } = (await chidi.get('/tasks/activity?pageSize=4').expect(200)).body;
    expect(items.map((i: any) => [i.taskRef, i.field, i.to, i.finished])).toEqual([
      [task.ref, 'status', 'Completed', true],
      [task.ref, 'comment', 'Nearly there', false],
      [task.ref, 'status', 'In Progress', false],
      [task.ref, 'created', null, false],
    ]);
    const second = (await chidi.get('/tasks/activity?pageSize=2&page=2')).body;
    expect(second.items.map((i: any) => i.id)).toEqual(items.slice(2).map((i: any) => i.id));
    expect(second.total).toBe(total);
    for (const name of ['bola', 'kelechi']) expect(JSON.stringify((await (await t.as(name)).get('/tasks/activity?pageSize=50')).body)).not.toContain('Clear up');
  });
});

describe('favourites and layout', () => {
  it('are personal, and a favourite opens nothing', async () => {
    const [chidi, bola] = [await t.as('chidi'), await t.as('bola')];
    const project = (await chidi.get('/projects?search=FIG')).body.items[0];
    await bola.post(`/projects/${project.id}/favourite`, { favourite: true }).expect(404);
    for (let i = 0; i < 2; i++) await chidi.post(`/projects/${project.id}/favourite`, { favourite: true }).expect(204);
    const favourites = async (who: typeof chidi) => (await who.get('/projects?favourite=true')).body.items.map((p: any) => p.name);
    expect(await favourites(chidi)).toEqual(['Figures']);
    expect(await favourites(await t.as('adaeze'))).toEqual([]);
    // Even one recorded some other way stays out of reach.
    await t.prisma.projectFavourite.create({ data: { userId: t.userId('bola'), projectId: project.id } });
    expect(await favourites(bola)).toEqual([]);
    await chidi.post(`/projects/${project.id}/favourite`, { favourite: false }).expect(204);
    expect(await favourites(chidi)).toEqual([]);
    const mine = (await (await t.as('adaeze')).get('/projects?mine=true&pageSize=100')).body;
    expect(mine.items.map((p: any) => p.name)).not.toContain('Figures');

    expect((await chidi.get('/home/layout')).body).toEqual({ order: [], hidden: [] });
    await chidi.patch('/home/layout', { order: ['tasks', 'activity'], hidden: ['calendar'] }).expect(200);
    expect((await chidi.get('/home/layout')).body).toEqual({ order: ['tasks', 'activity'], hidden: ['calendar'] });
    expect((await bola.get('/home/layout')).body.order).toEqual([]);
    await chidi.patch('/home/layout', { order: ['<script>'], hidden: [] }).expect(400);
  });
});

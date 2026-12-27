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
const newTask = async (title: string) => (await chidi.post(`/projects/${eat}/tasks`, { title }).expect(201)).body;
const lastAudit = (action: string) => t.prisma.auditLog.findFirstOrThrow({ where: { action }, orderBy: { id: 'desc' } });

describe('checklists', () => {
  it('keep their order, who ticked what, and a history', async () => {
    const task = await newTask('Pack for the visit');
    for (const text of ['Camera', ' Tripod ', 'Notebook']) await seun.post(`/tasks/${task.id}/checklist`, { text }).expect(201);
    const { checklist } = (await seun.get(`/tasks/${task.ref}`)).body;
    expect(checklist.map((i: any) => i.text)).toEqual(['Camera', 'Tripod', 'Notebook']);

    const path = `/tasks/${task.id}/checklist/${checklist[1].id}`;
    const { body } = await seun.patch(path, { done: true }).expect(200);
    expect(body.checklist[1]).toMatchObject({ done: true, doneBy: { firstName: 'Seun' }, doneAt: expect.any(String) });
    expect(body).toMatchObject({ checklistCount: 3, checklistDone: 1 });
    // Ticking it twice changes neither who did it nor the history.
    const again = (await chidi.patch(path, { done: true }).expect(200)).body;
    expect(again.checklist[1]).toEqual(body.checklist[1]);
    expect(again.activity).toHaveLength(body.activity.length);

    await chidi.patch(path, { done: false, text: 'Small tripod' }).expect(200);
    await chidi.delete(`/tasks/${task.id}/checklist/${checklist[0].id}`).expect(204);
    const after = (await seun.get(`/tasks/${task.ref}`)).body;
    expect(after.checklist.map((i: any) => [i.text, i.done, i.doneBy])).toEqual([['Small tripod', false, null], ['Notebook', false, null]]);
    expect(after.activity.slice(0, 4).map((a: any) => [a.field, a.from, a.to])).toEqual([
      ['checklist', 'Camera', null],
      ['checklistReopened', null, 'Small tripod'],
      ['checklist', 'Tripod', 'Small tripod'],
      ['checklistDone', null, 'Tripod'],
    ]);
    const card = (await seun.get(`/projects/${eat}/board`)).body.find((c: any) => c.id === task.id);
    expect(card).toMatchObject({ checklistCount: 2, checklistDone: 0 });
  });

  it('belong to one task, and to people who can work on it', async () => {
    const [mine, other] = [await newTask('One'), await newTask('Two')];
    const { body } = await chidi.post(`/tasks/${mine.id}/checklist`, { text: 'Step' }).expect(201);
    const item = body.checklist[0].id;
    await chidi.patch(`/tasks/${other.id}/checklist/${item}`, { done: true }).expect(404);
    await chidi.delete(`/tasks/${other.id}/checklist/${item}`).expect(404);
    await bola.patch(`/tasks/${mine.id}/checklist/${item}`, { done: true }).expect(404);
    await chidi.post(`/tasks/${mine.id}/checklist`, { text: '  ' }).expect(400);
    await chidi.patch(`/tasks/${mine.id}/checklist/${item}`, { text: null }).expect(400);
  });

  it('stop at 100 items', async () => {
    const task = await newTask('Endless');
    await t.prisma.checklistItem.createMany({ data: Array.from({ length: 99 }, (_, i) => ({ taskId: task.id, text: `Step ${i}`, position: i + 1 })) });
    const results = await Promise.all([1, 2].map(() => seun.post(`/tasks/${task.id}/checklist`, { text: 'One more' })));
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
  });
});

describe('mentions', () => {
  const mentions = async (who: Caller) => (await who.get('/tasks/mentions').expect(200)).body;
  const name = async (first: string) => {
    const p = await t.prisma.employeeProfile.findFirstOrThrow({ where: { userId: t.userId(first) } });
    return `@${p.firstName} ${p.lastName}`;
  };

  it('reach the people named in the comment, until they open the task', async () => {
    const task = await newTask('Ask around');
    const [zainab, before] = [await t.as('zainab'), (await mentions(seun)).unseen];
    const body = `${await name('seun')} please check with the kitchen`;
    // Zainab was picked and then taken out of the text again. People do not mention themselves.
    const mentionIds = ['seun', 'zainab', 'chidi'].map((n) => t.userId(n));
    const created = await chidi.post(`/tasks/${task.id}/comments`, { body: `${body} (${await name('chidi')})`, mentionIds }).expect(201);
    expect(created.body.comments[0].mentions.map((m: any) => m.firstName)).toEqual(['Seun']);
    expect((await mentions(zainab)).items.map((m: any) => m.taskRef)).not.toContain(task.ref);

    const seen = await mentions(seun);
    expect(seen.unseen).toBe(before + 1);
    expect(seen.items[0]).toMatchObject({ taskRef: task.ref, taskTitle: 'Ask around', projectName: 'Checkout refresh', seen: false, author: { firstName: 'Chidi' } });
    expect(seen.items[0].excerpt).toContain('please check with the kitchen');
    // Someone else opening it does not count.
    await chidi.post(`/tasks/${task.id}/mentions/seen`).expect(204);
    expect((await mentions(seun)).unseen).toBe(before + 1);
    await seun.post(`/tasks/${task.id}/mentions/seen`).expect(204);
    expect(await mentions(seun)).toMatchObject({ unseen: before, total: seen.total });
  });

  it('cannot name anyone outside the project', async () => {
    const task = await newTask('Keep it here');
    const body = `${await name('bola')} look at this`;
    const res = await chidi.post(`/tasks/${task.id}/comments`, { body, mentionIds: [t.userId('bola')] }).expect(400);
    expect(res.body.code).toBe('NOT_A_MEMBER');
    expect((await chidi.get(`/tasks/${task.ref}`)).body.comments).toEqual([]);
    await bola.post(`/tasks/${task.id}/mentions/seen`).expect(404);
  });

  it('go when the comment is deleted or the person leaves the project', async () => {
    const grace = await t.as('grace');
    const task = await newTask('Two notes');
    const body = `${await name('grace')} hello`;
    const add = () => chidi.post(`/tasks/${task.id}/comments`, { body, mentionIds: [t.userId('grace')] }).expect(201);
    await add();
    const { comments } = (await add()).body;
    expect((await mentions(grace)).total).toBe(2);
    await chidi.delete(`/tasks/${task.id}/comments/${comments[0].id}`).expect(204);
    expect((await mentions(grace)).total).toBe(1);
    await chidi.delete(`/projects/${eat}/members/${t.userId('grace')}`).expect(204);
    expect(await mentions(grace)).toMatchObject({ items: [], total: 0, unseen: 0 });
  });
});

describe('risks', () => {
  const risks = async (who: Caller, query = '') => (await who.get(`/risks?pageSize=100${query}`).expect(200)).body;
  const body = { title: 'Rain on the day', likelihood: 'HIGH', impact: 'MEDIUM' };

  it('show each person only the projects they can see, worst first', async () => {
    const keys = async (who: Caller) => [...new Set((await risks(who)).items.map((r: any) => r.project.key))].sort();
    expect(await keys(seun)).toEqual(['EAT']);
    expect(await keys(bola)).toEqual(['RIDE']);
    expect(await keys(ceo)).toEqual(['EAT', 'RIDE']);
    expect(await risks(bola, `&projectId=${eat}`)).toMatchObject({ items: [], total: 0 });
    const { items } = await risks(seun, `&projectId=${eat}`);
    expect(items.map((r: any) => [r.level, r.state])).toEqual([['HIGH', 'OPEN'], ['MEDIUM', 'OPEN'], ['LOW', 'CLOSED']]);
    expect(items.map((r: any) => r.reviewOverdue)).toEqual([false, true, false]);
  });

  it('are raised and updated by members, and deleted by managers', async () => {
    const { body: risk } = await seun.post(`/projects/${eat}/risks`, { ...body, ownerId: t.userId('zainab'), reviewDate: day(3) }).expect(201);
    expect(risk).toMatchObject({ level: 'HIGH', state: 'OPEN', owner: { firstName: 'Zainab' }, raisedBy: { firstName: 'Seun' }, closedAt: null });
    const path = `/projects/${eat}/risks/${risk.id}`;
    expect((await seun.patch(path, { likelihood: 'LOW', response: 'Hired a tent' }).expect(200)).body).toMatchObject({ level: 'LOW', impact: 'MEDIUM', response: 'Hired a tent' });
    expect((await lastAudit('project.risk_updated')).metadata).toEqual({ key: 'EAT', title: body.title, changes: { likelihood: 'LOW', response: 'changed' } });

    const closed = (await seun.patch(path, { state: 'HAPPENED' }).expect(200)).body;
    expect(closed.closedAt).toEqual(expect.any(String));
    expect((await seun.patch(path, { state: 'CLOSED', ownerId: null, reviewDate: null }).expect(200)).body).toMatchObject({ closedAt: closed.closedAt, owner: null, reviewDate: null });
    expect((await seun.patch(path, { state: 'OPEN' }).expect(200)).body.closedAt).toBeNull();
    await seun.delete(path).expect(403);
    await chidi.delete(path).expect(204);
    await chidi.patch(path, { state: 'OPEN' }).expect(404);
  });

  it('stay out of reach of other projects', async () => {
    const [risk] = (await risks(seun, `&projectId=${eat}`)).items;
    await bola.post(`/projects/${eat}/risks`, body).expect(404);
    await bola.patch(`/projects/${ride}/risks/${risk.id}`, { title: 'Taken' }).expect(404);
    await bola.delete(`/projects/${ride}/risks/${risk.id}`).expect(404);
    expect((await chidi.post(`/projects/${eat}/risks`, { ...body, ownerId: t.userId('bola') }).expect(400)).body.code).toBe('NOT_A_MEMBER');
    await chidi.post(`/projects/${eat}/risks`, { ...body, impact: 'HUGE' }).expect(400);
  });

  it('lose their owner when that person leaves or only watches', async () => {
    const { body: risk } = await chidi.post(`/projects/${eat}/risks`, { ...body, ownerId: t.userId('kelechi') }).expect(201);
    await chidi.post(`/projects/${eat}/members`, { userId: t.userId('kelechi'), role: 'VIEWER' }).expect(200);
    const kelechi = await t.as('kelechi');
    expect((await risks(kelechi, `&projectId=${eat}`)).items.find((r: any) => r.id === risk.id).owner).toBeNull();
    await kelechi.post(`/projects/${eat}/risks`, body).expect(403);
    await chidi.post(`/projects/${eat}/members`, { userId: t.userId('kelechi'), role: 'MEMBER' }).expect(200);
  });

  it('are counted on the dashboard exactly as the list shows them', async () => {
    const { highRisks } = (await ceo.get('/projects/delivery').expect(200)).body;
    expect(highRisks).toBeGreaterThan(0);
    expect((await risks(ceo, '&state=OPEN&level=HIGH')).total).toBe(highRisks);
  });
});

describe('budgets', () => {
  const cost = { category: 'TRAVEL', description: 'Taxi to the kitchen', amount: 0.1, spentOn: day(0) };
  const newProject = async (key: string) =>
    (await ceo.post('/projects', { organisationId: t.seed.organisations.get('spot-os'), key, name: `Budget ${key}` }).expect(201)).body.id as string;

  it('are seen by managers only', async () => {
    for (const path of [`/projects/${eat}/budget`, `/projects/${eat}/budget/costs`]) {
      await seun.get(path).expect(403);
      await bola.get(path).expect(404);
      await chidi.get(path).expect(200);
      await ceo.get(path).expect(200);
    }
    await seun.post(`/projects/${eat}/budget`, { currency: 'NGN', amount: 1 }).expect(403);
    await seun.post(`/projects/${eat}/budget/costs`, cost).expect(403);
    // Nor do they leak through the project itself.
    expect(JSON.stringify((await seun.get(`/projects/${eat}`)).body)).not.toMatch(/budget|4500000/i);
  });

  it('add up exactly, by category', async () => {
    const id = await newProject('SUMS');
    const url = `/projects/${id}/budget`;
    expect((await ceo.get(url)).body).toEqual({ currency: null, amount: null, spent: 0, remaining: null, costCount: 0, byCategory: [] });
    expect((await ceo.post(`${url}/costs`, cost).expect(409)).body.code).toBe('NO_BUDGET');
    await ceo.post(url, { currency: 'USD', amount: 1 }).expect(200);
    // 0.1 + 0.2 is where floating point goes wrong.
    await ceo.post(`${url}/costs`, cost).expect(201);
    await ceo.post(`${url}/costs`, { ...cost, amount: 0.2 }).expect(201);
    const { body } = await ceo.post(`${url}/costs`, { ...cost, category: 'PEOPLE', amount: 0.75 }).expect(201);
    expect(body).toEqual({
      currency: 'USD',
      amount: 1,
      spent: 1.05,
      remaining: -0.05,
      costCount: 3,
      byCategory: [{ category: 'PEOPLE', amount: 0.75 }, { category: 'TRAVEL', amount: 0.3 }],
    });
  });

  it('keep their currency once money is spent, and a record of every change', async () => {
    const id = await newProject('CURR');
    const url = `/projects/${id}/budget`;
    await ceo.post(url, { currency: 'USD', amount: 500 }).expect(200);
    await ceo.post(url, { currency: 'NGN', amount: 750_000 }).expect(200);
    await ceo.post(`${url}/costs`, { ...cost, amount: 1000 }).expect(201);
    expect((await ceo.post(url, { currency: 'USD', amount: 500 }).expect(409)).body.code).toBe('CURRENCY_FIXED');
    await ceo.post(url, { currency: 'NGN', amount: 800_000 }).expect(200);
    expect((await lastAudit('project.budget_set')).metadata).toEqual({ key: 'CURR', currency: 'NGN', amount: 800_000, from: { currency: 'NGN', amount: 750_000 } });

    const [{ id: costId }] = (await ceo.get(`${url}/costs`)).body.items;
    expect((await ceo.patch(`${url}/costs/${costId}`, { amount: 1200.55 }).expect(200)).body.remaining).toBe(798_799.45);
    expect((await lastAudit('project.cost_updated')).metadata).toMatchObject({ from: 1000, changes: { amount: 1200.55 } });
    await chidi.delete(`/projects/${eat}/budget/costs/${costId}`).expect(404);
    await ceo.delete(`${url}/costs/${costId}`).expect(204);
    expect((await ceo.get(url)).body).toMatchObject({ spent: 0, remaining: 800_000 });
  });

  it('refuse impossible amounts and dates, and changes to an archived project', async () => {
    const id = await newProject('LIMIT');
    const url = `/projects/${id}/budget`;
    for (const amount of [0, -5, 1.005, '100', 1e12, null]) await ceo.post(url, { currency: 'NGN', amount }).expect(400);
    await ceo.post(url, { currency: 'BTC', amount: 5 }).expect(400);
    await ceo.post(url, { currency: 'NGN', amount: 999_999_999_999.99 }).expect(200);
    expect((await ceo.get(url)).body.amount).toBe(999_999_999_999.99);
    expect((await ceo.post(`${url}/costs`, { ...cost, spentOn: day(1) }).expect(400)).body.code).toBe('FUTURE_COST');
    await ceo.patch(`/projects/${id}`, { archived: true }).expect(200);
    expect((await ceo.post(`${url}/costs`, cost).expect(409)).body.code).toBe('PROJECT_ARCHIVED');
    await ceo.get(url).expect(200);
    await expect(t.prisma.projectBudget.update({ where: { projectId: id }, data: { amount: -1 } })).rejects.toThrow();
  });
});

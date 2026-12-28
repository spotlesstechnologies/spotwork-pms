import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addDays, today } from '../../src/common/company-day.js';
import { RemindersService } from '../../src/notifications/reminders.service.js';
import { createTestApp, type TestApp } from '../support/app.js';

let t: TestApp;
type Caller = Awaited<ReturnType<TestApp['as']>>;
let hr: Caller;
beforeAll(async () => {
  t = await createTestApp();
  hr = await t.as('halima');
});
afterAll(() => t.close());

const day = (n: number) => addDays(today(), n).toISOString().slice(0, 10);
const start = (userId: string, kind: 'JOINING' | 'LEAVING', on = day(20)) => hr.post('/staff-checklists', { userId, kind, day: on });

describe('a checklist for someone who joins', () => {
  it('gives each their own steps, and tells them once', async () => {
    const seun = t.userId('seun');
    const { managerId } = await t.prisma.employeeProfile.findUniqueOrThrow({ where: { userId: seun } });
    const { body } = await start(seun, 'JOINING').expect(201);
    expect(body).toMatchObject({ kind: 'JOINING', person: { id: seun }, owner: { id: t.userId('halima') }, total: 9, done: 0, overdue: 0 });
    const of = (title: string) => body.steps.find((s: any) => s.title === title);
    expect(of('Complete your profile')).toMatchObject({ assignee: { id: seun }, dueDate: `${day(20)}T00:00:00.000Z` });
    expect(of('Plan the first week')).toMatchObject({ assignee: { id: managerId }, dueDate: `${day(19)}T00:00:00.000Z` });
    expect((await start(seun, 'JOINING').expect(409)).body.code).toBe('CHECKLIST_RUNNING');

    const me = await t.as('seun', 'WORKSPACE');
    const mine = (await me.get('/staff-checklists/mine').expect(200)).body;
    expect(mine.items.map((s: any) => s.title)).toEqual(['Complete your profile', 'Read the company policies']);
    expect(mine.items[0].about).toBeNull();
    expect(await t.prisma.notification.count({ where: { userId: seun, link: '/checklists' } })).toBe(1);

    // Their own steps only: no list, no other step, no other date or person.
    await me.get(`/staff-checklists/${body.id}`).expect(403);
    await me.patch(`/staff-checklists/steps/${of('Get the contract signed').id}`, { done: true }).expect(404);
    await me.patch(`/staff-checklists/steps/${mine.items[0].id}`, { dueDate: day(40) }).expect(403);
    await me.patch(`/staff-checklists/steps/${mine.items[0].id}`, { done: true, note: 'All filled in' }).expect(204);
    const after = (await hr.get(`/staff-checklists/${body.id}`).expect(200)).body;
    expect(after.done).toBe(1);
    expect(after.steps.find((s: any) => s.id === mine.items[0].id)).toMatchObject({ doneBy: { id: seun }, note: 'All filled in' });
  });

  it('moves what is not done along with the day, and never into the past', async () => {
    const { items } = (await hr.get('/staff-checklists').expect(200)).body;
    const id = items[0].id;
    const moved = (await hr.patch(`/staff-checklists/${id}`, { day: day(2) }).expect(200)).body;
    const at = (title: string) => moved.steps.find((s: any) => s.title === title).dueDate.slice(0, 10);
    expect(at('Read the company policies')).toBe(day(5));
    expect(at('Get the contract signed')).toBe(day(0));
    // Done already, so its date is history.
    expect(at('Complete your profile')).toBe(day(20));
  });

  it('tells the owner when the last step is done, and can be finished and opened again', async () => {
    const id = (await hr.get('/staff-checklists').expect(200)).body.items[0].id;
    const ids = async () => (await hr.get(`/staff-checklists/${id}`)).body.steps.filter((s: any) => !s.doneAt).map((s: any) => s.id);
    const [last, ...rest] = await ids();
    await hr.patch(`/staff-checklists/steps/${last}`, { assigneeId: t.userId('chidi') }).expect(204);
    for (const step of rest) await hr.patch(`/staff-checklists/steps/${step}`, { done: true }).expect(204);
    const told = { userId: t.userId('halima'), link: `/checklists/${id}` };
    expect(await t.prisma.notification.count({ where: told })).toBe(0);
    await (await t.as('chidi', 'WORKSPACE')).patch(`/staff-checklists/steps/${last}`, { done: true }).expect(204);
    expect(await t.prisma.notification.count({ where: told })).toBe(1);

    await hr.patch(`/staff-checklists/${id}`, { closed: true }).expect(200);
    expect((await hr.patch(`/staff-checklists/steps/${last}`, { done: false }).expect(409)).body.code).toBe('CHECKLIST_CLOSED');
    expect((await hr.get('/staff-checklists?closed=true')).body.total).toBe(1);
    await hr.patch(`/staff-checklists/${id}`, { closed: false }).expect(200);
    await hr.patch(`/staff-checklists/${id}`, { closed: true }).expect(200);
  });
});

describe('who may do what', () => {
  it('keeps checklists to those who manage the records of the person, and never their own', async () => {
    await start(t.userId('halima'), 'LEAVING').expect(404);
    for (const name of ['ngozi', 'seun', 'chidi']) await (await t.as(name)).post('/staff-checklists', { userId: t.userId('zainab'), kind: 'JOINING', day: day(1) }).expect(403);
    await start(t.userId('zainab'), 'JOINING', '2031-01-01').expect(400);
    const actions = await t.prisma.auditLog.findMany({ where: { action: { startsWith: 'staff_checklist.' } }, select: { action: true } });
    expect(actions.map((a) => a.action)).toEqual(expect.arrayContaining(['staff_checklist.started', 'staff_checklist.updated', 'staff_checklist.step_done']));
  });
});

describe('the steps of a company', () => {
  it('come from the nearest company above, and change only checklists started later', async () => {
    const seat = await t.prisma.membership.findFirstOrThrow({ where: { userId: t.userId('zainab'), isPrimary: true }, include: { organisation: true } });
    const parentId = seat.organisation.parentId!;
    const read = async (organisationId: string) => (await hr.get(`/staff-checklists/template?organisationId=${organisationId}&kind=JOINING`).expect(200)).body;
    expect(await read(seat.organisationId)).toMatchObject({ from: null, canChange: true });
    const step = (more: object) => ({ title: 'Order a badge', detail: '', who: 'HR', days: -2, ...more });
    const save = (organisationId: string, steps: object[]) => hr.post('/staff-checklists/template', { organisationId, kind: 'JOINING', steps });
    await save(parentId, [step({})]).expect(200);
    expect(await read(seat.organisationId)).toMatchObject({ steps: [{ title: 'Order a badge' }], from: expect.any(String) });
    expect((await save(seat.organisationId, [step({ who: 'SOMEONE' })]).expect(400)).body.code).toBe('INVALID_PERSON');
    await save(seat.organisationId, [step({ who: 'SOMEONE', someoneId: t.userId('musa') }), step({ title: 'Say hello', who: 'MANAGER' })]).expect(200);
    const { body } = await start(t.userId('zainab'), 'JOINING').expect(201);
    expect(body.steps.map((s: any) => s.title).sort()).toEqual(['Order a badge', 'Say hello']);
    expect(body.steps.find((s: any) => s.title === 'Order a badge').assignee.id).toBe(t.userId('musa'));
    await save(seat.organisationId, []).expect(200);
    expect((await read(seat.organisationId)).steps).toHaveLength(1);
    expect((await hr.get(`/staff-checklists/${body.id}`)).body.total).toBe(2);
  });
});

describe('handing over', () => {
  it('moves people, projects and tasks with the rights of whoever asks, and names what stayed', async () => {
    const [chidi, amara] = [t.userId('chidi'), t.userId('amara')];
    const { id } = (await start(chidi, 'LEAVING').expect(201)).body;
    const project = await t.prisma.project.findFirstOrThrow({ where: { ownerId: chidi, archivedAt: null } });
    const open = { archivedAt: null, assignees: { some: { userId: chidi } } };
    const tasks = () => t.prisma.task.count({ where: { projectId: project.id, status: { category: { notIn: ['DONE', 'CANCELLED'] } }, assignees: open.assignees } });
    // At least one task of his that somebody else shares.
    const shared = await t.prisma.task.findFirstOrThrow({ where: { projectId: project.id, status: { category: { notIn: ['DONE', 'CANCELLED'] } } } });
    await t.prisma.taskAssignee.deleteMany({ where: { taskId: shared.id } });
    await t.prisma.projectMember.createMany({ data: [{ projectId: project.id, userId: t.userId('seun'), role: 'MEMBER' }], skipDuplicates: true });
    await t.prisma.taskAssignee.createMany({ data: [chidi, t.userId('seun')].map((userId) => ({ taskId: shared.id, projectId: project.id, userId })) });
    const reports = await t.prisma.employeeProfile.count({ where: { managerId: chidi, user: { status: { not: 'DEACTIVATED' } } } });
    expect(reports).toBeGreaterThan(0);

    const seen = (await hr.get(`/staff-checklists/${id}/handover`).expect(200)).body;
    expect(seen.reports).toHaveLength(reports);
    // HR does not see projects, only that there are some.
    expect(seen).toMatchObject({ projects: [], openTasks: 0 });
    expect(seen.hiddenProjects).toBeGreaterThan(0);
    expect(seen.hiddenTasks).toBeGreaterThan(0);
    await (await t.as('seun', 'WORKSPACE')).get(`/staff-checklists/${id}/handover`).expect(404);

    const all = { toId: amara, reports: true, projects: true, tasks: true };
    await hr.post(`/staff-checklists/${id}/handover`, { ...all, toId: chidi }).expect(400);
    const byHr = (await hr.post(`/staff-checklists/${id}/handover`, all).expect(200)).body;
    expect(byHr).toMatchObject({ projects: 0, tasks: 0 });
    // Nobody becomes their own manager.
    const amaraReported = (await t.prisma.employeeProfile.findUniqueOrThrow({ where: { userId: amara } })).managerId === chidi;
    expect(byHr.reports).toBe(reports - (amaraReported ? 1 : 0));
    expect(byHr.left).toHaveLength(amaraReported ? 1 : 0);
    expect(await tasks()).toBeGreaterThan(0);

    // The line manager, with authority over projects.
    const ngozi = t.userId('ngozi');
    await t.prisma.employeeProfile.update({ where: { userId: chidi }, data: { managerId: ngozi } });
    const boss = await t.as('ngozi', 'WORKSPACE');
    expect((await boss.get('/staff-checklists/mine').expect(200)).body.leaving).toEqual([expect.objectContaining({ checklistId: id })]);
    expect((await boss.get(`/staff-checklists/${id}/handover`).expect(200)).body.projects.map((p: any) => p.id)).toContain(project.id);
    const moved = (await boss.post(`/staff-checklists/${id}/handover`, { ...all, reports: false }).expect(200)).body;
    expect(moved).toMatchObject({ reports: 0, left: [] });
    expect(moved.projects).toBeGreaterThan(0);
    expect(await tasks()).toBe(0);
    expect((await t.prisma.project.findUniqueOrThrow({ where: { id: project.id } })).ownerId).toBe(amara);
    const on = await t.prisma.taskAssignee.findMany({ where: { taskId: shared.id }, select: { userId: true } });
    expect(on.map((a) => a.userId).sort()).toEqual([amara, t.userId('seun')].sort());
    // The account is as it was.
    expect((await t.prisma.user.findUniqueOrThrow({ where: { id: chidi } })).status).toBe('ACTIVE');
  });
});

it('reminds of a step on its day and once when it is late', async () => {
  const step = await t.prisma.staffStep.findFirstOrThrow({ where: { doneAt: null, checklist: { closedAt: null }, assignee: { status: 'ACTIVE' } } });
  const reminders = t.app.get<unknown>(RemindersService) as { staffSteps(day: Date): Promise<unknown[]>; send(list: unknown[]): Promise<void> };
  const count = () => t.prisma.notification.count({ where: { key: { startsWith: 'step:', contains: step.id } } });
  for (const [offset, expected] of [[0, 1], [0, 1], [1, 2], [2, 2]] as const) {
    await reminders.send(await reminders.staffSteps(addDays(step.dueDate, offset)));
    expect(await count()).toBe(expected);
  }
});

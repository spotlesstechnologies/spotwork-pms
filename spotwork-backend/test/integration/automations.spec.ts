import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AutomationRunnerService } from '../../src/automations/automation-runner.service.js';
import { addDays, today } from '../../src/common/company-day.js';
import { WorkEventsService } from '../../src/integrations/work-events.service.js';
import { createTestApp, type TestApp } from '../support/app.js';

type Caller = Awaited<ReturnType<TestApp['as']>>;
let t: TestApp;
let chidi: Caller, seun: Caller, bola: Caller, ngozi: Caller;
let project: { id: string; key: string; organisationId: string; ownerId: string };
let statuses: Map<string, string>;
let runner: AutomationRunnerService;
let events: WorkEventsService;

beforeAll(async () => {
  t = await createTestApp();
  [chidi, seun, bola, ngozi] = await Promise.all([t.as('chidi'), t.as('seun'), t.as('bola'), t.as('ngozi')]);
  project = await t.prisma.project.findFirstOrThrow({ where: { archivedAt: null, ownerId: t.userId('chidi'), members: { some: { userId: t.userId('seun'), role: 'MEMBER' } } } });
  statuses = new Map((await t.prisma.workflowStatus.findMany({ where: { projectId: project.id } })).map((s) => [s.name, s.id]));
  runner = t.app.get(AutomationRunnerService);
  events = t.app.get(WorkEventsService);
  await events.run();
});
afterAll(() => t.close());

const day = (n: number) => addDays(today(), n).toISOString().slice(0, 10);
const build = async (more: object, by = chidi) => (await by.post('/automations', { projectId: project.id, name: 'Test rule', conditions: [], ...more }).expect(201)).body;
const drop = (a: { id: string }) => chidi.delete(`/automations/${a.id}`).expect(204);
const newTask = async (title: string, more: object = {}) => (await chidi.post(`/projects/${project.id}/tasks`, { title, ...more }).expect(201)).body;
const read = async (task: { id: string }) => (await chidi.get(`/tasks/${task.id}`).expect(200)).body;
const runs = async (a: { id: string }) => (await chidi.get(`/automations/${a.id}/runs`).expect(200)).body.items;
const told = (name: string, title: string) => t.prisma.notification.count({ where: { userId: t.userId(name), title: { contains: title } } });

describe('something happens', () => {
  it('does each action in turn, when the conditions hold, and the history says so', async () => {
    const rule = await build({
      name: 'Urgent bugs',
      trigger: { kind: 'task.created' },
      conditions: [{ kind: 'TYPE', values: ['BUG'] }, { kind: 'PRIORITY', values: ['HIGH', 'URGENT'] }],
      actions: [{ kind: 'ASSIGN', userIds: [t.userId('seun')] }, { kind: 'COMMENT', text: 'Please look at {task} first' }, { kind: 'NOTIFY', audience: 'OWNER', text: 'A bad bug: {task}' }],
    });
    const [bug, plain] = [await newTask('It crashes', { type: 'BUG', priority: 'URGENT' }), await newTask('Tidy up')];
    await events.run();
    const after = await read(bug);
    expect(after.assignees.map((p: any) => p.id)).toEqual([t.userId('seun')]);
    expect(after.comments[0]).toMatchObject({ body: `Please look at ${bug.ref} first`, automation: 'Urgent bugs' });
    expect(after.activity.find((a: any) => a.field === 'assignees').automation).toBe('Urgent bugs');
    expect(after.activity.find((a: any) => a.field === 'created').automation).toBeNull();
    expect(await told('chidi', `A bad bug: ${bug.ref}`)).toBe(1);
    expect((await read(plain)).comments).toEqual([]);
    expect(await runs(rule)).toMatchObject([{ state: 'SKIPPED', about: plain.ref }, { state: 'DONE', about: bug.ref, steps: ['Given to Seun Alabi', 'Comment written', 'Told 1 person'] }]);
    await drop(rule);
  });

  it('waits for the chosen status, and moves only as the workflow allows', async () => {
    const rule = await build({ trigger: { kind: 'task.status', statusId: statuses.get('Testing') }, actions: [{ kind: 'STATUS', statusId: statuses.get('Completed') }] });
    const task = await newTask('Almost done');
    await chidi.post(`/tasks/${task.id}/move`, { statusId: statuses.get('In Progress') }).expect((r) => expect(r.status).toBeLessThan(300));
    await events.run();
    expect(await runs(rule)).toEqual([]);
    await chidi.post(`/tasks/${task.id}/move`, { statusId: statuses.get('Testing') }).expect((r) => expect(r.status).toBeLessThan(300));
    await events.run();
    const [failed] = await runs(rule);
    expect(failed).toMatchObject({ state: 'FAILED', steps: [] });
    expect(failed.error).toContain('does not allow that move from Testing');
    expect(await told('chidi', 'The automation Test rule failed')).toBe(1);

    // Moved on by hand to where the step is allowed, and tried again.
    await chidi.post(`/tasks/${task.id}/move`, { statusId: statuses.get('Approved') });
    await seun.post(`/automations/runs/${failed.id}/again`).expect(403);
    await chidi.post(`/automations/runs/${failed.id}/again`).expect(204);
    await runner.work();
    expect((await runs(rule))[0]).toMatchObject({ state: 'DONE', steps: ['Moved to Completed'] });
    expect((await read(task)).status.name).toBe('Completed');
    await chidi.post(`/automations/runs/${failed.id}/again`).expect(409);
    await drop(rule);
  });

  it('cannot set itself off for ever', async () => {
    const rule = await build({ trigger: { kind: 'task.created' }, actions: [{ kind: 'CREATE_TASK', text: 'Follow {task}', dueInDays: 3 }] });
    const first = await newTask('Begin');
    for (let i = 0; i < 6; i++) await events.run();
    expect((await runs(rule)).length).toBe(3);
    expect(await t.prisma.task.findFirst({ where: { projectId: project.id, title: `Follow ${first.ref}` } })).toMatchObject({ dueDate: addDays(today(), 3) });
    await drop(rule);
  });

  it('creates a task from an approved request, once it is approved', async () => {
    const type = await t.prisma.requestType.findFirstOrThrow({ where: { confidential: false, purpose: 'GENERAL', archivedAt: null } });
    const settings = { trigger: { kind: 'request.approved', requestTypeId: type.id }, actions: [{ kind: 'CREATE_TASK', text: '{request}' }] };
    await chidi.post('/automations', { projectId: project.id, name: 'From requests', conditions: [], ...settings }).expect(403);
    const rule = await build({ name: 'From requests', ...settings }, ngozi);
    const request = await t.prisma.workRequest.create({ data: { purpose: 'GENERAL', typeId: type.id, requesterId: t.userId('seun'), title: 'A new test phone', status: 'PENDING', approverId: t.userId('chidi') } });
    const approve = () => t.prisma.requestEvent.create({ data: { requestId: request.id, actorId: t.userId('chidi'), action: 'APPROVED' } });
    await approve();
    await events.run();
    expect(await runs(rule)).toEqual([]);
    await t.prisma.workRequest.update({ where: { id: request.id }, data: { status: 'APPROVED', approverId: null } });
    await approve();
    await events.run();
    expect(await t.prisma.task.count({ where: { projectId: project.id, title: `#${request.number} A new test phone` } })).toBe(1);
    await drop(rule);
  });
});

describe('dates and the clock', () => {
  it('tells once of what is late, near or stuck', async () => {
    const tell = (text: string) => [{ kind: 'NOTIFY', audience: 'ASSIGNEES', text }];
    const rules = [
      await build({ name: 'Near', trigger: { kind: 'task.dueSoon', days: 2 }, actions: tell('{task} is near') }),
      await build({ name: 'Late', trigger: { kind: 'task.overdue', days: 2 }, actions: [{ kind: 'PRIORITY', priority: 'URGENT' }] }),
      await build({ name: 'Stuck', trigger: { kind: 'task.blocked', days: 3 }, actions: [{ kind: 'NOTIFY', audience: 'MANAGERS', text: '{task} is stuck' }] }),
      await build({ name: 'Milestone', trigger: { kind: 'milestone.late' }, actions: [{ kind: 'NOTIFY', audience: 'OWNER', text: '{milestone} is late' }] }),
    ];
    const near = await newTask('Near', { dueDate: day(1), assigneeIds: [t.userId('seun')] });
    const late = await newTask('Late', { dueDate: day(-2) });
    const lateYesterday = await newTask('Only just late', { dueDate: day(-1) });
    const stuck = await newTask('Stuck');
    await t.prisma.task.update({ where: { id: stuck.id }, data: { statusId: statuses.get('Blocked') } });
    await t.prisma.taskActivity.updateMany({ where: { taskId: stuck.id }, data: { createdAt: addDays(new Date(), -4) } });
    await t.prisma.milestone.create({ data: { projectId: project.id, name: 'Beta week', dueDate: addDays(today(), -1) } });
    await events.run();
    for (let i = 0; i < 2; i++) {
      await runner.lookAtDates();
      await runner.work();
    }
    expect(await told('seun', `${near.ref} is near`)).toBe(1);
    expect((await read(late)).priority).toBe('URGENT');
    expect((await read(lateYesterday)).priority).toBe('MEDIUM');
    expect(await told('chidi', `${stuck.ref} is stuck`)).toBe(1);
    expect(await told('chidi', 'Beta week is late')).toBe(1);
    for (const r of rules) await drop(r);
  });

  it('writes a summary at its hour, but not for an hour before it existed', async () => {
    const rule = await build({ name: 'Weekly', trigger: { kind: 'schedule', repeat: 'WEEKLY', weekday: 1, hour: 8 }, actions: [{ kind: 'SUMMARY', audience: 'MANAGERS' }] });
    const monday = new Date('2099-01-05T07:30:00Z');
    await runner.lookAtDates(new Date(Date.now() - 86_400_000));
    expect(await runs(rule)).toEqual([]);
    await runner.lookAtDates(monday);
    await runner.lookAtDates(new Date(monday.getTime() + 3_600_000));
    await runner.work();
    expect(await runs(rule)).toMatchObject([{ state: 'DONE', about: '' }]);
    expect(await t.prisma.notification.findFirst({ where: { userId: t.userId('chidi'), title: { startsWith: 'Summary of' } } })).toMatchObject({ topic: 'REPORTS', detail: expect.stringMatching(/^\d+ open, \d+ overdue, \d+ blocked, \d+ finished/) });
    await drop(rule);
  });
});

describe('who may', () => {
  it('is built by managers, seen by the people of the project, and hidden from others', async () => {
    const body = { projectId: project.id, name: 'Mine', trigger: { kind: 'task.created' }, conditions: [], actions: [{ kind: 'COMMENT', text: 'Hello' }] };
    await seun.post('/automations', body).expect(403);
    await bola.post('/automations', body).expect(404);
    const rule = await build(body);
    expect((await seun.get(`/automations?projectId=${project.id}`).expect(200)).body.items).toMatchObject([{ id: rule.id, canEdit: false }]);
    expect((await seun.get('/automations').expect(200)).body.items.map((a: any) => a.id)).not.toContain(rule.id);
    await bola.get(`/automations?projectId=${project.id}`).expect(404);
    await bola.get(`/automations/${rule.id}/runs`).expect(404);
    await seun.patch(`/automations/${rule.id}`, { version: rule.version, enabled: false }).expect(403);
    await drop(rule);
  });

  it('refuses people, statuses and labels from elsewhere, and what makes no sense', async () => {
    const other = await t.prisma.workflowStatus.findFirstOrThrow({ where: { projectId: { not: project.id } } });
    const bad = async (more: object, code = 'INVALID_AUTOMATION') => {
      const { body } = await chidi.post('/automations', { projectId: project.id, name: 'Bad', conditions: [], trigger: { kind: 'task.created' }, actions: [{ kind: 'COMMENT', text: 'Hi' }], ...more }).expect(400);
      expect(body.code).toBe(code);
    };
    await bad({ actions: [{ kind: 'STATUS', statusId: other.id }] });
    await bad({ actions: [{ kind: 'ASSIGN', userIds: [t.userId('bola')] }] }, 'NOT_A_MEMBER');
    await bad({ conditions: [{ kind: 'LABEL', values: ['x'] }] });
    await bad({ trigger: { kind: 'schedule' } });
    await bad({ actions: [] }, 'VALIDATION_FAILED');
  });

  it('stops when whoever answers for it no longer manages the project, and another can take it over', async () => {
    const rule = await build({ trigger: { kind: 'task.created' }, actions: [{ kind: 'COMMENT', text: 'Hello' }] });
    await t.prisma.automation.update({ where: { id: rule.id }, data: { ownerId: t.userId('seun') } });
    const task = await newTask('Without its owner');
    await events.run();
    expect((await runs(rule))[0]).toMatchObject({ state: 'FAILED', error: expect.stringContaining('no longer manages') });
    expect((await read(task)).comments).toEqual([]);
    const off = (await chidi.patch(`/automations/${rule.id}`, { version: rule.version, enabled: false }).expect(200)).body;
    await chidi.patch(`/automations/${rule.id}`, { version: rule.version, enabled: true }).expect(409);
    const on = (await chidi.patch(`/automations/${rule.id}`, { version: off.version, enabled: true }).expect(200)).body;
    expect(on).toMatchObject({ enabled: true, failures: 0, owner: { id: t.userId('chidi') } });
    await drop(rule);
  });

  it('switches itself off after ten failures in a row', async () => {
    const rule = await build({ name: 'Broken', trigger: { kind: 'task.created' }, actions: [{ kind: 'STATUS', statusId: statuses.get('Completed') }] });
    await t.prisma.automation.update({ where: { id: rule.id }, data: { failures: 9 } });
    await newTask('The tenth');
    await events.run();
    expect((await chidi.get(`/automations?projectId=${project.id}`)).body.items[0]).toMatchObject({ enabled: false, failures: 10 });
    expect(await told('chidi', 'Broken was switched off')).toBe(1);
    await drop(rule);
  });
});

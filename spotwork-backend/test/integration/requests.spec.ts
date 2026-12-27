import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addDays, today } from '../../src/common/company-day.js';
import { RemindersService } from '../../src/notifications/reminders.service.js';
import { createTestApp, type TestApp } from '../support/app.js';

let t: TestApp;
beforeAll(async () => {
  t = await createTestApp();
});
afterAll(() => t.close());

const typeId = async (name: string) => (await t.prisma.requestType.findFirstOrThrow({ where: { name } })).id;
const send = async (name: string, type: string, rest: object = {}) => {
  const who = await t.as(name, 'WORKSPACE');
  const res = await who.post('/requests', { typeId: await typeId(type), title: `${type} for ${name}`, ...rest });
  return { who, res, id: res.body.id as string };
};
const decide = async (name: string, id: string, decision: string, version: number, note?: string) => (await t.as(name)).post(`/requests/${id}/decision`, { decision, version, note });
const told = (name: string) => t.prisma.notification.findMany({ where: { userId: t.userId(name), topic: 'APPROVALS' }, orderBy: { id: 'asc' } });
const waiting = async (name: string) => (await (await t.as(name)).get('/requests?pageSize=100')).body.items.map((r: any) => r.id);
const day = (n: number) => addDays(today(), n).toISOString().slice(0, 10);

describe('a request', () => {
  it('goes from one approver to the next, and tells whoever asked', async () => {
    const { who, res, id } = await send('seun', 'Purchase', { amount: 120_000.5, details: 'A second screen', neededBy: day(9) });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ status: 'PENDING', typeName: 'Purchase', amount: 120_000.5, currency: 'NGN', version: 1, canDecide: false, canWithdraw: true, canEscalate: false, waitingFor: { firstName: 'Amara' } });
    expect(res.body.steps.map((s: any) => [s.name, s.approver.firstName, s.state])).toEqual([['Line manager', 'Amara', 'WAITING'], ['Operations', 'Ngozi', 'WAITING'], ['Final approval', 'Adaeze', 'WAITING']]);
    expect((await told('amara')).at(-1)).toMatchObject({ title: `Seun Alabi needs your decision on request #${res.body.number}`, detail: 'Purchase', link: `/requests/${id}` });
    expect(await waiting('amara')).toContain(id);
    expect(await waiting('ngozi')).not.toContain(id);
    // Not before their turn, and never by whoever asked.
    expect((await decide('ngozi', id, 'APPROVE', 1)).status).toBe(403);
    expect((await decide('seun', id, 'APPROVE', 1)).body.code).toBe('OWN_REQUEST');
    expect((await decide('amara', id, 'APPROVE', 1)).body).toMatchObject({ status: 'PENDING', waitingFor: { firstName: 'Ngozi' }, version: 2 });
    expect(await waiting('ngozi')).toContain(id);
    expect((await decide('ngozi', id, 'APPROVE', 2, 'Within budget')).status).toBe(200);
    expect((await decide('adaeze', id, 'APPROVE', 3)).body).toMatchObject({ status: 'APPROVED', waitingFor: null });
    expect((await told('seun')).at(-1)!.title).toBe(`Adaeze Obi approved your request #${res.body.number}`);
    const done = (await who.get(`/requests/${id}`).expect(200)).body;
    expect(done.history.map((e: any) => [e.actor.firstName, e.action])).toEqual([['Seun', 'SUBMITTED'], ['Amara', 'APPROVED'], ['Ngozi', 'APPROVED'], ['Adaeze', 'APPROVED']]);
    expect((await who.post(`/requests/${id}/withdraw`).expect(409)).body.code).toBe('ALREADY_DECIDED');
    expect((await decide('adaeze', id, 'REJECT', 4, 'Second thoughts')).body.code).toBe('NOT_WAITING');
    expect(await t.prisma.auditLog.count({ where: { resourceId: id, action: { in: ['request.submitted', 'request.stage_approved', 'request.approved'] } } })).toBe(4);
  });

  it('is sent back, changed, and starts again', async () => {
    const { who, id } = await send('seun', 'Expense', { amount: 9000 });
    expect((await decide('amara', id, 'CHANGES', 1)).body.code).toBe('REASON_NEEDED');
    expect((await decide('amara', id, 'CHANGES', 1, 'Add the receipt')).body.status).toBe('CHANGES');
    expect((await who.get('/requests/counts')).body).toMatchObject({ changes: 1 });
    const file = (await who.upload('receipt.txt', 'paid').expect(201)).body.id;
    await (await t.as('amara')).post(`/requests/${id}/resubmit`, { title: 'Mine now' }).expect(403);
    const again = (await who.post(`/requests/${id}/resubmit`, { title: 'Taxi to the client', amount: 8500, fileIds: [file] }).expect(200)).body;
    expect(again).toMatchObject({ status: 'PENDING', title: 'Taxi to the client', amount: 8500, version: 3, waitingFor: { firstName: 'Amara' }, files: [{ name: 'receipt.txt' }] });
    // Decided on what was read, not on what it became.
    expect((await decide('amara', id, 'APPROVE', 1)).body.code).toBe('REQUEST_CHANGED');
    expect((await decide('amara', id, 'REJECT', 3, 'Use the company driver')).body.status).toBe('REJECTED');
    await (await t.as('amara')).get(`/files/${file}/content`).expect(200);
    await (await t.as('zainab')).get(`/files/${file}/content`).expect(404);
    expect((await (await t.as('amara')).get('/files?search=receipt')).body.items[0]).toMatchObject({ link: `/requests/${id}` });
  });

  it('is decided once when two answers arrive together', async () => {
    const { id } = await send('seun', 'IT support');
    const answers = await Promise.all([decide('tunde', id, 'APPROVE', 1), decide('tunde', id, 'REJECT', 1, 'Too late')]);
    expect(answers.map((r) => r.status).sort()).toEqual([200, 409]);
  });

  it('never goes to the person who sent it', async () => {
    // Chidi heads the department, so his own goes to whoever is above him.
    expect((await send('chidi', 'Work approval')).res.body.steps.map((s: any) => s.approver.firstName)).toEqual(['Ngozi']);
    // One person in two stages is asked once.
    expect((await send('ngozi', 'Expense', { amount: 5 })).res.body.steps.map((s: any) => s.approver.firstName)).toEqual(['Adaeze']);
    expect((await send('adaeze', 'Work approval')).res.body.code).toBe('NO_APPROVER');
  });

  it('skips an approver whose account is closed', async () => {
    await t.prisma.user.update({ where: { id: t.userId('amara') }, data: { status: 'SUSPENDED' } });
    expect((await send('seun', 'Expense', { amount: 5 })).res.body.waitingFor.firstName).toBe('Chidi');
    await t.prisma.user.update({ where: { id: t.userId('amara') }, data: { status: 'ACTIVE' } });
  });

  it('refuses what is missing or out of reach', async () => {
    expect((await send('seun', 'Expense')).res.body.code).toBe('AMOUNT_NEEDED');
    expect((await send('bola', 'Work approval', { taskRef: 'EAT-1' })).res.body.code).toBe('INVALID_TASK');
    expect((await send('seun', 'Work approval', { taskRef: 'eat-1' })).res.body.task).toMatchObject({ ref: 'EAT-1' });
  });
});

describe('who sees a request', () => {
  it('those taking part, and those who run requests unless it is confidential', async () => {
    const open = await send('seun', 'IT support');
    const secret = await send('seun', 'HR', { title: 'A private matter' });
    for (const name of ['ngozi', 'adaeze', 'halima']) await (await t.as(name)).get(`/requests/${open.id}`).expect(200);
    for (const name of ['chidi', 'amara', 'zainab', 'kelechi']) await (await t.as(name)).get(`/requests/${open.id}`).expect(404);
    await (await t.as('halima')).get(`/requests/${secret.id}`).expect(200);
    for (const name of ['adaeze', 'tunde', 'ngozi', 'amara']) {
      const other = await t.as(name);
      await other.get(`/requests/${secret.id}`).expect(404);
      await other.post(`/requests/${secret.id}/notes`, { note: 'Tell me' }).expect(404);
      expect(JSON.stringify((await other.get('/requests?view=all&pageSize=100')).body)).not.toContain('private matter');
    }
    expect(JSON.stringify(await told('halima'))).not.toContain('private matter');
  });

  it('a note reaches the other side', async () => {
    const { who, id, res } = await send('seun', 'IT support');
    await (await t.as('tunde')).post(`/requests/${id}/notes`, { note: 'Which laptop?' }).expect(201);
    expect((await told('seun')).at(-1)!.title).toBe(`Tunde Bakare wrote on request #${res.body.number}`);
    await who.post(`/requests/${id}/withdraw`).expect(200);
    expect((await told('tunde')).at(-1)!.title).toBe(`Seun Alabi withdrew request #${res.body.number}`);
  });
});

describe('when an approver does not answer', () => {
  it('whoever asked can pass it up after three days, and is not kept waiting unseen', async () => {
    const { who, id } = await send('seun', 'Work approval');
    expect((await who.post(`/requests/${id}/escalate`, { note: 'Urgent', version: 1 }).expect(409)).body.code).toBe('TOO_SOON');
    await t.prisma.workRequest.update({ where: { id }, data: { waitingSince: addDays(new Date(), -3) } });
    const before = (await told('chidi')).length;
    const reminders = t.app.get(RemindersService);
    await reminders.waitingRequests(today());
    await reminders.waitingRequests(today());
    expect(await told('chidi')).toHaveLength(before + 1);
    expect((await told('chidi')).at(-1)!.title).toContain('has waited 3 days for you');
    expect((await who.post(`/requests/${id}/escalate`, { note: 'Urgent', version: 1 }).expect(200)).body).toMatchObject({ waitingFor: { firstName: 'Ngozi' }, version: 2 });
    expect((await (await t.as('ngozi')).post(`/requests/${id}/escalate`, { note: 'Above me', version: 2 }).expect(200)).body.waitingFor.firstName).toBe('Adaeze');
    expect((await (await t.as('adaeze')).post(`/requests/${id}/escalate`, { note: 'Above me', version: 3 }).expect(409)).body.code).toBe('NOBODY_ABOVE');
  });

  it('whoever runs requests can give it to someone else, but not their own', async () => {
    const { id } = await send('seun', 'IT support');
    const change = { personId: t.userId('ngozi'), note: 'Tunde is away', version: 1 };
    await (await t.as('tunde')).post(`/requests/${id}/reassign`, { ...change, personId: t.userId('seun') }).expect(400);
    expect((await (await t.as('halima')).post(`/requests/${id}/reassign`, change).expect(200)).body.waitingFor.firstName).toBe('Ngozi');
    const own = await send('halima', 'IT support');
    await (await t.as('halima')).post(`/requests/${own.id}/reassign`, change).expect(403);
  });
});

describe('standing in', () => {
  it('lets a colleague decide for the days agreed, and says so', async () => {
    const amara = await t.as('amara');
    const { id } = await send('seun', 'Expense', { amount: 70 });
    const arrangement = { personId: t.userId('zainab'), startDate: day(0), endDate: day(3) };
    const made = (await amara.post('/requests/delegations', arrangement).expect(201)).body;
    expect((await amara.post('/requests/delegations', { ...arrangement, endDate: day(1) }).expect(409)).body.code).toBe('DATES_TAKEN');
    expect((await amara.post('/requests/delegations', { ...arrangement, startDate: day(-2) }).expect(400)).body.code).toBe('INVALID_DATES');
    // Not someone of another company, and the choices offered say so.
    expect((await amara.post('/requests/delegations', { ...arrangement, startDate: day(5), endDate: day(6), personId: t.userId('bola') }).expect(400)).body.code).toBe('PERSON_UNAVAILABLE');
    const offered = made.candidates.map((p: any) => p.firstName);
    expect(offered).toEqual(expect.arrayContaining(['Chidi', 'Seun', 'Zainab']));
    for (const name of ['Amara', 'Bola', 'Dayo']) expect(offered).not.toContain(name);
    const zainab = await t.as('zainab');
    expect((await zainab.get(`/requests/${id}`).expect(200)).body).toMatchObject({ canDecide: true, standingInFor: { firstName: 'Amara' } });
    const decided = (await decide('zainab', id, 'APPROVE', 1)).body;
    expect(decided.steps[0]).toMatchObject({ approver: { firstName: 'Amara' }, decidedBy: { firstName: 'Zainab' } });
    expect(decided.history.at(-1)).toMatchObject({ action: 'APPROVED', other: { firstName: 'Amara' } });
    // Their own request stays with the approver.
    const seun = await t.as('seun');
    await amara.delete(`/requests/delegations/${made.mine[0].id}`).expect(200);
    await amara.post('/requests/delegations', { ...arrangement, personId: t.userId('seun') }).expect(201);
    const own = await send('seun', 'Expense', { amount: 71 });
    expect((await seun.get(`/requests/${own.id}`)).body.canDecide).toBe(false);
    expect((await decide('seun', own.id, 'APPROVE', 1)).status).toBe(403);
    await seun.delete(`/requests/delegations/${made.mine[0].id}`).expect(404);
  });
});

describe('kinds of request', () => {
  it('are set up by those who run requests, where they do', async () => {
    const spoteat = t.seed.organisations.get('spoteat');
    const kind = { organisationId: spoteat, name: 'Menu change', stages: [{ name: 'Partner lead', approver: 'PERSON', personId: t.userId('kelechi') }] };
    for (const name of ['chidi', 'seun']) await (await t.as(name)).post('/request-types', kind).expect(403);
    const halima = await t.as('halima');
    expect((await halima.post('/request-types', { ...kind, stages: [{ name: 'Nobody', approver: 'PERSON' }] }).expect(400)).body.code).toBe('INVALID_STAGE');
    const { id } = (await halima.post('/request-types', kind).expect(201)).body;
    const names = async (who: string) => (await (await t.as(who)).get('/requests/types')).body.items.map((x: any) => x.name);
    expect(await names('seun')).toContain('Menu change');
    expect(await names('bola')).not.toContain('Menu change');
    expect((await (await t.as('bola')).post('/requests', { typeId: id, title: 'Sneaky' }).expect(400)).body.code).toBe('INVALID_TYPE');
    const sent = await send('seun', 'Menu change');
    await halima.patch(`/request-types/${id}`, { archived: true, stages: [{ name: 'Manager', approver: 'LINE_MANAGER' }] }).expect(200);
    expect(await names('seun')).not.toContain('Menu change');
    // What was sent keeps its approver.
    expect((await decide('kelechi', sent.id, 'APPROVE', 1)).body.status).toBe('APPROVED');
  });
});

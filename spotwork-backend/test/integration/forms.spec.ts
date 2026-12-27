import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addDays, today } from '../../src/common/company-day.js';
import { createTestApp, type TestApp } from '../support/app.js';

let t: TestApp;
let root: string;
let eat: string;
beforeAll(async () => {
  t = await createTestApp();
  root = (await t.prisma.organisation.findFirstOrThrow({ where: { slug: 'spotless' } })).id;
  eat = (await t.prisma.organisation.findFirstOrThrow({ where: { slug: 'spoteat' } })).id;
});
afterAll(() => t.close());

const q = (id: string, type: string, rest: object = {}) => ({ id, type, label: `Question ${id}`, hint: '', required: false, options: [], showIf: null, ...rest });
const make = async (by: string, dto: object, more: object = {}) => {
  const who = await t.as(by);
  const { id } = (await who.post('/forms', { title: 'A form', kind: 'SURVEY', organisationId: root, ...dto }).expect(201)).body;
  await who.patch(`/forms/${id}`, { questions: [q('a', 'TEXT')], ...more }).expect(200);
  return { who, id: id as string };
};
const open = (who: Awaited<ReturnType<TestApp['as']>>, id: string, tell = false) => who.post(`/forms/${id}/state`, { state: 'OPEN', tell }).expect(200);
const answer = async (name: string, id: string, answers: object) => (await t.as(name, 'WORKSPACE')).post(`/forms/${id}/responses`, { answers });
const listed = async (name: string, view: string) => (await (await t.as(name, 'WORKSPACE')).get(`/forms?view=${view}&pageSize=100`).expect(200)).body.items.map((f: any) => f.id);

describe('writing a form', () => {
  it('starts from a template, and is seen by others only once it is open', async () => {
    const halima = await t.as('halima');
    const templates = (await halima.get('/forms/templates').expect(200)).body;
    expect(templates.items.map((x: any) => x.key)).toContain('incident');
    const form = (await halima.post('/forms', { title: 'How is work?', kind: 'SURVEY', organisationId: root, template: 'pulse' }).expect(201)).body;
    expect(form).toMatchObject({ state: 'DRAFT', anonymous: true, oncePerPerson: true, canEdit: true, canEditQuestions: true, responses: 0 });
    expect(form.questions[2].showIf).toEqual({ questionId: 'load', answers: ['Too much'] });
    await (await t.as('seun', 'WORKSPACE')).get(`/forms/${form.id}`).expect(404);
    await open(halima, form.id, true);
    expect(await listed('seun', 'to_answer')).toContain(form.id);
    expect(await t.prisma.notification.count({ where: { topic: 'FORMS', userId: t.userId('seun'), link: `/forms/${form.id}` } })).toBe(1);
    // Nobody is told twice, and whoever wrote it is not told at all.
    expect(await t.prisma.notification.count({ where: { topic: 'FORMS', userId: t.userId('halima') } })).toBe(0);
  });

  it('refuses questions that could not be answered', async () => {
    const { who, id } = await make('halima', {});
    const save = async (questions: object[]) => (await who.patch(`/forms/${id}`, { questions })).body.code;
    expect(await save([q('a', 'CHOICE', { options: ['One'] })])).toBe('INVALID_QUESTION');
    expect(await save([q('a', 'TEXT'), q('a', 'TEXT')])).toBe('INVALID_QUESTION');
    expect(await save([q('a', 'TEXT', { options: ['x', 'y'] })])).toBe('INVALID_QUESTION');
    // A condition on a later question, on one without choices, and on an answer that is not there.
    expect(await save([q('b', 'TEXT', { showIf: { questionId: 'a', answers: ['Yes'] } }), q('a', 'YES_NO')])).toBe('INVALID_QUESTION');
    expect(await save([q('a', 'TEXT'), q('b', 'TEXT', { showIf: { questionId: 'a', answers: ['Yes'] } })])).toBe('INVALID_QUESTION');
    expect(await save([q('a', 'YES_NO'), q('b', 'TEXT', { showIf: { questionId: 'a', answers: ['Maybe'] } })])).toBe('INVALID_QUESTION');
    expect((await who.patch(`/forms/${id}`, { questions: [{ ...q('a', 'TEXT'), type: 'HTML' }] })).status).toBe(400);
    await who.patch(`/forms/${id}`, { questions: [] }).expect(200);
    expect((await who.post(`/forms/${id}/state`, { state: 'OPEN' })).body.code).toBe('NO_QUESTIONS');
  });

  it('is for those with the permission, where they hold it', async () => {
    await (await t.as('seun', 'WORKSPACE')).post('/forms', { title: 'Mine', kind: 'POLL', organisationId: eat }).expect(403);
    await (await t.as('chidi')).post('/forms', { title: 'Everyone', kind: 'POLL', organisationId: root }).expect(403);
    const { who, id } = await make('halima', {});
    await open(who, id);
    await (await t.as('seun', 'WORKSPACE')).patch(`/forms/${id}`, { title: 'Hijacked' }).expect(403);
    await (await t.as('seun', 'WORKSPACE')).delete(`/forms/${id}`).expect(403);
  });
});

describe('answering', () => {
  it('checks each answer, and leaves out what was not asked', async () => {
    const { who, id } = await make('halima', { kind: 'FORM' }, {
      questions: [
        q('hurt', 'YES_NO', { required: true }),
        q('care', 'TEXT', { required: true, showIf: { questionId: 'hurt', answers: ['Yes'] } }),
        q('many', 'CHOICES', { options: ['A', 'B', 'C'] }),
        q('stars', 'RATING'),
        q('day', 'DATE'),
        q('sum', 'NUMBER'),
      ],
    });
    await open(who, id);
    const code = async (answers: object) => (await answer('seun', id, answers)).body.code;
    expect(await code({})).toBe('ANSWER_NEEDED');
    expect(await code({ hurt: 'Yes' })).toBe('ANSWER_NEEDED');
    expect(await code({ hurt: 'Perhaps' })).toBe('INVALID_ANSWER');
    expect(await code({ hurt: 'No', many: ['A', 'D'] })).toBe('INVALID_ANSWER');
    expect(await code({ hurt: 'No', stars: 6 })).toBe('INVALID_ANSWER');
    expect(await code({ hurt: 'No', day: '2027-02-30' })).toBe('INVALID_ANSWER');
    expect(await code({ hurt: 'No', sum: 'many' })).toBe('INVALID_ANSWER');
    expect((await answer('seun', id, { hurt: 'No', care: 'left over', many: ['C', 'A'], stars: 4, unknown: 'x' })).status).toBe(201);
    const [response] = (await who.get(`/forms/${id}/responses`).expect(200)).body.items;
    expect(response).toMatchObject({ person: { firstName: 'Seun' }, answers: { hurt: 'No', many: ['A', 'C'], stars: 4 } });
    expect(Object.keys(response.answers)).toEqual(['hurt', 'many', 'stars']);
    // A form, unlike a survey, can be answered again.
    expect((await answer('seun', id, { hurt: 'No' })).status).toBe(201);
    // The questions are settled now.
    expect((await who.patch(`/forms/${id}`, { questions: [q('a', 'TEXT')] })).body.code).toBe('ALREADY_ANSWERED');
    expect((await who.delete(`/forms/${id}`)).body.code).toBe('ALREADY_ANSWERED');
  });

  it('counts once when the same person answers twice at the same moment', async () => {
    const { who, id } = await make('halima', { kind: 'POLL' }, { questions: [q('c', 'CHOICE', { options: ['Tea', 'Coffee'] })] });
    await open(who, id);
    const both = await Promise.all([answer('seun', id, { c: 'Tea' }), answer('seun', id, { c: 'Coffee' })]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await listed('seun', 'to_answer')).not.toContain(id);
    // A poll shows its result to those who answered, without names.
    const results = (await (await t.as('seun', 'WORKSPACE')).get(`/forms/${id}/results`).expect(200)).body;
    expect(results.questions[0].counts.reduce((n: number, c: any) => n + c.count, 0)).toBe(1);
    await (await t.as('seun', 'WORKSPACE')).get(`/forms/${id}/responses`).expect(403);
    await (await t.as('zainab', 'WORKSPACE')).get(`/forms/${id}/results`).expect(403);
  });

  it('is only for those it is meant for, while it is open', async () => {
    const { who, id } = await make('halima', { organisationId: eat });
    await open(who, id);
    expect(await listed('seun', 'to_answer')).toContain(id);
    // Bola works at another company.
    expect(await listed('bola', 'all')).not.toContain(id);
    expect((await answer('bola', id, { a: 'x' })).status).toBe(404);
    await who.patch(`/forms/${id}`, { closesOn: addDays(today(), -1).toISOString().slice(0, 10) }).expect(200);
    expect((await answer('seun', id, { a: 'x' })).body.code).toBe('FORM_CLOSED');
    await who.patch(`/forms/${id}`, { closesOn: null }).expect(200);
    await who.post(`/forms/${id}/state`, { state: 'CLOSED' }).expect(200);
    expect((await answer('seun', id, { a: 'x' })).body.code).toBe('FORM_CLOSED');
  });
});

describe('privacy', () => {
  it('keeps no name or time with an anonymous answer, and shows nothing until several have answered', async () => {
    const { who, id } = await make('halima', {}, { anonymous: true, questions: [q('mood', 'RATING', { required: true }), q('why', 'TEXT')] });
    await open(who, id);
    const people = ['seun', 'amara', 'zainab', 'kelechi', 'emeka'];
    for (const [i, name] of people.slice(0, 4).entries()) expect((await answer(name, id, { mood: i + 1, why: `Because ${name}` })).status).toBe(201);
    expect((await who.get(`/forms/${id}/results`).expect(200)).body).toEqual({ responses: 4, shownFrom: 5, questions: [] });
    expect((await who.get(`/forms/${id}/responses`).expect(200)).body.items).toEqual([]);
    expect((await who.get(`/forms/${id}/export`)).body.code).toBe('TOO_FEW');
    expect((await answer('emeka', id, { mood: 5 })).status).toBe(201);
    expect((await who.get(`/forms/${id}/results`).expect(200)).body.questions[0]).toMatchObject({ answered: 5, average: 3, lowest: 1, highest: 5 });
    const rows = await t.prisma.formResponse.findMany({ where: { formId: id } });
    expect(rows.every((r) => r.userId === null && r.submittedAt === null && r.requestId === null)).toBe(true);
    // Neither the record of who answered nor the audit log says when or what.
    expect(Object.keys((await t.prisma.formReceipt.findFirstOrThrow({ where: { formId: id } })))).toEqual(['formId', 'userId']);
    expect(await t.prisma.auditLog.count({ where: { resourceId: id, actorId: { in: people.map((p) => t.userId(p)) } } })).toBe(0);
    const { text } = await who.get(`/forms/${id}/export`).expect(200);
    expect(text).not.toMatch(/Person|Answered at/);
    expect((await who.patch(`/forms/${id}`, { anonymous: false })).body.code).toBe('ALREADY_OPENED');
  });

  it('opens answers to the owner and named readers, whatever role others hold', async () => {
    const { who, id } = await make('halima', { kind: 'INCIDENT' }, { questions: [q('what', 'LONG_TEXT', { required: true })] });
    await open(who, id);
    expect((await answer('seun', id, { what: '=HYPERLINK("http://x")' })).status).toBe(201);
    const ceo = await t.as('adaeze');
    await ceo.get(`/forms/${id}/responses`).expect(403);
    await ceo.get(`/forms/${id}/results`).expect(403);
    await ceo.get(`/forms/${id}/export`).expect(403);
    // Nor can whoever runs forms let themselves in.
    await ceo.patch(`/forms/${id}`, { title: 'Incident at work' }).expect(200);
    for (const way of [{ readerIds: [t.userId('adaeze')] }, { showResults: true }, { requestTypeId: null }]) await ceo.patch(`/forms/${id}`, way).expect(403);
    await who.patch(`/forms/${id}`, { readerIds: [t.userId('ngozi')] }).expect(200);
    await (await t.as('ngozi')).get(`/forms/${id}/responses`).expect(200);
    // Someone is told that there is a report, not what is in it.
    const told = await t.prisma.notification.findFirstOrThrow({ where: { topic: 'FORMS', userId: t.userId('halima'), title: { startsWith: 'An incident' } } });
    expect(JSON.stringify(told)).not.toMatch(/HYPERLINK|Seun/);
    // A cell that looks like a formula is not run by a spreadsheet.
    expect((await who.get(`/forms/${id}/export`).expect(200)).text).toContain(`"'=HYPERLINK(""http://x"")"`);
    expect(await t.prisma.auditLog.count({ where: { resourceId: id, action: 'form.exported' } })).toBe(1);
    expect((await ceo.post(`/forms/${id}/take-over`)).body.code).toBe('HAS_OWNER');
  });
});

it('an answer becomes a request that goes to its approvers', async () => {
  const type = await t.prisma.requestType.findFirstOrThrow({ where: { name: 'IT support' } });
  const { who, id } = await make('halima', { kind: 'REQUEST', title: 'New laptop' }, { questions: [q('why', 'TEXT', { required: true })], requestTypeId: type.id });
  expect((await who.patch(`/forms/${id}`, { anonymous: true })).body.code).toBe('NOT_ANONYMOUS');
  await open(who, id);
  const { requestId } = (await answer('seun', id, { why: 'The old one broke' })).body;
  const request = (await (await t.as('tunde')).get(`/requests/${requestId}`).expect(200)).body;
  expect(request).toMatchObject({ title: 'New laptop', details: 'Question why\nThe old one broke', status: 'PENDING', typeName: 'IT support', waitingFor: { firstName: 'Tunde' } });
  const copy = (await who.post(`/forms/${id}/copy`).expect(201)).body;
  expect(copy).toMatchObject({ title: 'New laptop (copy)', state: 'DRAFT', responses: 0, requestType: { name: 'IT support' } });
  await who.delete(`/forms/${copy.id}`).expect(204);
});

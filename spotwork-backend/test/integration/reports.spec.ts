import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addDays, endOf, isWorkingDay, startOf, today } from '../../src/common/company-day.js';
import { createTestApp, type TestApp } from '../support/app.js';

type Caller = Awaited<ReturnType<TestApp['as']>>;
let t: TestApp;
let seun: Caller; // reports to Amara, in Chidi's department
let amara: Caller; // a line manager whose role has no report permission
let chidi: Caller; // department head
let ngozi: Caller; // head of operations
let ceo: Caller;

beforeAll(async () => {
  t = await createTestApp();
  [seun, amara, chidi, ngozi, ceo] = await Promise.all([t.as('seun'), t.as('amara'), t.as('chidi'), t.as('ngozi'), t.as('adaeze')]);
});
afterAll(() => t.close());

const iso = (d: Date) => d.toISOString().slice(0, 10);
const workdayBefore = (d: Date): Date => (isWorkingDay(addDays(d, -1)) ? addDays(d, -1) : workdayBefore(addDays(d, -1)));
/** The sample reports are for the last working day; these tests write theirs for the one before. */
const SEEDED = workdayBefore(today());
const DAY = workdayBefore(SEEDED);
const text = { summary: 'Built the form', plans: 'Test the form' };
const send = (who: Caller, body: object = {}) => who.post('/daily-reports', { date: iso(DAY), ...text, ...body });
const reportOf = async (name: string, date = SEEDED) =>
  (await t.prisma.dailyReport.findUniqueOrThrow({ where: { userId_date: { userId: t.userId(name), date } } })).id;

describe('writing a report', () => {
  it('lists my own tasks as they stand, less any I leave out', async () => {
    const { body: draft } = await seun.get(`/daily-reports/draft?date=${iso(DAY)}`).expect(200);
    expect(draft).toMatchObject({ report: null, tasks: [{ ref: 'EAT-1', group: 'IN_PROGRESS', projectName: 'Checkout refresh' }] });
    // Something finished on the day itself, late in the evening in Lagos.
    const done = await t.prisma.task.findFirstOrThrow({ where: { title: 'Store addresses in the customer service' } });
    await t.prisma.task.update({ where: { id: done.id }, data: { completedAt: new Date(endOf(DAY).getTime() - 1) } });
    const { body } = await send(seun, { blockers: 'No test data' }).expect(200);
    expect(body).toMatchObject({ status: 'SUBMITTED', late: true, hasBlockers: true, author: { firstName: 'Seun' }, canEdit: true, canReview: false });
    expect(body.tasks.map((x: any) => [x.group, x.ref])).toEqual([['COMPLETED', 'EAT-2'], ['IN_PROGRESS', 'EAT-1']]);

    await t.prisma.task.update({ where: { id: done.id }, data: { completedAt: startOf(DAY) } });
    const again = await send(seun, { leaveOutTaskIds: [draft.tasks[0].taskId] }).expect(200);
    expect(again.body.id).toBe(body.id);
    expect(again.body).toMatchObject({ hasBlockers: false, tasks: [{ ref: 'EAT-2' }] });

    await t.prisma.task.update({ where: { id: done.id }, data: { completedAt: new Date(startOf(DAY).getTime() - 1) } });
    const { body: next } = await seun.get(`/daily-reports/draft?date=${iso(DAY)}`).expect(200);
    expect(next.tasks.map((x: any) => x.ref)).toEqual(['EAT-1']);
    expect(next.report.id).toBe(body.id);
  });

  it('is for today or the past week, and says what was done and what comes next', async () => {
    for (const offset of [1, -8]) {
      expect((await send(seun, { date: iso(addDays(today(), offset)) }).expect(400)).body.code).toBe('DAY_CLOSED');
    }
    await send(seun, { summary: '   ' }).expect(400);
    await send(seun, { plans: undefined }).expect(400);
    await send(seun, { date: '2027-02-30' }).expect(400);
  });

  it('is on time when sent the same day', async () => {
    const yetunde = await t.as('yetunde');
    expect((await send(yetunde, { date: iso(today()) }).expect(200)).body.late).toBe(false);
    expect((await yetunde.get('/daily-reports/mine')).body.dueToday).toBe(false);
  });

  it('makes only one report when sent twice at once', async () => {
    const musa = await t.as('musa');
    const results = await Promise.all([send(musa), send(musa)]);
    expect(results.map((r) => r.status).filter((s) => s !== 200 && s !== 409)).toEqual([]);
    expect(results.some((r) => r.status === 200)).toBe(true);
    expect(await t.prisma.dailyReport.count({ where: { userId: t.userId('musa') } })).toBe(1);
  });

  it('tells people which working days they still owe', async () => {
    const { body } = await (await t.as('zainab')).get('/daily-reports/mine').expect(200);
    const week = Array.from({ length: 7 }, (_, i) => addDays(today(), -1 - i)).filter(isWorkingDay);
    expect(body.missing.map((d: string) => d.slice(0, 10))).toEqual(week.filter((d) => d.getTime() !== SEEDED.getTime()).map(iso));
    expect(body).toMatchObject({ total: 1, dueToday: isWorkingDay(today()), waiting: 0, overseesOthers: false });
    // Nobody is above the CEO to read one.
    expect((await ceo.get('/daily-reports/mine')).body).toMatchObject({ missing: [], dueToday: false, overseesOthers: true });
  });
});

describe('who can read a report', () => {
  it('is its author, their line manager, and roles that cover where they mainly work', async () => {
    const id = await reportOf('seun');
    for (const reader of [seun, amara, chidi, ngozi, ceo]) await reader.get(`/daily-reports/${id}`).expect(200);
    // A colleague, HR, the platform administrator, and a manager elsewhere.
    for (const name of ['zainab', 'halima', 'tunde', 'bola']) {
      const other = await t.as(name);
      await other.get(`/daily-reports/${id}`).expect(404);
      await other.post(`/daily-reports/${id}/comments`, { body: 'Hello' }).expect(404);
      const { submittedAt } = await t.prisma.dailyReport.findUniqueOrThrow({ where: { id } });
      await other.post(`/daily-reports/${id}/review`, { decision: 'APPROVED', submittedAt }).expect(404);
    }
  });

  it('does not follow someone into a company where they only help out', async () => {
    // Seun mainly works in SpotEat, and also in SpotCloud.
    const id = await reportOf('seun');
    const { body: person } = await ceo
      .post(`/employees/${t.userId('musa')}/roles`, { roleId: await t.roleId('department_head'), organisationId: t.seed.organisations.get('spotcloud') })
      .expect(201);
    expect(person).toBeDefined();
    const musa = await t.as('musa');
    expect((await musa.get('/employees')).body.items.some((p: any) => p.firstName === 'Seun')).toBe(true);
    await musa.get(`/daily-reports/${id}`).expect(404);
    expect((await musa.get(`/daily-reports?date=${iso(SEEDED)}`)).body.items.some((p: any) => p.person.firstName === 'Seun')).toBe(false);
  });

  it('shows a reader with no access to a project that tasks exist, not what they are', async () => {
    const id = await reportOf('seun');
    // Amara is Seun's manager: told everything the author chose to list, even after leaving the project.
    await t.prisma.projectMember.delete({ where: { projectId_userId: { projectId: t.seed.projects.get('EAT')!, userId: t.userId('amara') } } });
    expect((await amara.get(`/daily-reports/${id}`)).body).toMatchObject({ hiddenTasks: 0, tasks: [{ ref: 'EAT-1', taskId: null }] });
    // Someone who oversees the reports but no projects.
    const { body: role } = await ceo
      .post('/roles', { name: 'Report reader', description: '', permissions: ['report.review'], organisationId: t.seed.organisations.get('spoteat') })
      .expect(201);
    await ceo
      .post(`/employees/${t.userId('yetunde')}/roles`, { roleId: role.id, organisationId: t.seed.organisations.get('spoteat') })
      .expect(201);
    expect((await (await t.as('yetunde')).get(`/daily-reports/${id}`).expect(200)).body).toMatchObject({ hiddenTasks: 1, tasks: [] });
    expect((await chidi.get(`/daily-reports/${id}`)).body.tasks[0].taskId).toEqual(expect.any(String));
  });
});

describe('reviewing', () => {
  const review = (who: Caller, r: any, decision: string, comment?: string) =>
    who.post(`/daily-reports/${r.id}/review`, { decision, comment, submittedAt: r.submittedAt });

  it('goes back and forth until approved, and then the report is closed', async () => {
    const grace = await t.as('grace');
    const { body: first } = await send(grace).expect(200);
    await review(chidi, first, 'CHANGES_REQUESTED').expect(400);
    await review(chidi, first, 'CHANGES_REQUESTED', '  ').expect(400);
    const { body: asked } = await review(chidi, first, 'CHANGES_REQUESTED', 'Which form?').expect(200);
    expect(asked).toMatchObject({ status: 'CHANGES_REQUESTED', reviewer: { firstName: 'Chidi' }, comments: [{ body: 'Which form?' }], canReview: false });
    expect((await review(chidi, first, 'APPROVED').expect(409)).body.code).toBe('ALREADY_REVIEWED');

    const { body: second } = await send(grace, { summary: 'Built the address form' }).expect(200);
    expect(second).toMatchObject({ status: 'SUBMITTED', reviewer: null, comments: [{ body: 'Which form?' }] });
    // Chidi still has the first version open.
    expect((await review(chidi, first, 'APPROVED').expect(409)).body.code).toBe('REPORT_CHANGED');
    expect((await review(chidi, second, 'APPROVED').expect(200)).body.status).toBe('APPROVED');
    expect((await send(grace).expect(409)).body.code).toBe('REPORT_APPROVED');
    expect((await grace.get(`/daily-reports/${first.id}`)).body.canEdit).toBe(false);
    const row = await t.prisma.auditLog.findFirstOrThrow({ where: { action: 'report.reviewed' }, orderBy: { id: 'desc' } });
    expect(row).toMatchObject({ resourceId: first.id, actorId: t.userId('chidi'), organisationId: t.seed.organisations.get('spoteat'), metadata: { decision: 'APPROVED' } });
    expect(JSON.stringify(row.metadata)).not.toContain('form');
  });

  it('is never done by the author, whatever their role', async () => {
    const { body } = await send(ceo).expect(200);
    expect((await review(ceo, body, 'APPROVED').expect(403)).body.code).toBe('OWN_REPORT');
    await expect(
      t.prisma.dailyReport.update({ where: { id: body.id }, data: { status: 'APPROVED', reviewedAt: new Date(), reviewerId: t.userId('adaeze') } }),
    ).rejects.toThrow();
  });

  it('is decided once when two managers act together', async () => {
    const { body } = await send(await t.as('kelechi')).expect(200);
    const results = await Promise.all([review(ngozi, body, 'APPROVED'), review(ceo, body, 'CHANGES_REQUESTED', 'More please')]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
  });

  it('gives each line manager their own queue', async () => {
    const queue = async (who: Caller) => (await who.get('/daily-reports/waiting').expect(200)).body;
    const { items, total } = await queue(amara);
    expect(items.map((r: any) => [r.author.firstName, r.date.slice(0, 10)])).toEqual([['Seun', iso(DAY)], ['Seun', iso(SEEDED)]]);
    expect((await amara.get('/daily-reports/mine')).body.waiting).toBe(total);
    await review(amara, items[1], 'APPROVED').expect(200);
    expect((await queue(amara)).total).toBe(1);
    // The CEO reads anything, but is only asked about direct reports.
    expect((await queue(ceo)).total).toBe(0);
  });
});

describe('the daily summary', () => {
  const total = async (who: Caller, q: string) => (await who.get(`/daily-reports?${q}`).expect(200)).body.total;

  it('agrees with the lists behind it, for the group, one company and one manager', async () => {
    const spoteat = t.seed.organisations.get('spoteat');
    for (const [who, org] of [[ceo, ''], [ceo, `&organisationId=${spoteat}`], [chidi, ''], [amara, '']] as const) {
      for (const date of [iso(SEEDED), iso(DAY)]) {
        const { body: d } = await who.get(`/daily-reports/day?date=${date}${org}`).expect(200);
        const q = `date=${date}${org}`;
        expect(d.people).toBeGreaterThan(0);
        expect(d.sent + d.missing).toBe(d.people);
        expect(d.waiting + d.changesRequested + d.approved).toBe(d.sent);
        expect(await total(who, q)).toBe(d.people);
        expect(await total(who, `${q}&state=WAITING`)).toBe(d.waiting);
        expect(await total(who, `${q}&state=CHANGES_REQUESTED`)).toBe(d.changesRequested);
        expect(await total(who, `${q}&state=APPROVED`)).toBe(d.approved);
        expect(await total(who, `${q}&state=MISSING`)).toBe(d.missing);
        expect(await total(who, `${q}&state=BLOCKED`)).toBe(d.blocked);
        expect(d.byOrganisation.reduce((n: number, o: any) => n + o.people, 0)).toBe(d.people);
        for (const o of d.byOrganisation) expect(await total(who, `date=${date}&organisationId=${o.id}&state=MISSING`)).toBe(o.missing);
      }
    }
  });

  it('names what is holding people up', async () => {
    const { body } = await ceo.get(`/daily-reports/day?date=${iso(SEEDED)}`).expect(200);
    expect(body.blockers).toMatchObject([{ author: { firstName: 'Zainab' }, organisationName: 'SpotEat', text: expect.stringContaining('test phone') }]);
    expect((await chidi.get(`/daily-reports/day?date=${iso(SEEDED)}`)).body.byOrganisation.map((o: any) => o.name)).toEqual(['SpotEat']);
  });

  it('expects reports only from active staff with a manager, on working days, once they have joined', async () => {
    const names = async (date: Date) =>
      (await ceo.get(`/daily-reports?date=${iso(date)}&state=MISSING&pageSize=100`)).body.items.map((p: any) => p.person.firstName);
    const missing = await names(DAY);
    expect(missing).toContain('Folake');
    expect(missing).not.toContain('Dayo'); // suspended
    let weekend = addDays(today(), -1);
    while (isWorkingDay(weekend)) weekend = addDays(weekend, -1);
    expect(await names(weekend)).toEqual([]);
    expect(await names(addDays(today(), 1))).toEqual([]);
    await t.prisma.employeeProfile.update({ where: { userId: t.userId('folake') }, data: { startDate: SEEDED } });
    expect(await names(DAY)).not.toContain('Folake');
    expect(await names(SEEDED)).toContain('Folake');
  });

  it('is empty for someone who oversees nobody', async () => {
    const zainab = await t.as('zainab');
    expect((await zainab.get(`/daily-reports/day?date=${iso(SEEDED)}`).expect(200)).body).toMatchObject({ people: 0, byOrganisation: [], blockers: [] });
    expect(await total(zainab, `date=${iso(SEEDED)}`)).toBe(0);
  });
});

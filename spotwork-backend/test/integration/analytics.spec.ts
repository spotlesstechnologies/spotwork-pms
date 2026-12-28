import { inflateRawSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addDays, startOf, today } from '../../src/common/company-day.js';
import { createTestApp, type TestApp } from '../support/app.js';

type Caller = Awaited<ReturnType<TestApp['as']>>;
let t: TestApp;
let ceo: Caller;
let chidi: Caller; // department head
let bola: Caller; // project manager
beforeAll(async () => {
  t = await createTestApp();
  [ceo, chidi, bola] = await Promise.all([t.as('adaeze'), t.as('chidi', 'WORKSPACE'), t.as('bola', 'WORKSPACE')]);
});
afterAll(() => t.close());

const iso = (d: Date) => d.toISOString().slice(0, 10);
const run = async (who: Caller, settings: object, status = 200) => (await who.post('/analytics/run', { by: 'TOTAL', period: 'LAST_30_DAYS', ...settings }).expect(status)).body;
const total = async (who: Caller, metric: string, more: object = {}) => (await run(who, { metrics: [metric], ...more })).totals[0];
/** A project with nothing in it but what a test puts there. */
const makeProject = async (key: string, organisation = 'spoteat') => {
  const { id: organisationId } = await t.prisma.organisation.findFirstOrThrow({ where: { slug: organisation } });
  const p = await t.prisma.project.create({ data: { key, name: `Project ${key}`, organisationId, ownerId: t.userId('chidi'), status: 'ACTIVE', members: { create: ['chidi', 'seun', 'zainab'].map((n) => ({ userId: t.userId(n), role: n === 'chidi' ? 'MANAGER' : 'MEMBER' })) } } });
  const status = async (name: string, category: 'TODO' | 'DONE' | 'CANCELLED' | 'ACTIVE', position: number) => (await t.prisma.workflowStatus.create({ data: { projectId: p.id, name, category, position } })).id;
  const statuses = { TODO: await status('To Do', 'TODO', 0), DONE: await status('Completed', 'DONE', 1), CANCELLED: await status('Cancelled', 'CANCELLED', 2), BLOCKED: await status('Blocked', 'ACTIVE', 3) };
  let number = 0;
  const task = (state: keyof typeof statuses, data: { created?: number; finished?: number; due?: number; people?: string[] } = {}) =>
    t.prisma.task.create({
      data: {
        projectId: p.id,
        number: ++number,
        title: `Task ${number}`,
        statusId: statuses[state],
        position: number,
        createdAt: startOf(addDays(today(), -(data.created ?? 10))),
        completedAt: data.finished === undefined ? null : startOf(addDays(today(), -data.finished)),
        dueDate: data.due === undefined ? null : addDays(today(), -data.due),
        assignees: { create: (data.people ?? []).map((n) => ({ userId: t.userId(n) })) },
      },
    });
  return { id: p.id, task };
};

describe('figures about tasks', () => {
  it('are worked out as they are described', async () => {
    const { id: projectId, task } = await makeProject('FIG');
    await task('DONE', { created: 10, finished: 6, due: 6, people: ['seun', 'zainab'] }); // on its last day, so on time
    await task('DONE', { created: 10, finished: 2, due: 3, people: ['seun'] }); // a day late
    await task('DONE', { created: 5, finished: 4 }); // had no due date
    await task('DONE', { created: 60, finished: 50, due: 50 }); // before the period
    await task('CANCELLED', { finished: 3, due: 5 });
    await task('TODO', { due: 1, people: ['seun'] });
    await task('TODO', { due: 0 }); // due today is not late
    const blocked = await task('BLOCKED');
    const waiting = await task('TODO');
    await t.prisma.taskDependency.create({ data: { projectId, blockerId: blocked.id, blockedId: waiting.id } });

    const metrics = ['TASKS_FINISHED', 'ON_TIME_RATE', 'DAYS_TO_FINISH', 'OPEN_TASKS', 'OVERDUE_TASKS', 'BLOCKED_TASKS'];
    const body = await run(chidi, { metrics, projectId });
    expect(body.totals).toEqual([3, 50, 4, 4, 1, 2]);
    expect(body.rows).toEqual([{ key: '', label: 'Total', values: body.totals }]);
    expect(body.columns.map((c: any) => c.unit)).toEqual(['COUNT', 'PERCENT', 'DAYS', 'COUNT', 'COUNT', 'COUNT']);
    expect(await total(chidi, 'TASKS_CREATED', { projectId })).toBe(8);

    // Work shared by two counts for both, and once in all.
    const people = await run(chidi, { metrics: ['TASKS_FINISHED', 'ON_TIME_RATE'], by: 'PERSON', projectId });
    expect(people.rows.map((r: any) => [r.label, r.values])).toEqual([['Seun Alabi', [2, 50]], ['Zainab Yusuf', [1, 100]]]);
    expect(people.totals).toEqual([3, 50]);
    expect(await total(chidi, 'TASKS_FINISHED', { projectId, personId: t.userId('zainab') })).toBe(1);
  });

  it('lists every week, with none for a count and nothing for a share', async () => {
    const { id: projectId, task } = await makeProject('WEE');
    await task('DONE', { finished: 0, due: 0 });
    const { rows } = await run(chidi, { metrics: ['TASKS_FINISHED', 'ON_TIME_RATE'], by: 'WEEK', period: 'LAST_12_WEEKS', projectId });
    expect(rows).toHaveLength(12);
    expect(rows.every((r: any) => new Date(r.key).getUTCDay() === 1)).toBe(true);
    expect(rows[0].values).toEqual([0, null]);
    expect(rows.at(-1).values).toEqual([1, 100]);
  });

  it('cover only the projects someone can open', async () => {
    const { id: projectId, task } = await makeProject('HID');
    await task('TODO');
    expect(await total(chidi, 'OPEN_TASKS', { projectId })).toBe(1);
    expect(await total(ceo, 'OPEN_TASKS', { projectId })).toBe(1);
    expect(await total(bola, 'OPEN_TASKS', { projectId })).toBe(0);
    const { rows } = await run(bola, { metrics: ['OPEN_TASKS'], by: 'PROJECT' });
    expect(rows.map((r: any) => r.key)).not.toContain(projectId);
  });
});

describe('figures about people', () => {
  it('count expected reports as the reports page does', async () => {
    await t.prisma.holiday.deleteMany();
    const day = (() => {
      let d = addDays(today(), -1);
      while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d = addDays(d, -1);
      return d;
    })();
    const { body } = await ceo.get(`/daily-reports/day?date=${iso(day)}`).expect(200);
    const settings = { period: 'CUSTOM', from: iso(day), to: iso(day) };
    const sent = await total(ceo, 'REPORTS_SENT', settings);
    expect(sent).toBe(body.sent);
    expect(await total(ceo, 'REPORT_RATE', settings)).toBeCloseTo((body.sent / body.people) * 100, 1);
    await t.prisma.holiday.create({ data: { date: day, name: 'Announced' } });
    expect(await total(ceo, 'REPORT_RATE', settings)).toBeNull();
    await t.prisma.holiday.deleteMany();
  });

  it('need the permission for what they are about, and stay within its reach', async () => {
    const keys = async (who: Caller) => (await who.get('/analytics/metrics').expect(200)).body.items.map((m: any) => m.key);
    expect(await keys(bola)).toEqual(['TASKS_CREATED', 'TASKS_FINISHED', 'ON_TIME_RATE', 'DAYS_TO_FINISH', 'OPEN_TASKS', 'OVERDUE_TASKS', 'BLOCKED_TASKS']);
    await run(bola, { metrics: ['HOURS_PRESENT'] }, 403);
    await run(bola, { metrics: ['PEOPLE'] }, 403);
    await run(await t.as('seun', 'WORKSPACE'), { metrics: ['OPEN_TASKS'] }, 403);
    expect(await total(ceo, 'PEOPLE')).toBe(await t.prisma.user.count({ where: { status: 'ACTIVE' } }));
    const { rows } = await run(chidi, { metrics: ['PEOPLE'], by: 'DEPARTMENT' });
    expect(rows).toHaveLength(1);
  });

  it('add up time, approved or not', async () => {
    const seun = t.userId('seun');
    const day = addDays(today(), -3);
    await t.prisma.timeEntry.createMany({ data: [{ userId: seun, date: day, minutes: 90, note: 'Work' }, { userId: seun, date: day, minutes: 30, note: 'More' }] });
    await t.prisma.clockEntry.createMany({ data: [{ userId: seun, date: day, mode: 'REMOTE', startedAt: startOf(day), endedAt: new Date(startOf(day).getTime() + 5_400_000) }, { userId: seun, date: day, mode: 'REMOTE', startedAt: startOf(day) }] });
    const body = await run(ceo, { metrics: ['HOURS_LOGGED', 'HOURS_APPROVED', 'HOURS_PRESENT'], by: 'PERSON', personId: seun });
    expect(body.rows).toEqual([{ key: seun, label: 'Seun Alabi', values: [2, 0, 1.5] }]);
  });
});

describe('a report', () => {
  it('refuses what makes no sense', async () => {
    const code = async (settings: object) => (await run(ceo, settings, 400)).code;
    expect(await code({ metrics: ['OPEN_TASKS'], by: 'WEEK' })).toBe('INVALID_DIMENSION');
    expect(await code({ metrics: ['LEAVE_DAYS'], by: 'PROJECT' })).toBe('INVALID_DIMENSION');
    expect(await code({ metrics: ['LEAVE_DAYS'], projectId: (await t.prisma.project.findFirstOrThrow()).id })).toBe('INVALID_FILTER');
    expect(await code({ metrics: ['OPEN_TASKS'], period: 'CUSTOM' })).toBe('INVALID_DATES');
    expect(await code({ metrics: [] })).toBe('VALIDATION_FAILED');
    expect(await code({ metrics: ['SALARIES'] })).toBe('VALIDATION_FAILED');
  });

  it('can be saved and shared, and shows each reader only their own figures', async () => {
    const settings = { metrics: ['OPEN_TASKS'], by: 'PROJECT', period: 'THIS_MONTH' };
    const saved = (await chidi.post('/analytics/reports', { name: 'Open work', settings, shared: false }).expect(201)).body;
    const names = async (who: Caller) => (await who.get('/analytics/reports').expect(200)).body.items.map((r: any) => r.name);
    expect(await names(chidi)).toContain('Open work');
    expect(await names(bola)).not.toContain('Open work');
    await chidi.patch(`/analytics/reports/${saved.id}`, { shared: true }).expect(200);
    expect(await names(bola)).toContain('Open work');
    await bola.patch(`/analytics/reports/${saved.id}`, { name: 'Mine now' }).expect(404);
    await bola.delete(`/analytics/reports/${saved.id}`).expect(404);
    await chidi.delete(`/analytics/reports/${saved.id}`).expect(204);
  });

  it('can be exported in three formats, with its definitions, and that is written down', async () => {
    const { task } = await makeProject('=EX'.replace('=', 'X'));
    await task('TODO');
    const file = async (format: string) => {
      const r = await ceo.post('/analytics/export', { format, title: 'Ọ̀sẹ̀ report', settings: { metrics: ['OPEN_TASKS', 'ON_TIME_RATE'], by: 'PROJECT', period: 'LAST_30_DAYS' } }).buffer(true).parse((res, done) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c)).on('end', () => done(null, Buffer.concat(chunks)));
      }).expect(200);
      expect(r.headers['content-disposition']).toMatch(new RegExp(`^attachment; filename="[a-z0-9-]+\\.${format.toLowerCase()}"$`));
      return r.body as Buffer;
    };
    const text = (await file('CSV')).toString();
    expect(text).toMatch(/^\uFEFFProject,Open tasks,Finished on time \(%\)\r\n/);
    expect(text).toContain('Project XEX (XEX),1,');
    expect((await file('PDF')).subarray(0, 5).toString()).toBe('%PDF-');
    const book = await file('XLSX');
    const parts = unzip(book);
    expect(Object.keys(parts)).toContain('xl/workbook.xml');
    expect(parts['xl/worksheets/sheet1.xml']).toContain('Project XEX (XEX)');
    expect(parts['xl/worksheets/sheet2.xml']).toContain('Tasks neither finished nor cancelled');
    expect(await t.prisma.auditLog.count({ where: { action: 'analytics.exported' } })).toBe(3);
  });
});

describe('the forecast', () => {
  it('follows the pace of the last weeks, and says when there is too little to go by', async () => {
    const steady = await makeProject('STE');
    for (let week = 1; week <= 8; week++) for (let i = 0; i < 2; i++) await steady.task('DONE', { created: 70, finished: week * 7 });
    for (let i = 0; i < 4; i++) await steady.task('TODO', { created: 70 });
    const fresh = await makeProject('FRE');
    await fresh.task('TODO');
    const { items } = (await chidi.get('/analytics/forecast').expect(200)).body;
    expect(items.find((f: any) => f.projectId === steady.id)).toMatchObject({
      openTasks: 4,
      finishedPerWeek: 2,
      addedPerWeek: 0,
      tooLittleHistory: false,
      earliest: addDays(today(), 14).toISOString(),
      latest: addDays(today(), 14).toISOString(),
    });
    expect(items.find((f: any) => f.projectId === fresh.id)).toMatchObject({ openTasks: 1, tooLittleHistory: true, earliest: null, latest: null });
  });
});

/** Reads a zip by its directory, as programs do. */
function unzip(file: Buffer): Record<string, string> {
  const end = file.lastIndexOf('PK\x05\x06', undefined, 'latin1');
  const parts: Record<string, string> = {};
  let at = file.readUInt32LE(end + 16);
  for (let i = 0; i < file.readUInt16LE(end + 10); i++) {
    const [size, length, offset] = [file.readUInt32LE(at + 20), file.readUInt16LE(at + 28), file.readUInt32LE(at + 42)];
    const data = offset + 30 + length;
    parts[file.subarray(at + 46, at + 46 + length).toString()] = inflateRawSync(file.subarray(data, data + size)).toString();
    at += 46 + length;
  }
  return parts;
}

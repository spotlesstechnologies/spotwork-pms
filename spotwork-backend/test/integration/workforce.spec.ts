import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addDays, minuteOfDay, today } from '../../src/common/company-day.js';
import { shareOfYear } from '../../src/workforce/leave.service.js';
import { createTestApp, type TestApp } from '../support/app.js';

let t: TestApp;
beforeAll(async () => {
  t = await createTestApp();
});
afterAll(() => t.close());

const YEAR = today().getUTCFullYear() + 1;
const iso = (d: Date) => d.toISOString().slice(0, 10);
/** The first Monday of a month next year, so that nothing depends on the day of the test. */
const firstMonday = (month: number) => {
  let d = new Date(Date.UTC(YEAR, month - 1, 1));
  while (d.getUTCDay() !== 1) d = addDays(d, 1);
  return d;
};
const typeId = async (name: string) => (await t.prisma.leaveType.findFirstOrThrow({ where: { name } })).id;
const ask = async (name: string, start: Date, end: Date, rest: object = {}, type = 'Annual leave') =>
  (await t.as(name)).post('/leave', { typeId: await typeId(type), startDate: iso(start), endDate: iso(end), ...rest });
const decide = async (name: string, id: string, decision: string, note?: string) => {
  const who = await t.as(name);
  const { version } = (await who.get(`/requests/${id}`).expect(200)).body;
  return who.post(`/requests/${id}/decision`, { decision, note, version }).expect(200);
};
const annual = async (name: string) => (await (await t.as(name)).get(`/leave/mine?year=${YEAR}`).expect(200)).body.balances.find((b: any) => b.type.name === 'Annual leave');

describe('leave', () => {
  it('counts working days only, and is taken off once agreed', async () => {
    const monday = firstMonday(3);
    const res = await ask('seun', monday, addDays(monday, 8), { note: 'Family visit' });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ days: 7, status: 'PENDING', canCancel: false });
    expect(await annual('seun')).toMatchObject({ allowance: 20, pending: 7, taken: 0, left: 13 });
    expect((await ask('seun', addDays(monday, 8), addDays(monday, 9))).body.code).toBe('DATES_TAKEN');
    expect((await (await t.as('amara')).get(`/requests/${res.body.requestId}`)).body).toMatchObject({ purpose: 'LEAVE', typeName: 'Leave', canDecide: true, details: '7 days, paid.\n\nFamily visit' });
    // Not agreed yet, so nobody is told they will be away.
    const away = async (who: string) => (await (await t.as(who)).get(`/leave/away?from=${iso(monday)}&to=${iso(addDays(monday, 5))}`).expect(200)).body.items;
    expect(await away('zainab')).toEqual([]);
    await decide('amara', res.body.requestId, 'APPROVE');
    expect(await annual('seun')).toMatchObject({ pending: 0, taken: 7, left: 13 });
    expect(await away('zainab')).toEqual([{ person: expect.objectContaining({ firstName: 'Seun' }), startDate: monday.toISOString(), endDate: addDays(monday, 8).toISOString(), halfDay: false }]);
    expect(await away('emeka')).toEqual([]);
    // The dashboard asks about one company or department.
    const { departmentId, organisationId } = await t.prisma.membership.findFirstOrThrow({ where: { userId: t.userId('seun'), departmentId: { not: null } } });
    const other = [...t.seed.departments.values()].find((id) => id !== departmentId)!;
    const among = async (place: string) => (await (await t.as('zainab')).get(`/leave/away?from=${iso(monday)}&to=${iso(monday)}&${place}`).expect(200)).body.total;
    expect(await among(`organisationId=${organisationId}&departmentId=${departmentId}`)).toBe(1);
    expect(await among(`departmentId=${other}`)).toBe(0);
    const seun = await t.as('seun');
    expect((await seun.post(`/leave/${res.body.id}/cancel`).expect(200)).body).toMatchObject({ cancelled: true, canCancel: false });
    expect(await annual('seun')).toMatchObject({ taken: 0, left: 20 });
    expect(await away('zainab')).toEqual([]);
    expect((await seun.post(`/leave/${res.body.id}/cancel`).expect(409)).body.code).toBe('CANNOT_CANCEL');
  });

  it('leaves out public holidays', async () => {
    const monday = firstMonday(4);
    const halima = await t.as('halima');
    const setup = (await halima.post('/workforce/holidays', { date: iso(addDays(monday, 1)), name: 'Founders’ day' }).expect(201)).body;
    expect((await ask('zainab', monday, addDays(monday, 2))).body.days).toBe(2);
    expect((await ask('zainab', addDays(monday, 1), addDays(monday, 1))).body.code).toBe('DATES_TAKEN');
    expect((await ask('kelechi', addDays(monday, 1), addDays(monday, 1))).body.code).toBe('NO_WORK_DAYS');
    expect((await halima.post('/workforce/holidays', { date: iso(addDays(monday, 1)), name: 'Again' }).expect(409)).body.code).toBe('ALREADY_EXISTS');
    await halima.delete(`/workforce/holidays/${setup.holidays.find((h: any) => h.name === 'Founders’ day').id}`).expect(200);
  });

  it('refuses more than is left, also when two are asked for at once', async () => {
    const monday = firstMonday(5);
    expect((await ask('kelechi', monday, addDays(monday, 32))).body.code).toBe('NOT_ENOUGH_DAYS');
    const later = firstMonday(9);
    const both = await Promise.all([ask('kelechi', monday, addDays(monday, 18)), ask('kelechi', later, addDays(later, 18))]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
    // Without a limit there is nothing to run out of.
    expect((await ask('kelechi', firstMonday(7), addDays(firstMonday(7), 40), {}, 'Unpaid leave')).status).toBe(201);
  });

  it('refuses dates that make no sense', async () => {
    const monday = firstMonday(6);
    expect((await ask('bola', addDays(monday, 1), monday)).body.code).toBe('INVALID_DATES');
    expect((await ask('bola', monday, addDays(monday, 1), { halfDay: true })).body.code).toBe('INVALID_DATES');
    expect((await ask('bola', addDays(monday, 5), addDays(monday, 6))).body.code).toBe('NO_WORK_DAYS');
    expect((await ask('bola', monday, new Date(Date.UTC(YEAR + 1, 0, 3)))).body.code).toBe('TWO_YEARS');
    expect((await ask('bola', monday, monday, { halfDay: true })).body.days).toBe(0.5);
  });

  it('sent back is changed and asked for again', async () => {
    const monday = firstMonday(2);
    const { body } = await ask('musa', monday, addDays(monday, 4));
    await decide('ngozi', body.requestId, 'CHANGES', 'Not the first two days');
    const musa = await t.as('musa');
    const change = { typeId: await typeId('Annual leave'), startDate: iso(addDays(monday, 2)), endDate: iso(addDays(monday, 4)) };
    await (await t.as('seun')).patch(`/leave/${body.id}`, change).expect(404);
    expect((await musa.patch(`/leave/${body.id}`, change).expect(200)).body).toMatchObject({ days: 3, status: 'PENDING' });
    await decide('ngozi', body.requestId, 'REJECT', 'Too many are away');
    expect(await annual('musa')).toMatchObject({ pending: 0, taken: 0, left: 20 });
  });

  it('is private: colleagues and administrators see neither reasons nor balances', async () => {
    const monday = firstMonday(10);
    const { body } = await ask('yetunde', monday, monday, { note: 'Clinic' }, 'Sick leave');
    for (const name of ['tunde', 'amara', 'seun', 'chidi']) await (await t.as(name)).get(`/requests/${body.requestId}`).expect(404);
    expect((await (await t.as('seun')).get('/leave/people')).body.total).toBe(0);
    expect((await (await t.as('amara')).get('/leave/people')).body.items.map((i: any) => i.person.firstName)).toEqual(['Seun']);
    expect((await (await t.as('halima')).get('/leave/people?pageSize=100')).body.total).toBeGreaterThan(10);
  });

  it('is adjusted by HR with a reason, never for themselves', async () => {
    const halima = await t.as('halima');
    const change = { userId: t.userId('ibrahim'), typeId: await typeId('Annual leave'), year: YEAR, days: 3.5, reason: 'Carried over' };
    const balances = (await halima.post('/leave/adjustments', change).expect(201)).body;
    expect(balances.find((b: any) => b.type.name === 'Annual leave')).toMatchObject({ adjusted: 3.5, left: 23.5 });
    await halima.post('/leave/adjustments', { ...change, userId: t.userId('halima') }).expect(404);
    await (await t.as('folake')).post('/leave/adjustments', change).expect(403);
    await (await t.as('folake')).post('/workforce/holidays', { date: '2027-07-01', name: 'Mine' }).expect(403);
  });

  it('is shared out over the first year', () => {
    const joined = (month: number) => new Date(Date.UTC(2027, month - 1, 15));
    expect([shareOfYear(20, null, 2027), shareOfYear(20, joined(1), 2027), shareOfYear(20, joined(7), 2027), shareOfYear(20, joined(12), 2027), shareOfYear(20, joined(7), 2026), shareOfYear(20, joined(7), 2028)]).toEqual([20, 20, 10, 1.5, 0, 20]);
  });
});

describe('attendance', () => {
  const recent = `from=${iso(addDays(today(), -10))}&to=${iso(today())}`;
  it('runs from clocking in to clocking out, once at a time', async () => {
    const seun = await t.as('seun', 'WORKSPACE');
    expect((await seun.post('/attendance/clock-out').expect(409)).body.code).toBe('NOT_IN');
    const both = await Promise.all([seun.post('/attendance/clock-in', { mode: 'REMOTE' }), seun.post('/attendance/clock-in', { mode: 'REMOTE' })]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
    await seun.post('/attendance/clock-in', { mode: 'HYBRID' }).expect(400);
    expect((await seun.get(`/attendance/mine?${recent}`)).body.running).toMatchObject({ mode: 'REMOTE', endedAt: null });
    const state = async (who: string) => (await (await t.as(who)).get(`/attendance/team?date=${iso(today())}&pageSize=100`)).body.items.find((i: any) => i.person.firstName === 'Seun')?.state;
    expect(await state('amara')).toBe('IN');
    expect(await state('halima')).toBe('IN');
    for (const name of ['zainab', 'tunde', 'chidi']) expect(await state(name)).toBeUndefined();
    await seun.post('/attendance/clock-out').expect(200);
    expect(await state('amara')).toBe('OUT');
  });

  it('does not go on for days when someone forgets to clock out', async () => {
    const day = addDays(today(), -2);
    await t.prisma.clockEntry.create({ data: { userId: t.userId('zainab'), date: day, startedAt: new Date(day.getTime() + 8 * 3_600_000), mode: 'ONSITE' } });
    const zainab = await t.as('zainab');
    const mine = (await zainab.get(`/attendance/mine?${recent}`)).body;
    expect(mine.running).toBeNull();
    expect(mine.days.find((d: any) => d.date.startsWith(iso(day)))).toMatchObject({ unfinished: true, minutes: 0 });
    await zainab.post('/attendance/clock-in', { mode: 'ONSITE' }).expect(201);
  });

  it('is taken to a spreadsheet by HR, a line for each person and day', async () => {
    const day = addDays(today(), -1);
    const at = (hour: number) => new Date(day.getTime() + (hour - 1) * 3_600_000);
    const entry = await t.prisma.clockEntry.create({ data: { userId: t.userId('seun'), date: day, startedAt: at(9), endedAt: at(17.5), mode: 'REMOTE' } });
    const halima = await t.as('halima');
    const take = async (from: Date, to: Date, rest = '') => (await halima.get(`/attendance/export?from=${iso(from)}&to=${iso(to)}${rest}`).expect(200)).text.trim().split('\r\n').slice(1);
    const lines = await take(addDays(today(), -2), day);
    const of = (name: string, date: Date) => lines.filter((l) => l.includes(`,${name},`) && l.includes(iso(date)));
    expect(of('Alabi', day)).toEqual([expect.stringMatching(/,Seun,Alabi,SpotEat,Engineering,.*,Recorded,Remote,09:00,17:30,8\.50,[08]\.00,/)]);
    expect(of('Alabi', addDays(day, -1))).toEqual([expect.stringMatching(/,(Nothing recorded|Day off|Public holiday),,,,0\.00,/)]);
    const { lastName } = (await t.prisma.employeeProfile.findUniqueOrThrow({ where: { userId: t.userId('zainab') } }));
    expect(of(lastName, addDays(day, -1))).toEqual([expect.stringMatching(/,Recorded,On site,09:00,,0\.00,[08]\.00,.*Did not clock out$/)]);

    // One company only, and what someone who left did before.
    const spotride = await take(day, day, `&organisationId=${t.seed.organisations.get('spotride')}`);
    expect(spotride.length).toBeGreaterThan(0);
    expect(spotride.every((l) => l.includes(',SpotRide,'))).toBe(true);
    await t.prisma.user.update({ where: { id: t.userId('seun') }, data: { status: 'DEACTIVATED' } });
    const left = (await take(addDays(day, -1), day)).filter((l) => l.includes(',Alabi,'));
    await t.prisma.user.update({ where: { id: t.userId('seun') }, data: { status: 'ACTIVE' } });
    expect(left).toHaveLength(1);
    await t.prisma.clockEntry.delete({ where: { id: entry.id } });

    await halima.get(`/attendance/export?from=${iso(day)}&to=${iso(addDays(today(), 1))}`).expect(400);
    await halima.get(`/attendance/export?from=${iso(addDays(day, -63))}&to=${iso(day)}`).expect(400);
    // A line manager reads the page, but takes no file along.
    for (const name of ['amara', 'chidi', 'seun']) await (await t.as(name)).get(`/attendance/export?from=${iso(day)}&to=${iso(day)}`).expect(403);
    expect(await t.prisma.auditLog.count({ where: { action: 'attendance.exported' } })).toBe(3);
  });

  it('is corrected only when someone else agrees, and keeps what it was', async () => {
    const day = addDays(today(), -2);
    const zainab = await t.as('zainab');
    const change = { date: iso(day), entries: [{ startMinute: 540, endMinute: 780, mode: 'ONSITE' }, { startMinute: 840, endMinute: 1020, mode: 'REMOTE' }], reason: 'Forgot to clock out' };
    expect((await zainab.post('/attendance/corrections', { ...change, entries: [change.entries[0], { startMinute: 700, endMinute: 800, mode: 'ONSITE' }] }).expect(400)).body.code).toBe('INVALID_TIMES');
    if (minuteOfDay() < 1439) expect((await zainab.post('/attendance/corrections', { ...change, date: iso(today()), entries: [{ startMinute: 0, endMinute: 1440, mode: 'ONSITE' }] }).expect(400)).body.code).toBe('INVALID_TIMES');
    const { requestId } = (await zainab.post('/attendance/corrections', change).expect(201)).body;
    expect((await zainab.post('/attendance/corrections', change).expect(409)).body.code).toBe('ALREADY_ASKED');
    const row = async () => (await zainab.get(`/attendance/mine?${recent}`)).body.days.find((d: any) => d.date.startsWith(iso(day)));
    expect(await row()).toMatchObject({ minutes: 0, correctionId: requestId });
    await decide('chidi', requestId, 'APPROVE');
    expect(await row()).toMatchObject({ minutes: 420, unfinished: false, correctionId: null });
    expect((await t.prisma.attendanceCorrection.findUniqueOrThrow({ where: { requestId } })).before).toEqual([{ startedAt: expect.any(String), endedAt: null, mode: 'ONSITE' }]);
    expect(await t.prisma.auditLog.count({ where: { action: 'attendance.corrected' } })).toBe(1);
  });
});

describe('timesheets', () => {
  const week = addDays(today(), -((today().getUTCDay() + 6) % 7) - 7);
  const task = (key: string) => t.prisma.task.findFirstOrThrow({ where: { project: { key }, number: 1 } });

  it('are filled in, sent, closed and approved', async () => {
    const seun = await t.as('seun');
    const add = (rest: object) => seun.post('/timesheets/entries', { date: iso(week), minutes: 240, ...rest });
    expect((await add({})).body.code).toBe('NOTE_NEEDED');
    expect((await add({ taskId: (await task('RIDE')).id })).body.code).toBe('INVALID_TASK');
    expect((await add({ date: iso(addDays(today(), 1)), note: 'Later' })).body.code).toBe('INVALID_DATES');
    expect((await seun.post('/timesheets/send', { weekStart: iso(week) }).expect(400)).body.code).toBe('EMPTY_WEEK');
    await add({ taskId: (await task('EAT')).id }).expect(201);
    const sheet = (await add({ note: 'Interviews', minutes: 330 }).expect(201)).body;
    expect(sheet).toMatchObject({ state: 'OPEN', minutes: 570, canEdit: true, entries: [{ task: { ref: 'EAT-1' } }, { task: null, note: 'Interviews' }] });
    expect((await add({ note: 'All day', minutes: 1000 })).body.code).toBe('TOO_LONG');
    const sent = (await seun.post('/timesheets/send', { weekStart: iso(week) }).expect(200)).body;
    expect(sent).toMatchObject({ state: 'SENT', canEdit: false });
    for (const res of [await add({ note: 'More' }), await seun.delete(`/timesheets/entries/${sheet.entries[0].id}`), await seun.post('/timesheets/send', { weekStart: iso(week) })]) expect(res.body.code).toBe('WEEK_SENT');

    const request = (await (await t.as('amara')).get(`/requests/${sent.requestId}`).expect(200)).body;
    expect(request.title).toContain('9 h 30 min');
    expect(request.details).toContain('Other work: 5 h 30 min\nCheckout refresh: 4 h');
    await decide('amara', sent.requestId, 'CHANGES', 'Interviews were shorter');
    await seun.patch(`/timesheets/entries/${sheet.entries[1].id}`, { minutes: 240 }).expect(200);
    expect((await seun.post('/timesheets/send', { weekStart: iso(week) }).expect(200)).body).toMatchObject({ state: 'SENT', minutes: 480, requestId: sent.requestId });
    expect((await (await t.as('halima')).get(`/timesheets/export?from=${iso(week)}&to=${iso(week)}`).expect(200)).text.trim().split('\r\n')).toHaveLength(1);
    await decide('amara', sent.requestId, 'APPROVE');
    expect((await seun.get(`/timesheets/week?date=${iso(week)}`)).body).toMatchObject({ state: 'APPROVED', canEdit: false });
    const rows = (await (await t.as('halima')).get(`/timesheets/export?from=${iso(week)}&to=${iso(week)}`).expect(200)).text.trim().split('\r\n');
    expect(rows[1]).toContain(`Seun,Alabi,seun@spotwork.example,SpotEat,${iso(week)},8.00`);
    expect(await t.prisma.auditLog.count({ where: { action: 'timesheets.exported' } })).toBe(2);
  });

  it('can be sent again after they were refused', async () => {
    const bola = await t.as('bola');
    await bola.post('/timesheets/entries', { date: iso(week), minutes: 60, note: 'Planning' }).expect(201);
    const first = (await bola.post('/timesheets/send', { weekStart: iso(week) }).expect(200)).body;
    await decide('ngozi', first.requestId, 'REJECT', 'The wrong week');
    const second = (await bola.post('/timesheets/send', { weekStart: iso(week) }).expect(200)).body;
    expect(second.requestId).not.toBe(first.requestId);
    expect(second.state).toBe('SENT');
  });

  it('are read by the manager and by HR, and by nobody else', async () => {
    const of = (name: string) => `/timesheets/week?date=${iso(week)}&userId=${t.userId(name)}`;
    for (const name of ['amara', 'halima', 'ngozi']) await (await t.as(name)).get(of('seun')).expect(200);
    for (const name of ['chidi', 'zainab', 'tunde']) await (await t.as(name)).get(of('seun')).expect(404);
    expect((await (await t.as('amara')).get(`/timesheets/team?date=${iso(week)}`)).body.items).toMatchObject([{ person: { firstName: 'Seun' }, state: 'APPROVED', minutes: 480 }]);
    await (await t.as('amara')).get(`/timesheets/export?from=${iso(week)}&to=${iso(week)}`).expect(403);
  });
});

describe('hours of work', () => {
  it('have one usual schedule, and people with their own', async () => {
    const halima = await t.as('halima');
    const weekend = { name: 'Weekend', days: [6, 0], startMinute: 600, endMinute: 960, breakMinutes: 0 };
    expect((await halima.post('/workforce/schedules', { ...weekend, endMinute: 610 }).expect(400)).body.code).toBe('INVALID_TIMES');
    const setup = (await halima.post('/workforce/schedules', weekend).expect(201)).body;
    expect(setup.schedules.filter((s: any) => s.isDefault).map((s: any) => s.name)).toEqual(['Office hours']);
    const scheduleId = setup.schedules.find((s: any) => s.name === 'Weekend').id;
    await halima.post('/workforce/schedules/assign', { userId: t.userId('emeka'), scheduleId }).expect(200);
    const monday = firstMonday(8);
    expect((await ask('emeka', monday, addDays(monday, 6))).body.days).toBe(2);
    await (await t.as('bola')).post('/workforce/schedules/assign', { userId: t.userId('emeka'), scheduleId: null }).expect(403);
  });
});

describe('daily reports', () => {
  it('are not expected from someone on leave, or on a holiday', async () => {
    let day = today();
    while (day.getUTCDay() === 0 || day.getUTCDay() === 6) day = addDays(day, -1);
    await t.prisma.holiday.deleteMany();
    await t.prisma.dailyReport.deleteMany({ where: { userId: t.userId('seun') } });
    const listed = async () => (await (await t.as('amara')).get(`/daily-reports?date=${iso(day)}&pageSize=100`).expect(200)).body.items.map((i: any) => i.person.firstName);
    expect(await listed()).toContain('Seun');
    const { body } = await ask('seun', day, day, {}, 'Sick leave');
    expect(await listed()).toContain('Seun');
    await decide('amara', body.requestId, 'APPROVE');
    expect(await listed()).not.toContain('Seun');
    expect((await (await t.as('ngozi')).get(`/daily-reports?date=${iso(day)}&pageSize=100&state=MISSING`)).body.items.length).toBeGreaterThan(0);
    await (await t.as('halima')).post('/workforce/holidays', { date: iso(day), name: 'Announced today' }).expect(201);
    expect((await (await t.as('ngozi')).get(`/daily-reports?date=${iso(day)}&pageSize=100&state=MISSING`)).body.items).toEqual([]);
  });
});

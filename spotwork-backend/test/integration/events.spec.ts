import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { EventRemindersService } from '../../src/events/event-reminders.service.js';
import { createTestApp, type TestApp } from '../support/app.js';

let t: TestApp;
beforeAll(async () => {
  t = await createTestApp();
});
afterAll(() => t.close());

/** A Monday far enough ahead that no reminder of the sample data gets in the way. */
const at = (day: number, time: string) => `2027-03-${String(day).padStart(2, '0')}T${time}:00+01:00`;
const range = '/events?from=2027-03-01&to=2027-03-31';
const plan = async (name: string, rest: object = {}) => {
  const who = await t.as(name);
  const res = await who.post('/events', { title: 'Menu review', start: at(1, '10:00'), end: at(1, '11:00'), ...rest });
  return { who, res, id: res.body.id as string };
};
const ids = (res: { body: any }) => res.body.items.map((e: any) => e.id);
const told = (name: string) => t.prisma.notification.findMany({ where: { userId: t.userId(name), topic: 'EVENTS' }, orderBy: { id: 'asc' } });

describe('private events', () => {
  it('are seen by those invited and by nobody else, whatever their role', async () => {
    const { who, res, id } = await plan('amara', { place: 'Room 2', description: 'Bring the costs', inviteIds: [t.userId('seun')] });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ title: 'Menu review', mine: true, reply: null, canEdit: true, repeats: false, invited: [{ person: { firstName: 'Seun' }, reply: 'WAITING' }] });
    const seun = await t.as('seun');
    expect((await seun.get(`/events/${id}`).expect(200)).body).toMatchObject({ reply: 'WAITING', mine: false, canEdit: false, description: 'Bring the costs' });
    for (const name of ['adaeze', 'tunde', 'chidi', 'zainab']) {
      const other = await t.as(name);
      await other.get(`/events/${id}`).expect(404);
      expect(ids(await other.get(range))).not.toContain(id);
      await other.patch(`/events/${id}`, { title: 'Mine now' }).expect(404);
      await other.post(`/events/${id}/reply`, { reply: 'YES' }).expect(404);
    }
    await seun.patch(`/events/${id}`, { title: 'Mine now' }).expect(403);
    await seun.post(`/events/${id}/cancel`, {}).expect(403);
    expect(ids(await who.get(range))).toContain(id);
  });

  it('are told to whoever is invited, and the answer to the organiser', async () => {
    const { who, id } = await plan('amara', { title: 'Kitchen visit', inviteIds: [t.userId('zainab')] });
    expect((await told('zainab')).at(-1)).toMatchObject({ title: 'Amara Nwosu invited you to Kitchen visit', detail: 'Monday 1 March, 10:00 Lagos time', link: `/calendar/${id}` });
    const zainab = await t.as('zainab');
    expect((await zainab.post(`/events/${id}/reply`, { reply: 'NO' }).expect(200)).body.reply).toBe('NO');
    expect((await told('amara')).at(-1)!.title).toBe('Zainab Yusuf cannot come to Kitchen visit');
    expect((await told('zainab')).at(-1)!.readAt).not.toBeNull();
    // Refused, it leaves the calendar but can still be opened.
    expect(ids(await zainab.get(range))).not.toContain(id);
    await zainab.get(`/events/${id}`).expect(200);
    expect((await who.get(`/events/${id}`)).body.invited[0].reply).toBe('NO');
  });

  it('can only include people the organiser works with', async () => {
    // A contractor knows their team.
    expect((await plan('grace', { inviteIds: [t.userId('bola')] })).res.body.code).toBe('PERSON_UNAVAILABLE');
    expect((await plan('grace', { inviteIds: [t.userId('zainab')] })).res.status).toBe(201);
  });

  it('refuse times that make no sense', async () => {
    const wrong = [
      { end: at(1, '10:00') },
      { end: at(20, '10:00') },
      { end: at(3, '10:00'), frequency: 'WEEKLY' },
      { allDay: true },
      { start: at(6, '10:00'), end: at(6, '11:00'), frequency: 'WEEKDAYS' },
      { frequency: 'DAILY', until: '2027-02-28' },
    ];
    for (const rest of wrong) expect((await plan('amara', rest)).res.body.code, JSON.stringify(rest)).toBe('INVALID_TIME');
    await (await t.as('amara')).get('/events?from=2027-03-01&to=2027-06-01').expect(400);
  });
});

describe('changing an event', () => {
  it('asks everyone again when the time moves, and not when the words do', async () => {
    const { who, id } = await plan('amara', { title: 'Tasting', inviteIds: [t.userId('seun'), t.userId('zainab')] });
    const seun = await t.as('seun');
    await seun.post(`/events/${id}/reply`, { reply: 'YES' }).expect(200);
    const before = (await told('seun')).length;
    expect((await who.patch(`/events/${id}`, { description: 'New words' }).expect(200)).body.invited[0].reply).toBe('YES');
    expect(await told('seun')).toHaveLength(before);
    const moved = await who.patch(`/events/${id}`, { start: at(2, '10:00'), end: at(2, '11:00'), inviteIds: [t.userId('seun'), t.userId('kelechi')] }).expect(200);
    expect(moved.body.invited.map((i: any) => [i.person.firstName, i.reply])).toEqual([['Seun', 'WAITING'], ['Kelechi', 'WAITING']]);
    expect((await told('seun')).at(-1)!.title).toBe('Amara Nwosu moved Tasting');
    expect((await told('zainab')).at(-1)).toMatchObject({ title: 'Amara Nwosu took you off the invitation to Tasting', link: '/calendar' });
    expect((await told('kelechi')).at(-1)!.title).toBe('Amara Nwosu invited you to Tasting');
    await (await t.as('zainab')).get(`/events/${id}`).expect(404);
  });

  it('cancels one day of a series, and then all of it', async () => {
    const { who, id } = await plan('amara', { title: 'Stand-up', frequency: 'WEEKDAYS', inviteIds: [t.userId('seun')], until: '2027-03-05' });
    const seen = async () => (await who.get(range)).body.items.filter((e: any) => e.id === id).map((e: any) => e.day.slice(0, 10));
    expect(await seen()).toEqual(['2027-03-01', '2027-03-02', '2027-03-03', '2027-03-04', '2027-03-05']);
    expect((await who.post(`/events/${id}/cancel`, { day: '2027-03-06' }).expect(400)).body.code).toBe('INVALID_DAY');
    expect((await who.post(`/events/${id}/cancel`, { day: '2027-03-03' }).expect(200)).body.next.map((n: any) => n.day.slice(0, 10))).toEqual(['2027-03-01', '2027-03-02', '2027-03-04', '2027-03-05']);
    expect((await told('seun')).at(-1)).toMatchObject({ title: 'Amara Nwosu cancelled Stand-up', detail: 'Only on Wednesday 3 March' });
    expect(await seen()).toEqual(['2027-03-01', '2027-03-02', '2027-03-04', '2027-03-05']);
    expect((await who.post(`/events/${id}/cancel`, {}).expect(200)).body).toMatchObject({ cancelled: true, canEdit: false, next: [] });
    expect(await seen()).toEqual([]);
    expect((await who.patch(`/events/${id}`, { title: 'Back' }).expect(409)).body.code).toBe('EVENT_CANCELLED');
  });
});

describe('company calendars', () => {
  it('reach everyone who works there, and only with the permission', async () => {
    const organisationId = t.seed.organisations.get('spoteat');
    const holiday = { title: 'Office closed', start: at(8, '00:00'), end: at(9, '00:00'), allDay: true, organisationId };
    expect((await plan('zainab', holiday)).res.status).toBe(403);
    // Who leads one department keeps its calendar, not the calendar of the company.
    expect((await plan('chidi', holiday)).res.status).toBe(403);
    const own = await plan('chidi', { ...holiday, departmentId: t.seed.departments.get('spoteat/Engineering') });
    expect(own.res.status).toBe(201);
    await (await t.as('bola')).get(`/events/${own.id}`).expect(404);
    const { res, id } = await plan('ngozi', holiday);
    expect(res.status).toBe(201);
    expect(ids(await (await t.as('kelechi')).get(range))).toContain(id);
    const seen = (await (await t.as('kelechi')).get(`/events/${id}`).expect(200)).body;
    expect(seen).toMatchObject({ calendarName: 'SpotEat', allDay: true, canEdit: false, reply: null, invited: [] });
    // Another company, and a contractor.
    for (const name of ['bola', 'grace']) await (await t.as(name)).get(`/events/${id}`).expect(404);
    expect(await t.prisma.auditLog.count({ where: { action: 'event.created', resourceId: id } })).toBe(1);
    // Nobody can place one on a calendar elsewhere.
    expect((await plan('chidi', { ...holiday, organisationId: t.seed.organisations.get('spotride') })).res.status).toBe(403);
  });

  it('of the parent include the companies beneath', async () => {
    const { id } = await plan('ngozi', { title: 'Town hall', organisationId: t.seed.organisations.get('spotless') });
    for (const name of ['kelechi', 'bola', 'ibrahim']) expect(ids(await (await t.as(name)).get(range))).toContain(id);
  });
});

describe('availability', () => {
  it('says when, never what, and only about people the caller works with', async () => {
    const { who, id } = await plan('chidi', { title: 'Secret plans', start: at(15, '10:00'), end: at(15, '11:00'), inviteIds: [t.userId('seun')] });
    const amara = await t.as('amara');
    const ask = (names: string[]) => amara.post('/events/availability', { userIds: names.map(t.userId), start: at(15, '09:00'), end: at(15, '18:00') });
    const res = await ask(['seun', 'chidi', 'kelechi']).expect(200);
    const busy = [{ start: new Date(at(15, '10:00')).toISOString(), end: new Date(at(15, '11:00')).toISOString() }];
    expect(res.body.items.map((i: any) => i.busy)).toEqual([busy, busy, []]);
    expect(JSON.stringify(res.body)).not.toContain('Secret');
    await (await t.as('seun')).post(`/events/${id}/reply`, { reply: 'NO' }).expect(200);
    expect((await ask(['seun'])).body.items[0].busy).toEqual([]);
    await who.get(`/events/${id}`).expect(200);
    const grace = await t.as('grace');
    expect((await grace.post('/events/availability', { userIds: [t.userId('bola')], start: at(15, '09:00'), end: at(15, '18:00') }).expect(400)).body.code).toBe('PERSON_UNAVAILABLE');
  });
});

describe('reminders', () => {
  it('come once, at the right time, to those who did not refuse', async () => {
    const { id } = await plan('bola', { title: 'Driver briefing', start: at(22, '09:00'), end: at(22, '09:30'), frequency: 'DAILY', remindMinutes: 15, inviteIds: [t.userId('emeka')] });
    const reminders = t.app.get(EventRemindersService);
    const count = () => t.prisma.notification.count({ where: { key: { startsWith: `event:${id}` } } });
    await reminders.run(new Date(at(22, '08:44')));
    expect(await count()).toBe(0);
    await Promise.all([reminders.run(new Date(at(22, '08:45'))), reminders.run(new Date(at(22, '08:46')))]);
    expect(await count()).toBe(2);
    expect((await told('emeka')).at(-1)!.title).toMatch(/^Driver briefing starts (tomorrow )?at 09:00$/);
    // Too late to be of use.
    await reminders.run(new Date(at(23, '09:01')));
    expect(await count()).toBe(2);
    await (await t.as('emeka')).post(`/events/${id}/reply`, { reply: 'NO' }).expect(200);
    await reminders.run(new Date(at(24, '08:50')));
    expect(await count()).toBe(3);
  });
});

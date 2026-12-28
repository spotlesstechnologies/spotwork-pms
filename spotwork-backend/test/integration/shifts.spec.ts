import { afterAll, beforeAll, expect, it } from 'vitest';
import { createTestApp, type TestApp } from '../support/app.js';

let t: TestApp;
type Caller = Awaited<ReturnType<TestApp['as']>>;
let hr: Caller;
let seun: Caller;
let organisationId: string;
const DAY = 86_400_000;
const monday = (() => {
  const d = new Date(Date.now() + 14 * DAY);
  return new Date(Date.parse(d.toISOString().slice(0, 10)) - ((d.getUTCDay() + 6) % 7) * DAY);
})();
const day = (n: number) => new Date(monday.getTime() + n * DAY).toISOString().slice(0, 10);
beforeAll(async () => {
  t = await createTestApp();
  hr = await t.as('halima');
  seun = await t.as('seun', 'WORKSPACE');
  organisationId = (await t.prisma.membership.findFirstOrThrow({ where: { userId: t.userId('seun'), isPrimary: true } })).organisationId;
});
afterAll(() => t.close());

const morning = { startMinute: 480, endMinute: 960, breakMinutes: 60, name: 'Front desk' };
const night = { startMinute: 1320, endMinute: 1800, breakMinutes: 0, name: 'Night guard' };
const week = async (who: Caller, n = 0) => (await who.get(`/shifts/week?day=${day(n)}&pageSize=100`).expect(200)).body;
const rowOf = (body: any, name: string) => body.items.find((i: any) => i.person.id === t.userId(name));

it('keeps a plan to those who plan until it is published', async () => {
  await hr.post('/shifts', { ...morning, userId: t.userId('seun'), days: [day(0), day(1)] }).expect(204);
  expect((await seun.get('/shifts/mine').expect(200)).body).toEqual({ items: [], total: 0, open: [] });
  const plan = await week(hr, 3);
  expect(plan.days).toHaveLength(7);
  expect(plan.drafts).toBe(2);
  expect(rowOf(plan, 'seun')).toMatchObject({ minutes: 840, shifts: [{ published: false, warnings: [] }, { name: 'Front desk' }] });

  expect((await hr.post('/shifts/publish', { day: day(4) }).expect(200)).body).toEqual({ shifts: 2, people: 1 });
  expect((await hr.post('/shifts/publish', { day: day(4) }).expect(200)).body).toEqual({ shifts: 0, people: 0 });
  expect((await seun.get('/shifts/mine')).body.total).toBe(2);
  const told = await t.prisma.notification.findMany({ where: { userId: t.userId('seun'), link: '/shifts' } });
  expect(told.map((n) => n.title)).toEqual(['You have 2 new shifts']);
});

it('refuses two shifts at once, across midnight too, and warns of short rest', async () => {
  const make = (more: object, days: string[]) => hr.post('/shifts', { userId: t.userId('seun'), ...more, days });
  expect((await make(morning, [day(1)]).expect(409)).body.code).toBe('SHIFT_OVERLAP');
  await make(night, [day(2)]).expect(204);
  expect((await make({ ...morning, startMinute: 300 }, [day(3)]).expect(409)).body.code).toBe('SHIFT_OVERLAP');
  await make(morning, [day(3)]).expect(204);
  const shifts = rowOf(await week(hr), 'seun').shifts;
  expect(shifts.map((s: any) => s.warnings)).toEqual([[], [], ['REST'], ['REST']]);
  // All days or none.
  expect((await make(morning, [day(5), day(1)]).expect(409)).body.code).toBe('SHIFT_OVERLAP');
  expect(rowOf(await week(hr), 'seun').shifts).toHaveLength(4);
  for (const wrong of [{ endMinute: 480 }, { endMinute: 1500 }, { breakMinutes: 240, endMinute: 600 }]) expect((await make({ ...morning, ...wrong }, [day(5)]).expect(400)).body.code).toBe('INVALID_TIMES');
});

it('tells the person of a change to a published shift, and of nothing in a draft', async () => {
  const titles = async (name: string) => (await t.prisma.notification.findMany({ where: { userId: t.userId(name), link: '/shifts' }, orderBy: { id: 'asc' } })).map((n) => n.title);
  const [first, second, draft] = rowOf(await week(hr), 'seun').shifts;
  await hr.patch(`/shifts/${draft.id}`, { startMinute: 1330 }).expect(204);
  await hr.patch(`/shifts/${first.id}`, { note: 'Ask for the keys' }).expect(204);
  expect(await titles('seun')).toHaveLength(1);
  expect((await hr.patch(`/shifts/${first.id}`, { endMinute: 400 }).expect(400)).body.code).toBe('INVALID_TIMES');
  await hr.patch(`/shifts/${first.id}`, { startMinute: 540 }).expect(204);
  expect((await titles('seun')).at(-1)).toBe('A shift of yours was changed');
  await hr.patch(`/shifts/${second.id}`, { userId: t.userId('amara') }).expect(204);
  expect((await titles('seun')).at(-1)).toBe('A shift of yours was given to someone else');
  expect(await titles('amara')).toEqual(['You have a new shift']);
  await hr.delete(`/shifts/${second.id}`).expect(204);
  expect((await titles('amara')).at(-1)).toBe('A shift of yours was cancelled');
});

it('shows agreed leave beside the plan, and leaves those days out of a copy', async () => {
  const seunId = t.userId('seun');
  const { id: typeId } = await t.prisma.leaveType.findFirstOrThrow();
  const sent = await seun.post('/leave', { typeId, startDate: day(7), endDate: day(8), note: 'Family' });
  expect(sent.status, JSON.stringify(sent.body)).toBeLessThan(300);
  await t.prisma.workRequest.updateMany({ where: { leave: { is: { userId: seunId } } }, data: { status: 'APPROVED' } });

  // Monday falls on leave; the night on Wednesday and the morning on Thursday do not.
  expect((await hr.post('/shifts/copy', { from: day(0), to: day(7) }).expect(200)).body).toEqual({ made: 2, skipped: 1 });
  expect((await hr.post('/shifts/copy', { from: day(0), to: day(7) }).expect(200)).body).toEqual({ made: 0, skipped: 3 });
  expect((await hr.post('/shifts/copy', { from: day(0), to: day(5) }).expect(400)).body.code).toBe('SAME_WEEK');
  const row = rowOf(await week(hr, 7), 'seun');
  expect(row.leave.map((d: string) => d.slice(0, 10))).toEqual([day(7), day(8)]);
  await hr.post('/shifts', { ...morning, userId: seunId, days: [day(8)] }).expect(204);
  expect(rowOf(await week(hr, 7), 'seun').shifts[0].warnings).toEqual(['LEAVE']);
});

it('lets people offer for an open shift, and the planner decide', async () => {
  await hr.post('/shifts', { ...morning, name: 'Saturday stock', organisationId, days: [day(5)] }).expect(204);
  const shift = (await week(hr)).open[0];
  expect(shift).toMatchObject({ person: null, offers: [], name: 'Saturday stock' });
  await seun.post(`/shifts/${shift.id}/offer`, { offer: true }).expect(404); // A draft.
  await hr.post('/shifts/publish', { day: day(0) }).expect(200);
  await seun.post(`/shifts/${shift.id}/offer`, { offer: true }).expect(204);
  await seun.post(`/shifts/${shift.id}/offer`, { offer: true }).expect(204);
  expect((await seun.get('/shifts/mine')).body.open).toEqual([expect.objectContaining({ id: shift.id, offered: true })]);
  expect(await t.prisma.notification.count({ where: { userId: t.userId('halima'), title: 'Seun Alabi would take an open shift' } })).toBe(1);
  // Someone of another company does not see it.
  const stranger = await t.prisma.membership.findFirstOrThrow({ where: { isPrimary: true, organisationId: { not: organisationId }, user: { status: 'ACTIVE', memberships: { none: { organisationId } } } }, include: { user: { include: { profile: true } } } });
  const other = await t.as(stranger.user.profile!.firstName.toLowerCase());
  expect((await other.get('/shifts/mine').expect(200)).body.open).toEqual([]);
  await other.post(`/shifts/${shift.id}/offer`, { offer: true }).expect(404);

  expect((await week(hr)).open[0].offers.map((p: any) => p.id)).toEqual([t.userId('seun')]);
  await hr.patch(`/shifts/${shift.id}`, { userId: t.userId('seun') }).expect(204);
  expect((await week(hr)).open).toEqual([]);
  expect((await seun.get('/shifts/mine')).body.open).toEqual([]);
  expect(await t.prisma.shiftOffer.count()).toBe(0);
});

it('is planned only by those who look after the person', async () => {
  const seunId = t.userId('seun');
  const { id } = await t.prisma.shift.findFirstOrThrow({ where: { userId: seunId } });
  // Their own shifts, and those of colleagues, are not for staff to change.
  for (const who of [seun, await t.as('grace', 'WORKSPACE')]) {
    expect((await week(who)).items.map((i: any) => i.person.id)).not.toContain(seunId);
    expect((await who.post('/shifts', { ...morning, userId: seunId, days: [day(6)] }).expect(400)).body.code).toBe('INVALID_PERSON');
    await who.patch(`/shifts/${id}`, { name: 'Mine' }).expect(404);
    await who.delete(`/shifts/${id}`).expect(404);
    await who.post('/shifts', { ...morning, organisationId, days: [day(6)] }).expect(403);
  }
  // A line manager without any role plans for direct reports, and for nobody else.
  const managerId = t.userId('zainab');
  await t.prisma.roleAssignment.deleteMany({ where: { userId: managerId } });
  await t.prisma.employeeProfile.update({ where: { userId: seunId }, data: { managerId } });
  const manager = await t.as('zainab', 'WORKSPACE');
  const plan = await week(manager);
  expect(plan.canPlanOpen).toBe(false);
  expect(plan.items.map((i: any) => i.person.id)).toContain(seunId);
  await manager.patch(`/shifts/${id}`, { note: 'From your manager' }).expect(204);
  await manager.patch(`/shifts/${id}`, { userId: null }).expect(403);
  expect((await manager.post('/shifts', { ...morning, userId: managerId, days: [day(6)] }).expect(400)).body.code).toBe('INVALID_PERSON');
});

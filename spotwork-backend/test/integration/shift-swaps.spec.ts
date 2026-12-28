import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { createTestApp, type TestApp } from '../support/app.js';

let t: TestApp;
type Caller = Awaited<ReturnType<TestApp['as']>>;
let hr: Caller;
/** Line manager of both. */
let amara: Caller;
let seun: Caller;
let grace: Caller;
const DAY = 86_400_000;
const monday = (() => {
  const d = new Date(Date.now() + 14 * DAY);
  return new Date(Date.parse(d.toISOString().slice(0, 10)) - ((d.getUTCDay() + 6) % 7) * DAY);
})();
const day = (n: number) => new Date(monday.getTime() + n * DAY).toISOString().slice(0, 10);
const morning = { startMinute: 480, endMinute: 960, breakMinutes: 60, name: 'Front desk' };
const late = { startMinute: 840, endMinute: 1320, breakMinutes: 30, name: 'Kitchen' };

beforeAll(async () => {
  t = await createTestApp();
  const at = await t.prisma.membership.findFirstOrThrow({ where: { userId: t.userId('seun'), isPrimary: true } });
  await t.prisma.membership.deleteMany({ where: { userId: t.userId('grace') } });
  await t.prisma.membership.create({ data: { userId: t.userId('grace'), organisationId: at.organisationId, departmentId: at.departmentId, isPrimary: true } });
  await t.prisma.employeeProfile.updateMany({ where: { userId: { in: [t.userId('seun'), t.userId('grace')] } }, data: { managerId: t.userId('amara') } });
  hr = await t.as('halima');
  amara = await t.as('amara');
  seun = await t.as('seun', 'WORKSPACE');
  grace = await t.as('grace', 'WORKSPACE');
});
afterAll(() => t.close());
beforeEach(async () => {
  await t.prisma.shift.deleteMany();
  await t.prisma.notification.deleteMany();
});

async function shift(name: string, n: number, times: object = morning, publish = true): Promise<string> {
  await amara.post('/shifts', { ...morning, ...times, userId: t.userId(name), days: [day(n)] }).expect(204);
  const { id } = await t.prisma.shift.findFirstOrThrow({ where: { userId: t.userId(name) }, orderBy: { id: 'desc' } });
  if (publish) await t.prisma.shift.update({ where: { id }, data: { publishedAt: new Date(), note: 'Only for whoever has it' } });
  return id;
}
const ask = (id: string, more: object = {}) => seun.post(`/shifts/${id}/swap`, { userId: t.userId('grace'), ...more });
const latest = async () => (await t.prisma.shiftSwap.findFirstOrThrow({ orderBy: { id: 'desc' } })).id;
const holder = async (id: string) => (await t.prisma.shift.findUniqueOrThrow({ where: { id } })).userId;
const told = async (name: string) => (await t.prisma.notification.findMany({ where: { userId: t.userId(name) }, orderBy: { id: 'asc' } })).map((n) => n.title);
const agreed = async (id: string, more: object = {}) => {
  await ask(id, more).expect(204);
  const swap = await latest();
  await grace.post(`/shifts/swaps/${swap}/answer`, { accept: true }).expect(204);
  return swap;
};

it('swaps two shifts once the colleague agreed and the planner decided', async () => {
  const [mine, theirs] = [await shift('seun', 0), await shift('grace', 2, late)];
  const { items } = (await seun.get(`/shifts/${mine}/colleagues`).expect(200)).body;
  expect(items.map((i: any) => i.person.id)).not.toContain(t.userId('seun'));
  expect(items.find((i: any) => i.person.id === t.userId('grace')).shifts).toEqual([expect.objectContaining({ id: theirs, name: 'Kitchen', note: '' })]);

  await ask(mine, { returnShiftId: theirs, note: 'I have a wedding' }).expect(204);
  const id = await latest();
  expect(await told('grace')).toEqual(['Seun Alabi asks you to swap shifts']);
  expect(JSON.stringify(await t.prisma.notification.findMany())).not.toContain('wedding');
  expect((await grace.get('/shifts/swaps/mine').expect(200)).body.items[0]).toMatchObject({ state: 'ASKED', note: 'I have a wedding', shift: { id: mine, note: '' }, returnShift: { id: theirs } });
  expect((await amara.get('/shifts/swaps').expect(200)).body.total).toBe(0);
  expect((await amara.post(`/shifts/swaps/${id}/decide`, { approve: true }).expect(409)).body.code).toBe('SWAP_WAITS');

  await grace.post(`/shifts/swaps/${id}/answer`, { accept: true }).expect(204);
  expect(await holder(mine)).toBe(t.userId('seun'));
  // Whoever is closest is told, not everyone with a role.
  expect(await told('amara')).toEqual(['A swap of shifts waits for you']);
  expect(await told('halima')).toEqual([]);
  expect((await amara.get('/shifts/swaps')).body.items[0]).toMatchObject({ id, warnings: [], returnWarnings: [] });

  await amara.post(`/shifts/swaps/${id}/decide`, { approve: true }).expect(204);
  expect([await holder(mine), await holder(theirs)]).toEqual([t.userId('grace'), t.userId('seun')]);
  expect((await told('seun')).at(-1)).toBe('Your swap of shifts was agreed');
  expect((await told('grace')).at(-1)).toBe('Your swap of shifts was agreed');
  expect((await seun.get('/shifts/swaps/mine')).body.items[0].state).toBe('APPROVED');
  expect(await t.prisma.auditLog.count({ where: { action: 'shift.swapped', resourceId: mine, actorId: t.userId('amara') } })).toBe(1);
  expect((await amara.post(`/shifts/swaps/${id}/decide`, { approve: true }).expect(409)).body.code).toBe('SWAP_CLOSED');
});

it('changes nothing when someone says no, or takes it back', async () => {
  const mine = await shift('seun', 0);
  const again = async (what: () => Promise<unknown>, state: string) => {
    await what();
    expect(await holder(mine)).toBe(t.userId('seun'));
    expect((await t.prisma.shiftSwap.findUniqueOrThrow({ where: { id: await latest() } })).state).toBe(state);
  };
  await ask(mine).expect(204);
  expect((await ask(mine).expect(409)).body.code).toBe('SWAP_OPEN');
  await again(async () => grace.post(`/shifts/swaps/${await latest()}/answer`, { accept: false }).expect(204), 'DECLINED');
  await ask(mine).expect(204);
  await again(async () => seun.post(`/shifts/swaps/${await latest()}/withdraw`).expect(204), 'WITHDRAWN');
  // Until it is decided, whoever agreed may change their mind.
  await agreed(mine);
  await again(async () => grace.post(`/shifts/swaps/${await latest()}/answer`, { accept: false }).expect(204), 'DECLINED');
  await agreed(mine);
  await again(async () => amara.post(`/shifts/swaps/${await latest()}/decide`, { approve: false, reason: 'You are needed there' }).expect(204), 'REFUSED');
  expect((await seun.get('/shifts/swaps/mine')).body.items[0].reason).toBe('You are needed there');
});

it('can be decided only by someone who plans for both, and answered only by whoever was asked', async () => {
  const mine = await shift('seun', 0);
  await ask(mine).expect(204);
  const id = await latest();
  const other = await t.as('kelechi', 'WORKSPACE');
  for (const who of [seun, amara, other]) await who.post(`/shifts/swaps/${id}/answer`, { accept: true }).expect(404);
  for (const who of [grace, amara, other]) await who.post(`/shifts/swaps/${id}/withdraw`).expect(404);
  await grace.post(`/shifts/swaps/${id}/answer`, { accept: true }).expect(204);
  for (const who of [seun, grace, other]) {
    await who.post(`/shifts/swaps/${id}/decide`, { approve: true }).expect(404);
    expect((await who.get('/shifts/swaps').expect(200)).body.items).toEqual([]);
  }
  expect((await other.get('/shifts/swaps/mine')).body.items).toEqual([]);
  // Manager of only one of them.
  await t.prisma.employeeProfile.update({ where: { userId: t.userId('grace') }, data: { managerId: t.userId('chidi') } });
  const roles = await t.prisma.roleAssignment.findMany({ where: { userId: t.userId('amara') } });
  await t.prisma.roleAssignment.deleteMany({ where: { userId: t.userId('amara') } });
  await amara.post(`/shifts/swaps/${id}/decide`, { approve: true }).expect(404);
  await t.prisma.roleAssignment.createMany({ data: roles });
  await t.prisma.employeeProfile.update({ where: { userId: t.userId('grace') }, data: { managerId: t.userId('amara') } });
  await hr.post(`/shifts/swaps/${id}/decide`, { approve: true }).expect(204);
  expect(await holder(mine)).toBe(t.userId('grace'));
});

it('is only for own, published, coming shifts, and for colleagues of the same place', async () => {
  const mine = await shift('seun', 0);
  const draft = await shift('seun', 1, morning, false);
  const theirs = await shift('grace', 3);
  for (const id of [draft, theirs]) {
    await ask(id).expect(404);
    await seun.get(`/shifts/${id}/colleagues`).expect(404);
  }
  const at = await t.prisma.membership.findFirstOrThrow({ where: { userId: t.userId('seun'), isPrimary: true } });
  const stranger = await t.prisma.user.findFirstOrThrow({ where: { status: 'ACTIVE', memberships: { none: { organisationId: at.organisationId } } } });
  for (const userId of [stranger.id, t.userId('seun')]) expect((await ask(mine, { userId }).expect(400)).body.code).toBe('INVALID_PERSON');
  expect((await ask(mine, { returnShiftId: draft }).expect(400)).body.code).toBe('INVALID_SHIFT');
  await t.prisma.shift.update({ where: { id: mine }, data: { day: new Date(Date.now() - DAY) } });
  await ask(mine).expect(404);
});

it('refuses two shifts at once, says nothing of drafts, and warns the planner', async () => {
  const mine = await shift('seun', 0);
  const same = await shift('grace', 0, late);
  expect((await ask(mine).expect(409)).body.code).toBe('SHIFT_OVERLAP');
  // In exchange for the one that is in the way, it can be done.
  await ask(mine, { returnShiftId: same }).expect(204);
  await t.prisma.shift.deleteMany({ where: { id: same } });

  await t.prisma.shift.update({ where: { id: await shift('grace', 0, late, false) }, data: { publishedAt: null } });
  const id = await agreed(mine);
  expect((await amara.post(`/shifts/swaps/${id}/decide`, { approve: true }).expect(409)).body.code).toBe('SHIFT_OVERLAP');
  expect(await holder(mine)).toBe(t.userId('seun'));
  await t.prisma.shift.deleteMany({ where: { userId: t.userId('grace') } });
  await shift('grace', 1, { startMinute: 60, endMinute: 400 });
  expect((await amara.get('/shifts/swaps')).body.items[0].warnings).toEqual(['REST']);
  expect((await seun.get('/shifts/swaps/mine')).body.items[0]).not.toHaveProperty('warnings');
});

it('is off once the plan changes, and stays when only a note does', async () => {
  const [mine, theirs] = [await shift('seun', 0), await shift('grace', 2, late)];
  await agreed(mine, { returnShiftId: theirs });
  const state = async () => (await t.prisma.shiftSwap.findUnique({ where: { id: await latest() } }))?.state;
  await amara.patch(`/shifts/${theirs}`, { note: 'Bring the keys' }).expect(204);
  expect(await state()).toBe('ACCEPTED');
  await amara.patch(`/shifts/${theirs}`, { startMinute: 850 }).expect(204);
  expect(await state()).toBe('LAPSED');
  for (const name of ['seun', 'grace']) expect(await told(name)).toContain('A swap of shifts is off, because the plan changed');
  await ask(mine).expect(204);
  await amara.delete(`/shifts/${mine}`).expect(204);
  expect((await told('grace')).at(-1)).toBe('A swap of shifts is off, because the plan changed');
});

it('gives a shift to one person only, however many changes come at once', async () => {
  const [mine, theirs] = [await shift('seun', 0), await shift('grace', 2, late)];
  const id = await agreed(mine, { returnShiftId: theirs });
  const answers = await Promise.all([
    amara.post(`/shifts/swaps/${id}/decide`, { approve: true }),
    hr.post(`/shifts/swaps/${id}/decide`, { approve: true }),
    hr.post(`/shifts/swaps/${id}/decide`, { approve: false }),
    grace.post(`/shifts/swaps/${id}/answer`, { accept: false }),
    seun.post(`/shifts/swaps/${id}/withdraw`),
    amara.patch(`/shifts/${mine}`, { startMinute: 490 }),
    hr.patch(`/shifts/${theirs}`, { startMinute: 850 }),
  ]);
  const codes = answers.map((a) => a.status);
  expect(codes.filter((c) => ![204, 409].includes(c)), JSON.stringify(answers.map((a) => a.body))).toEqual([]);
  // Of the five about the swap, one counts at most. The two changes of the plan always work.
  expect(codes.slice(0, 5).filter((c) => c === 204).length).toBeLessThanOrEqual(1);
  expect(codes.slice(5)).toEqual([204, 204]);
  const { state } = await t.prisma.shiftSwap.findUniqueOrThrow({ where: { id } });
  expect([await holder(mine), await holder(theirs)]).toEqual(state === 'APPROVED' ? [t.userId('grace'), t.userId('seun')] : [t.userId('seun'), t.userId('grace')]);
});

it('lets both shifts of a swap change at the same moment', async () => {
  const [mine, theirs] = [await shift('seun', 0), await shift('grace', 2, late)];
  const id = await agreed(mine, { returnShiftId: theirs });
  await t.prisma.notification.deleteMany();
  const blocked = async () => (await t.prisma.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`)[0]!.n;
  let answers: Promise<{ status: number }[]> | undefined;
  // Holding the swap brings both changes to the same point: each with its own shift and person, waiting for the swap.
  await t.prisma.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "ShiftSwap" WHERE "id" = ${id}::uuid FOR UPDATE`;
      answers = Promise.all([amara.patch(`/shifts/${mine}`, { startMinute: 490 }), hr.patch(`/shifts/${theirs}`, { startMinute: 850 })]);
      await expect.poll(blocked, { timeout: 10_000 }).toBe(2);
    },
    { timeout: 15_000 },
  );
  expect((await answers!).map((a) => a.status)).toEqual([204, 204]);
  expect((await t.prisma.shiftSwap.findUniqueOrThrow({ where: { id } })).state).toBe('LAPSED');
  // Told once that it is off, though two changes ended it.
  expect((await told('seun')).filter((x) => x.includes('swap'))).toEqual(['A swap of shifts is off, because the plan changed']);
});

it('puts own published shifts into the calendar, here and in other apps', async () => {
  const night = await shift('seun', 0, { startMinute: 1320, endMinute: 1800, name: 'Night guard' });
  await shift('seun', 2, { name: 'Secret draft' }, false);
  await shift('grace', 1);
  const range = `from=${day(-3)}&to=${day(10)}`;
  expect((await seun.get(`/shifts/calendar?${range}`).expect(200)).body.items.map((s: any) => s.id)).toEqual([night]);
  expect((await seun.get(`/shifts/calendar?from=${day(0)}&to=${day(70)}`).expect(400)).body.code).toBe('INVALID_RANGE');
  const { address } = (await seun.post('/integrations/calendar').expect(201)).body;
  const { text } = await t.http().get(address).buffer(true).expect(200);
  // 22:00 in Lagos is 21:00 in UTC, and it ends the next morning.
  const plain = (n: number) => day(n).replaceAll('-', '');
  expect(text).toContain(`UID:shift-${night}@spotwork`);
  expect(text).toContain(`DTSTART:${plain(0)}T210000Z`);
  expect(text).toContain(`DTEND:${plain(1)}T050000Z`);
  expect(text).toContain('SUMMARY:Shift: Night guard');
  expect(text).not.toContain('Secret draft');
  expect(text).not.toContain('Only for whoever has it');
});

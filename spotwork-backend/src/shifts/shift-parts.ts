import type { Principal } from '../access/decorators.js';
import { addDays, startOf } from '../common/company-day.js';
import { badRequest } from '../common/errors.js';
import { personRefSelect, toPersonRef } from '../common/person.dto.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { Tx } from '../prisma/prisma.service.js';
import { agreedLeave, holidaysIn } from '../workforce/work-days.js';
import { lookedAfter } from '../workforce/workforce-access.js';
import { overlaps, type ShiftTimes, tooClose } from './shift-rules.js';
import type { ShiftDto, ShiftWarning } from './shifts.dto.js';

const place = { organisation: { select: { name: true, path: true } }, department: { select: { name: true } } } as const;
export const shiftInclude = { user: personRefSelect, ...place } satisfies Prisma.ShiftInclude;
export type ShiftRow = Prisma.ShiftGetPayload<{ include: typeof shiftInclude }>;
export const inOrder = [{ day: 'asc' }, { startMinute: 'asc' }, { id: 'asc' }] satisfies Prisma.ShiftOrderByWithRelationInput[];

export const LINK = '/shifts';
/** Days ahead that people see of their own shifts, and of open ones. */
export const AHEAD = 60;
export const planLink = (s: { day: Date }) => `${LINK}?view=plan&day=${s.day.toISOString().slice(0, 10)}`;

const instant = (day: Date, minute: number) => new Date(startOf(day).getTime() + minute * 60_000);
export const beginsAt = (s: ShiftTimes) => instant(s.day, s.startMinute);
export const endsAt = (s: ShiftTimes) => instant(s.day, s.endMinute);

/**
 * In one order, so that two changes about the same people wait for each other instead of blocking each other.
 * NO KEY: with FOR UPDATE nobody else could tell these people anything meanwhile, and two changes that tell each other's people would block each other.
 */
export async function holdPeople(tx: Tx, ids: (string | null)[]) {
  await tx.$queryRaw`SELECT 1 FROM "User" WHERE "id" = ANY(${ids.filter((id) => id !== null)}::uuid[]) ORDER BY "id" FOR NO KEY UPDATE`;
}
export async function holdShifts(tx: Tx, ids: (string | null)[]) {
  await tx.$queryRaw`SELECT 1 FROM "Shift" WHERE "id" = ANY(${ids.filter((id) => id !== null)}::uuid[]) ORDER BY "id" FOR NO KEY UPDATE`;
}

/** Where someone mainly works, once it is clear that the caller plans for them. Holds them, so that two plans take turns. */
export async function placeOf(tx: Tx, me: Principal, userId: string) {
  await holdPeople(tx, [userId]);
  const user = await tx.user.findFirst({ where: { AND: [{ id: userId, status: 'ACTIVE' }, lookedAfter(me)] }, select: { memberships: { where: { isPrimary: true } } } });
  const at = user?.memberships[0];
  if (!at) throw badRequest('INVALID_PERSON', 'You plan for people who report to you, or whom you look after.');
  return { organisationId: at.organisationId, departmentId: at.departmentId };
}

const near = (tx: Tx, userId: string, { day }: ShiftTimes, except: (string | null)[], by: number) =>
  tx.shift.findMany({ where: { userId, id: { notIn: except.filter((id) => id !== null) }, day: { gte: addDays(day, -by), lte: addDays(day, by) } } });

/** A shift of theirs at the same time. With `known`, drafts do not count: they are for planners only. */
export async function clashOf(tx: Tx, userId: string, times: ShiftTimes, { except = [], known = false }: { except?: (string | null)[]; known?: boolean } = {}) {
  return (await near(tx, userId, times, except, 1)).find((s) => (!known || s.publishedAt) && overlaps(s, times));
}

/** What a planner should know before giving someone this shift. */
export async function warningsOf(tx: Tx, userId: string, times: ShiftTimes, except: (string | null)[]): Promise<ShiftWarning[]> {
  const [leave, holidays, others] = await Promise.all([
    tx.leave.count({ where: { userId, ...agreedLeave(times.day) } }),
    holidaysIn(tx, times.day, times.day),
    near(tx, userId, times, except, 2),
  ]);
  return [...(leave ? ['LEAVE' as const] : []), ...(holidays.size ? ['HOLIDAY' as const] : []), ...(others.some((o) => tooClose(times, o)) ? ['REST' as const] : [])];
}

const clock = (minute: number) => `${String(Math.floor(minute / 60) % 24).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
const longDay = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
export const shiftWords = (s: ShiftTimes) => `${longDay.format(s.day)}, ${clock(s.startMinute)} to ${clock(s.endMinute)}`;

export const toShift = (s: ShiftRow): ShiftDto => ({
  id: s.id,
  person: toPersonRef(s.user),
  organisationId: s.organisationId,
  organisation: s.organisation.name,
  departmentId: s.departmentId,
  department: s.department?.name ?? null,
  day: s.day,
  startMinute: s.startMinute,
  endMinute: s.endMinute,
  breakMinutes: s.breakMinutes,
  name: s.name,
  note: s.note,
  published: s.publishedAt !== null,
});
/** For a colleague: the note was written for whoever has the shift. */
export const toColleague = (s: ShiftRow): ShiftDto => ({ ...toShift(s), note: '' });

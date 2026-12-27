import { Injectable } from '@nestjs/common';
import type { Principal } from '../access/decorators.js';
import { AuditService } from '../audit/audit.service.js';
import { acquainted, type Places, placesOf } from '../chat/channel-access.js';
import { addDays, DAY, dayOf, endOf, isWorkingDay, startOf } from '../common/company-day.js';
import { badRequest, conflict, forbidden, notFound } from '../common/errors.js';
import { personRefSelect, toPersonRef } from '../common/person.dto.js';
import type { CalendarEvent, Prisma } from '../generated/prisma/client.js';
import { type Notice, NotifierService } from '../notifications/notifier.service.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';
import type { AvailabilityDto, AvailabilityQueryDto, CreateEventDto, EventDetailDto, EventDto, EventListDto, EventQuery, UpdateEventDto } from './events.dto.js';
import { type Occurrence, occurrences, type Timing } from './occurrences.js';

const LONGEST = 14 * DAY;

const include = {
  organiser: personRefSelect,
  organisation: { select: { id: true, name: true, path: true } },
  department: { select: { name: true } },
  invited: { include: { user: personRefSelect }, orderBy: { createdAt: 'asc' } },
  skipped: { select: { day: true } },
} satisfies Prisma.CalendarEventInclude;
type Row = Prisma.CalendarEventGetPayload<{ include: typeof include }>;

/** On the calendar of everyone who works there. Contractors and guests see only what they are invited to. */
const onCalendarOf = (p: Places): Prisma.CalendarEventWhereInput =>
  p.isStaff ? { OR: [{ departmentId: { in: p.departments } }, { departmentId: null, organisationId: { in: p.above } }] } : { id: { in: [] } };

/** Events are private to those in them. No role opens them, as with direct messages. */
const visible = (me: Principal, p: Places): Prisma.CalendarEventWhereInput => ({
  OR: [{ organiserId: me.userId }, { invited: { some: { userId: me.userId } } }, onCalendarOf(p)],
});

@Injectable()
export class EventsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifier: NotifierService,
    private readonly audit: AuditService,
  ) {}

  async list(me: Principal, q: EventQuery): Promise<EventListDto> {
    const [first, last] = [new Date(q.from), new Date(q.to)];
    if (last < first || last > addDays(first, 62)) throw badRequest('INVALID_RANGE', 'Ask for 62 days or fewer at a time.');
    const [from, to] = [startOf(first), endOf(last)];
    const rows = await this.prisma.calendarEvent.findMany({
      where: { AND: [visible(me, await placesOf(this.prisma, me.userId)), between(from, to), { NOT: { invited: { some: { userId: me.userId, reply: 'NO' } } } }] },
      include,
    });
    const items = rows.flatMap((e) => days(e, from, to).map((o) => toEvent(me, e, o))).sort((a, b) => a.start.getTime() - b.start.getTime() || a.title.localeCompare(b.title));
    return { items, total: items.length };
  }

  async get(me: Principal, id: string): Promise<EventDetailDto> {
    const e = await this.prisma.calendarEvent.findFirst({ where: { AND: [{ id }, visible(me, await placesOf(this.prisma, me.userId))] }, include });
    if (!e) throw notFound('That event');
    const canEdit = !e.cancelledAt && rights(me, e);
    const part = canEdit || e.organiserId === me.userId || e.invited.some((i) => i.userId === me.userId);
    const now = new Date();
    // Three years reach the fifth of anything but a rare monthly event.
    const next = e.cancelledAt ? [] : days(e, now, addDays(now, 1100)).slice(0, 5);
    const first = dayOf(e.startsAt);
    return {
      ...toEvent(me, e, next[0] ?? { day: first, start: e.startsAt, end: e.endsAt }),
      description: e.description,
      frequency: e.frequency,
      every: e.every,
      until: e.until,
      remindMinutes: e.remindMinutes,
      organisationId: e.organisationId,
      departmentId: e.departmentId,
      invited: part ? e.invited.flatMap((i) => ({ person: toPersonRef(i.user), reply: i.reply })).filter((i): i is typeof i & { person: NonNullable<typeof i.person> } => i.person !== null) : [],
      cancelled: e.cancelledAt !== null,
      next,
      canEdit,
    };
  }

  async create(me: Principal, { start, end, inviteIds = [], until, ...dto }: CreateEventDto): Promise<EventDetailDto> {
    const timing = { startsAt: start, endsAt: end, frequency: dto.frequency ?? null, every: dto.every ?? 1, until: until ? new Date(until) : null };
    assertTiming(timing, dto.allDay ?? false);
    const id = await this.prisma.$transaction(async (tx) => {
      const others = inviteIds.filter((u) => u !== me.userId);
      await this.assertKnown(tx, me, others);
      const place = await this.calendar(tx, me, dto);
      const event = await tx.calendarEvent.create({
        data: {
          title: dto.title,
          description: dto.description,
          place: dto.place,
          allDay: dto.allDay,
          remindMinutes: dto.remindMinutes,
          ...timing,
          ...place,
          organiserId: me.userId,
          invited: { create: others.map((userId) => ({ userId })) },
        },
      });
      await this.notifier.tell(tx, others, about(me, event, (who) => `${who} invited you to ${event.title}`));
      await this.record(tx, event, 'event.created');
      return event.id;
    });
    return this.get(me, id);
  }

  async update(me: Principal, id: string, { start, end, inviteIds, until, ...dto }: UpdateEventDto): Promise<EventDetailDto> {
    await this.prisma.$transaction(async (tx) => {
      const old = await this.open(tx, me, id);
      const timing: Timing = {
        startsAt: start ?? old.startsAt,
        endsAt: end ?? old.endsAt,
        frequency: dto.frequency === undefined ? old.frequency : dto.frequency,
        every: dto.every ?? old.every,
        until: until === undefined ? old.until : until ? new Date(until) : null,
      };
      const allDay = dto.allDay ?? old.allDay;
      const moved = allDay !== old.allDay || (Object.keys(timing) as (keyof Timing)[]).some((k) => Number(timing[k] ?? 0) !== Number(old[k] ?? 0) || (k === 'frequency' && timing[k] !== old[k]));
      if (moved) assertTiming(timing, allDay);
      const event = await tx.calendarEvent.update({ where: { id }, data: { ...dto, ...timing } });
      const before = old.invited.map((i) => i.userId);
      const after = inviteIds ? inviteIds.filter((u) => u !== old.organiserId) : before;
      const added = after.filter((u) => !before.includes(u));
      const removed = before.filter((u) => !after.includes(u));
      await this.assertKnown(tx, me, added);
      await tx.eventInvitation.deleteMany({ where: { eventId: id, userId: { in: removed } } });
      if (moved) {
        // Days that were cancelled belong to the old times, and so do the answers.
        await tx.eventSkip.deleteMany({ where: { eventId: id } });
        await tx.eventInvitation.updateMany({ where: { eventId: id }, data: { reply: 'WAITING' } });
      }
      await tx.eventInvitation.createMany({ data: added.map((userId) => ({ eventId: id, userId })) });
      await this.notifier.tell(tx, added, about(me, event, (who) => `${who} invited you to ${event.title}`));
      await this.notifier.tell(tx, removed, { ...about(me, event, (who) => `${who} took you off the invitation to ${event.title}`), link: '/calendar' });
      const stay = [old.organiserId, ...before.filter((u) => after.includes(u))];
      if (moved || event.place !== old.place) {
        await this.notifier.tell(tx, stay, about(me, event, (who) => (moved ? `${who} moved ${event.title}` : `${who} changed where ${event.title} is`)));
      }
      await this.record(tx, event, 'event.updated');
    });
    return this.get(me, id);
  }

  /** All of it, or one day. It stays readable, so that whoever was invited can see what became of it. */
  async cancel(me: Principal, id: string, on?: string | null): Promise<EventDetailDto> {
    await this.prisma.$transaction(async (tx) => {
      const event = await this.open(tx, me, id);
      const day = on ? new Date(on) : null;
      if (day) {
        if (!event.frequency) throw badRequest('NOT_REPEATING', 'This event happens once. Cancel all of it.');
        const there = occurrences(event, startOf(day), endOf(day)).find((o) => o.day.getTime() === day.getTime());
        if (!there) throw badRequest('INVALID_DAY', 'The event does not take place on that day.');
        await tx.eventSkip.createMany({ data: [{ eventId: id, day }], skipDuplicates: true });
      } else {
        await tx.calendarEvent.update({ where: { id }, data: { cancelledAt: new Date() } });
      }
      const people = [event.organiserId, ...event.invited.filter((i) => i.reply !== 'NO').map((i) => i.userId)];
      await this.notifier.tell(tx, people, {
        ...about(me, event, (who) => `${who} cancelled ${event.title}`),
        ...(day ? { detail: `Only on ${dayName.format(day)}` } : {}),
      });
      await this.record(tx, event, 'event.cancelled', day);
    });
    return this.get(me, id);
  }

  async reply(me: Principal, id: string, reply: 'YES' | 'NO' | 'MAYBE'): Promise<EventDetailDto> {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "CalendarEvent" WHERE "id" = ${id}::uuid FOR UPDATE`;
      const key = { eventId_userId: { eventId: id, userId: me.userId } };
      const mine = await tx.eventInvitation.findUnique({ where: key, include: { event: true } });
      if (!mine) throw notFound('That invitation');
      if (mine.event.cancelledAt) throw conflict('EVENT_CANCELLED', 'This event was cancelled.');
      if (mine.reply === reply) return;
      await tx.eventInvitation.update({ where: key, data: { reply } });
      const said = { YES: 'is coming to', NO: 'cannot come to', MAYBE: 'may come to' }[reply];
      await this.notifier.tell(tx, [mine.event.organiserId], about(me, mine.event, (who) => `${who} ${said} ${mine.event.title}`));
      await this.notifier.seen(tx, me.userId, eventLink(id));
    });
    return this.get(me, id);
  }

  async availability(me: Principal, { userIds, start, end }: AvailabilityQueryDto): Promise<AvailabilityDto> {
    if (end <= start || end.getTime() - start.getTime() > LONGEST) throw badRequest('INVALID_RANGE', 'Ask for 14 days or fewer.');
    await this.assertKnown(this.prisma, me, userIds.filter((u) => u !== me.userId));
    const mine = { in: userIds };
    const rows = await this.prisma.calendarEvent.findMany({
      where: { AND: [between(start, end), { OR: [{ organiserId: mine }, { invited: { some: { userId: mine, reply: { not: 'NO' } } } }] }] },
      include,
    });
    const taken = rows.flatMap((e) =>
      days(e, start, end).map((o) => ({ start: o.start, end: o.end, who: [e.organiserId, ...e.invited.filter((i) => i.reply !== 'NO').map((i) => i.userId)] })),
    );
    return {
      items: userIds.map((userId) => ({
        userId,
        busy: taken
          .filter((x) => x.who.includes(userId))
          .map((x) => ({ start: x.start, end: x.end }))
          .sort((a, b) => a.start.getTime() - b.start.getTime()),
      })),
    };
  }

  /** Finds an event the caller may change, holding its lock. */
  private async open(tx: Tx, me: Principal, id: string): Promise<Row> {
    await tx.$queryRaw`SELECT 1 FROM "CalendarEvent" WHERE "id" = ${id}::uuid FOR UPDATE`;
    const event = await tx.calendarEvent.findFirst({ where: { AND: [{ id }, visible(me, await placesOf(tx, me.userId))] }, include });
    if (!event) throw notFound('That event');
    if (!rights(me, event)) throw forbidden();
    if (event.cancelledAt) throw conflict('EVENT_CANCELLED', 'This event was cancelled.');
    return event;
  }

  private async assertKnown(tx: Tx, me: Principal, userIds: string[]) {
    if ((await tx.user.count({ where: { AND: [{ id: { in: userIds } }, acquainted(me)] } })) !== userIds.length) {
      throw badRequest('PERSON_UNAVAILABLE', 'One of them was not found among the people you work with.');
    }
  }

  private async calendar(tx: Tx, me: Principal, { organisationId, departmentId }: Pick<CreateEventDto, 'organisationId' | 'departmentId'>) {
    if (!organisationId) {
      if (departmentId) throw badRequest('INVALID_CALENDAR', 'Say which organisation the department belongs to.');
      return {};
    }
    const organisation = await tx.organisation.findFirst({ where: { id: organisationId, archivedAt: null } });
    const allowed = organisation && me.access.can('channel.manage', { organisationId, organisationPath: organisation.path, departmentId });
    if (!allowed) throw forbidden('You cannot put events on that calendar.');
    if (departmentId && !(await tx.department.count({ where: { id: departmentId, organisationId, archivedAt: null } }))) {
      throw badRequest('INVALID_CALENDAR', 'Choose a department of that organisation.');
    }
    return { organisationId, departmentId };
  }

  /** Company calendars are used with authority, so that is on record. What people do in their own calendar is not. */
  private async record(tx: Tx, e: CalendarEvent, action: 'event.created' | 'event.updated' | 'event.cancelled', day: Date | null = null) {
    if (!e.organisationId) return;
    await this.audit.record(tx, { action, resourceType: 'event', resourceId: e.id, organisationId: e.organisationId, metadata: { title: e.title, start: e.startsAt.toISOString(), ...(day ? { day: day.toISOString().slice(0, 10) } : {}) } });
  }
}

const rights = (me: Principal, e: Row) =>
  e.organiserId === me.userId ||
  (e.organisation !== null && me.access.can('channel.manage', { organisationId: e.organisation.id, organisationPath: e.organisation.path, departmentId: e.departmentId }));

/** Those that could take place then. `days` decides. */
const between = (from: Date, to: Date): Prisma.CalendarEventWhereInput => ({
  cancelledAt: null,
  startsAt: { lt: to },
  OR: [{ frequency: null, endsAt: { gt: from } }, { frequency: { not: null }, OR: [{ until: null }, { until: { gte: addDays(dayOf(from), -1) } }] }],
});

function days(e: Row, from: Date, to: Date): Occurrence[] {
  const skipped = new Set(e.skipped.map((s) => s.day.getTime()));
  return occurrences(e, from, to).filter((o) => !skipped.has(o.day.getTime()));
}

function assertTiming({ startsAt, endsAt, frequency, until }: Timing, allDay: boolean) {
  const length = endsAt.getTime() - startsAt.getTime();
  if (length <= 0) throw badRequest('INVALID_TIME', 'It must end after it starts.');
  if (length > LONGEST) throw badRequest('INVALID_TIME', 'An event can last 14 days at most.');
  if (frequency && length > DAY) throw badRequest('INVALID_TIME', 'An event that repeats can last one day at most.');
  const day = dayOf(startsAt);
  const midnight = (at: Date) => startOf(dayOf(at)).getTime() === at.getTime();
  if (allDay && !(midnight(startsAt) && midnight(endsAt))) throw badRequest('INVALID_TIME', 'An event for the whole day starts and ends at midnight in Lagos.');
  if (frequency === 'WEEKDAYS' && !isWorkingDay(day)) throw badRequest('INVALID_TIME', 'Start on a weekday, or choose another way to repeat.');
  if (until && until < day) throw badRequest('INVALID_TIME', 'It would end before the first time.');
}

const toEvent = (me: Principal, e: Row, { day, start, end }: Occurrence): EventDto => ({
  id: e.id,
  day,
  start,
  end,
  allDay: e.allDay,
  title: e.title,
  place: e.place,
  repeats: e.frequency !== null,
  calendarName: e.organisation ? (e.department ? `${e.organisation.name}, ${e.department.name}` : e.organisation.name) : null,
  organiser: toPersonRef(e.organiser),
  mine: e.organiserId === me.userId,
  reply: e.invited.find((i) => i.userId === me.userId)?.reply ?? null,
});

export const eventLink = (id: string) => `/calendar/${id}`;
const lagos = { timeZone: 'Africa/Lagos' };
const dayName = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const dayThere = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', ...lagos });
const clock = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', ...lagos });
/** "at 14:00", "tomorrow at 14:00", "tomorrow". */
export const inWords = (at: Date, allDay: boolean, now: Date) =>
  [dayOf(at).getTime() === dayOf(now).getTime() ? '' : 'tomorrow', allDay ? '' : `at ${clock.format(at)}`].filter(Boolean).join(' ') || 'today';
const about = (me: Principal, e: Pick<CalendarEvent, 'id' | 'startsAt' | 'allDay'>, title: (who: string) => string): Notice => ({
  topic: 'EVENTS',
  by: me.userId,
  title,
  detail: `${dayThere.format(e.startsAt)}${e.allDay ? '' : `, ${clock.format(e.startsAt)} Lagos time`}`,
  link: eventLink(e.id),
});

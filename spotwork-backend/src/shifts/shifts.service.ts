import { Injectable } from '@nestjs/common';
import type { Principal } from '../access/decorators.js';
import { AuditService } from '../audit/audit.service.js';
import { addDays, today } from '../common/company-day.js';
import { badRequest, conflict, forbidden, notFound } from '../common/errors.js';
import { personRefSelect, toPersonRef } from '../common/person.dto.js';
import type { Prisma } from '../generated/prisma/client.js';
import { NotifierService } from '../notifications/notifier.service.js';
import { ScopeService } from '../organisation/scope.service.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';
import { agreedLeave, eachDay, holidaysIn } from '../workforce/work-days.js';
import { lookedAfter } from '../workforce/workforce-access.js';
import { LONGEST_SHIFT, mondayOf, overlaps, type ShiftTimes, tooClose } from './shift-rules.js';
import type {
  CopiedShiftsDto,
  CopyShiftsDto,
  CreateShiftsDto,
  MyShiftsDto,
  PlannedShiftDto,
  PublishedShiftsDto,
  PublishShiftsDto,
  ShiftDto,
  ShiftWarning,
  ShiftWeekDto,
  ShiftWeekQuery,
  UpdateShiftDto,
} from './shifts.dto.js';

const place = { organisation: { select: { name: true, path: true } }, department: { select: { name: true } } } as const;
const include = { user: personRefSelect, ...place } satisfies Prisma.ShiftInclude;
type Row = Prisma.ShiftGetPayload<{ include: typeof include }>;
const order = [{ day: 'asc' }, { startMinute: 'asc' }, { id: 'asc' }] satisfies Prisma.ShiftOrderByWithRelationInput[];

const LINK = '/shifts';
const AHEAD = 60;

/** Who works when. Drafts are seen by those who plan; publishing tells the people concerned. */
@Injectable()
export class ShiftsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifier: NotifierService,
    private readonly scopes: ScopeService,
  ) {}

  async week(me: Principal, { day, organisationId, page, pageSize }: ShiftWeekQuery): Promise<ShiftWeekDto> {
    const monday = mondayOf(new Date(day));
    const sunday = addDays(monday, 6);
    const people: Prisma.UserWhereInput = {
      AND: [
        lookedAfter(me),
        // Someone who left stays in sight while shifts of theirs need another person.
        { OR: [{ status: 'ACTIVE', profile: { employmentType: { not: 'GUEST' } } }, { shifts: { some: { day: { gte: monday, lte: sunday } } } }] },
        organisationId ? { memberships: { some: { organisationId, isPrimary: true } } } : {},
      ],
    };
    const [rows, total, holidays, open, drafts] = await Promise.all([
      this.prisma.user.findMany({
        where: people,
        select: {
          ...personRefSelect.select,
          // The days beside it say whether there is enough rest.
          shifts: { where: { day: { gte: addDays(monday, -2), lte: addDays(sunday, 2) } }, include, orderBy: order },
          leave: { where: agreedLeave(monday, sunday), select: { startDate: true, endDate: true } },
        },
        orderBy: [{ profile: { lastName: 'asc' } }, { id: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.user.count({ where: people }),
      holidaysIn(this.prisma, monday, sunday),
      this.prisma.shift.findMany({
        where: { AND: [openPlannedBy(me), { organisationId, day: { gte: monday, lte: sunday } }] },
        include: { ...include, offers: { include: { user: personRefSelect }, orderBy: { createdAt: 'asc' } } },
        orderBy: order,
      }),
      this.prisma.shift.count({ where: { AND: [plannedBy(me), { organisationId, publishedAt: null, day: { gte: monday, lte: sunday } }] } }),
    ]);
    return {
      days: [...eachDay(monday, sunday)].map((d) => ({ day: d, holiday: holidays.get(d.getTime()) ?? null })),
      items: rows.map((u) => {
        const leave = [...eachDay(monday, sunday)].filter((d) => u.leave.some((l) => l.startDate <= d && l.endDate >= d));
        const away = new Set(leave.map((d) => d.getTime()));
        const shifts = u.shifts
          .filter((s) => s.day >= monday && s.day <= sunday)
          .map((s): PlannedShiftDto => {
            const warnings: ShiftWarning[] = [];
            if (away.has(s.day.getTime())) warnings.push('LEAVE');
            if (holidays.has(s.day.getTime())) warnings.push('HOLIDAY');
            if (u.shifts.some((o) => o.id !== s.id && tooClose(s, o))) warnings.push('REST');
            return { ...toShift(s), warnings, offers: [] };
          });
        return { person: toPersonRef(u)!, shifts, leave, minutes: shifts.reduce((n, s) => n + s.endMinute - s.startMinute - s.breakMinutes, 0) };
      }),
      total,
      page,
      pageSize,
      open: open.map((s) => ({ ...toShift(s), warnings: holidays.has(s.day.getTime()) ? ['HOLIDAY'] : [], offers: s.offers.flatMap((o) => toPersonRef(o.user) ?? []) })),
      drafts,
      canPlanOpen: me.access.hasAnywhere('workforce.manage'),
    };
  }

  /** The caller's own from last week on, and open ones where they work. */
  async mine(me: Principal): Promise<MyShiftsDto> {
    const [items, open] = await Promise.all([
      this.prisma.shift.findMany({ where: { userId: me.userId, publishedAt: { not: null }, day: { gte: addDays(today(), -7), lte: addDays(today(), AHEAD) } }, include, orderBy: order }),
      this.openFor(this.prisma, me),
    ]);
    return { items: items.map(toShift), total: items.length, open: open.map(({ offers, ...s }) => ({ ...toShift(s), offered: offers.length > 0 })) };
  }

  async create(me: Principal, { userId, organisationId, departmentId, days, ...times }: CreateShiftsDto): Promise<void> {
    assertTimes(times);
    await this.prisma.$transaction(async (tx) => {
      const at = userId ? await this.placeOf(tx, me, userId) : await this.openPlace(tx, me, organisationId, departmentId);
      for (const day of days.map((d) => new Date(d)).sort((a, b) => a.getTime() - b.getTime())) {
        assertDay(day);
        if (userId) await this.assertFree(tx, userId, { day, ...times });
        await tx.shift.create({ data: { ...times, ...at, day, userId: userId ?? null, createdById: me.userId } });
      }
      await this.audit.record(tx, { action: 'shift.created', resourceType: 'shift', resourceId: userId ?? at.organisationId, organisationId: at.organisationId, metadata: { userId: userId ?? null, days } });
    });
  }

  /** The person concerned is told at once when it was published. */
  async update(me: Principal, id: string, { userId, day, ...sent }: UpdateShiftDto): Promise<void> {
    // Fields that were not sent are there as undefined, and would wipe out what the row says.
    const data = Object.fromEntries(Object.entries(sent).filter(([, v]) => v !== undefined)) as typeof sent;
    await this.prisma.$transaction(async (tx) => {
      const row = await this.lock(tx, me, id);
      const next: Row = { ...row, ...(data as Partial<Row>), day: day ? new Date(day) : row.day };
      assertTimes(next);
      if (day) assertDay(next.day);
      const to = userId === undefined ? row.userId : userId;
      let at = {};
      if (to !== row.userId) {
        if (to) at = await this.placeOf(tx, me, to);
        else await this.openPlace(tx, me, row.organisationId, row.departmentId ?? undefined);
      }
      if (to) await this.assertFree(tx, to, next, id);
      await tx.shift.update({ where: { id }, data: { ...data, ...at, day: next.day, userId: to } });
      if (to !== row.userId) await tx.shiftOffer.deleteMany({ where: { shiftId: id } });
      if (row.publishedAt) {
        if (to !== row.userId) {
          await this.tell(tx, me, row.userId, 'A shift of yours was given to someone else', row);
          await this.tell(tx, me, to, 'You have a new shift', next);
        } else if (!sameTimes(row, next)) {
          await this.tell(tx, me, to, 'A shift of yours was changed', next);
        }
      }
      await this.record(tx, row, 'shift.updated', { fields: Object.keys({ ...data, ...(day ? { day } : {}), ...(userId === undefined ? {} : { userId }) }) });
    });
  }

  async remove(me: Principal, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const row = await this.lock(tx, me, id);
      await tx.shift.delete({ where: { id } });
      if (row.publishedAt && row.day >= today()) await this.tell(tx, me, row.userId, 'A shift of yours was cancelled', row);
      await this.record(tx, row, 'shift.deleted', { userId: row.userId });
    });
  }

  /** Everything the caller planned for that week and nobody was told of. */
  async publish(me: Principal, { day, organisationId }: PublishShiftsDto): Promise<PublishedShiftsDto> {
    const monday = mondayOf(new Date(day));
    return this.prisma.$transaction(async (tx) => {
      const where: Prisma.ShiftWhereInput = { AND: [plannedBy(me), { organisationId, publishedAt: null, day: { gte: monday, lte: addDays(monday, 6) } }] };
      const drafts = await tx.shift.findMany({ where, orderBy: order });
      const rows = drafts.length ? await tx.shift.updateManyAndReturn({ where: { id: { in: drafts.map((d) => d.id) }, publishedAt: null }, data: { publishedAt: new Date() } }) : [];
      const people = new Set(rows.flatMap((r) => r.userId ?? []));
      for (const userId of people) {
        const own = rows.filter((r) => r.userId === userId).sort((a, b) => a.day.getTime() - b.day.getTime());
        await this.notifier.tell(tx, [userId], { topic: 'EVENTS', by: me.userId, title: own.length === 1 ? 'You have a new shift' : `You have ${own.length} new shifts`, detail: `${own.length === 1 ? '' : 'The first is '}${words(own[0]!)}`, link: LINK });
      }
      if (rows.length) await this.audit.record(tx, { action: 'shift.published', resourceType: 'shift', resourceId: rows[0]!.organisationId, organisationId: rows[0]!.organisationId, metadata: { week: monday.toISOString().slice(0, 10), shifts: rows.length } });
      return { shifts: rows.length, people: people.size };
    });
  }

  /** As drafts. Those of someone who is away or works then already are left out. */
  async copy(me: Principal, { from, to, organisationId }: CopyShiftsDto): Promise<CopiedShiftsDto> {
    const [start, target] = [mondayOf(new Date(from)), mondayOf(new Date(to))];
    if (start.getTime() === target.getTime()) throw badRequest('SAME_WEEK', 'Choose another week.');
    assertDay(target);
    const by = target.getTime() - start.getTime();
    return this.prisma.$transaction(
      async (tx) => {
        const rows = await tx.shift.findMany({ where: { AND: [plannedBy(me), { organisationId, day: { gte: start, lte: addDays(start, 6) } }] }, include: { user: { select: { status: true } } }, orderBy: order });
        let made = 0;
        for (const { userId, user, organisationId: org, departmentId, startMinute, endMinute, breakMinutes, name, note, day } of rows) {
          const next = { day: new Date(day.getTime() + by), startMinute, endMinute };
          if (userId && (user?.status !== 'ACTIVE' || (await this.clash(tx, userId, next)) || (await tx.leave.count({ where: { userId, ...agreedLeave(next.day) } })))) continue;
          await tx.shift.create({ data: { ...next, userId, organisationId: org, departmentId, breakMinutes, name, note, createdById: me.userId } });
          made++;
        }
        if (made) await this.audit.record(tx, { action: 'shift.copied', resourceType: 'shift', resourceId: rows[0]!.organisationId, organisationId: rows[0]!.organisationId, metadata: { from, to, made } });
        return { made, skipped: rows.length - made };
      },
      { timeout: 30_000 },
    );
  }

  /** Someone says that they would take an open shift. Whoever plans decides. */
  async offer(me: Principal, id: string, offer: boolean): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const [shift] = await this.openFor(tx, me, id);
      if (!shift) throw notFound('That open shift');
      if (!offer) {
        await tx.shiftOffer.deleteMany({ where: { shiftId: id, userId: me.userId } });
        return;
      }
      // Drafts are not for them to know of.
      if ((await this.near(tx, me.userId, shift)).some((s) => s.publishedAt && overlaps(s, shift))) throw conflict('SHIFT_OVERLAP', 'You already work at that time.');
      const { count } = await tx.shiftOffer.createMany({ data: [{ shiftId: id, userId: me.userId }], skipDuplicates: true });
      if (count) await this.notifier.tell(tx, [shift.createdById], { topic: 'EVENTS', by: me.userId, title: (who) => `${who} would take an open shift`, detail: words(shift), link: `${LINK}?view=plan&day=${shift.day.toISOString().slice(0, 10)}` });
    });
  }

  private openFor(tx: Tx, me: Principal, id?: string) {
    return tx.shift.findMany({
      where: {
        id,
        userId: null,
        publishedAt: { not: null },
        day: { gte: today(), lte: addDays(today(), AHEAD) },
        organisation: { memberships: { some: { userId: me.userId } } },
        OR: [{ departmentId: null }, { department: { memberships: { some: { userId: me.userId } } } }],
      },
      include: { ...include, offers: { where: { userId: me.userId } } },
      orderBy: order,
    });
  }

  /** Where someone mainly works, once it is clear that the caller plans for them. Holds them, so that two plans take turns. */
  private async placeOf(tx: Tx, me: Principal, userId: string) {
    await tx.$queryRaw`SELECT 1 FROM "User" WHERE "id" = ${userId}::uuid FOR UPDATE`;
    const user = await tx.user.findFirst({ where: { AND: [{ id: userId, status: 'ACTIVE' }, lookedAfter(me)] }, select: { memberships: { where: { isPrimary: true } } } });
    const at = user?.memberships[0];
    if (!at) throw badRequest('INVALID_PERSON', 'You plan for people who report to you, or whom you look after.');
    return { organisationId: at.organisationId, departmentId: at.departmentId };
  }

  private async openPlace(tx: Tx, me: Principal, organisationId?: string, departmentId?: string) {
    if (!organisationId) throw badRequest('INVALID_PLACE', 'Choose where the open shift is.');
    const scope = await this.scopes.resolve(tx, { organisationId, departmentId });
    if (!me.access.can('workforce.manage', scope)) throw forbidden();
    return { organisationId, departmentId: departmentId ?? null };
  }

  private near(tx: Tx, userId: string, { day }: ShiftTimes, exceptId?: string) {
    return tx.shift.findMany({ where: { userId, id: { not: exceptId }, day: { gte: addDays(day, -1), lte: addDays(day, 1) } } });
  }
  private async clash(tx: Tx, userId: string, times: ShiftTimes, exceptId?: string) {
    return (await this.near(tx, userId, times, exceptId)).find((s) => overlaps(s, times));
  }
  private async assertFree(tx: Tx, userId: string, times: ShiftTimes, exceptId?: string) {
    const clash = await this.clash(tx, userId, times, exceptId);
    if (clash) throw conflict('SHIFT_OVERLAP', `They already work then: ${words(clash)}.`);
  }

  private async lock(tx: Tx, me: Principal, id: string): Promise<Row> {
    await tx.$queryRaw`SELECT 1 FROM "Shift" WHERE "id" = ${id}::uuid FOR UPDATE`;
    const row = await tx.shift.findFirst({ where: { AND: [{ id }, plannedBy(me)] }, include });
    if (!row) throw notFound('That shift');
    if (row.userId) await tx.$queryRaw`SELECT 1 FROM "User" WHERE "id" = ${row.userId}::uuid FOR UPDATE`;
    return row;
  }

  private async tell(tx: Tx, me: Principal, userId: string | null, title: string, shift: ShiftTimes) {
    await this.notifier.tell(tx, [userId], { topic: 'EVENTS', by: me.userId, title, detail: words(shift), link: LINK });
  }
  private record(tx: Tx, s: { id: string; organisationId: string }, action: string, metadata: Prisma.InputJsonObject) {
    return this.audit.record(tx, { action, resourceType: 'shift', resourceId: s.id, organisationId: s.organisationId, metadata });
  }
}

const openPlannedBy = (me: Principal): Prisma.ShiftWhereInput => ({
  userId: null,
  OR: [{ organisation: me.access.organisationWhere('workforce.manage') }, { department: me.access.departmentWhere('workforce.manage') }],
});
/** Shifts of the people one looks after, and open ones where a role covers the place. */
const plannedBy = (me: Principal): Prisma.ShiftWhereInput => ({ OR: [{ user: lookedAfter(me) }, openPlannedBy(me)] });

function assertTimes({ startMinute, endMinute, breakMinutes }: { startMinute: number; endMinute: number; breakMinutes: number }) {
  const length = endMinute - startMinute;
  if (length <= breakMinutes || length > LONGEST_SHIFT) throw badRequest('INVALID_TIMES', 'A shift ends after it starts, lasts 16 hours at most, and is longer than its break.');
}
function assertDay(day: Date) {
  if (day < addDays(today(), -31) || day > addDays(today(), 366)) throw badRequest('INVALID_DAY', 'Plan from a month ago to a year from now.');
}
const sameTimes = (a: ShiftTimes, b: ShiftTimes) => a.day.getTime() === b.day.getTime() && a.startMinute === b.startMinute && a.endMinute === b.endMinute;

const clock = (minute: number) => `${String(Math.floor(minute / 60) % 24).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
const longDay = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const words = (s: ShiftTimes) => `${longDay.format(s.day)}, ${clock(s.startMinute)} to ${clock(s.endMinute)}`;

const toShift = (s: Row): ShiftDto => ({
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

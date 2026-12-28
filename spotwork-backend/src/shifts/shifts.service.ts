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
import { AHEAD, clashOf, holdPeople, holdShifts, inOrder, LINK, placeOf, planLink, shiftInclude, type ShiftRow, shiftWords, toShift } from './shift-parts.js';
import { LONGEST_SHIFT, mondayOf, type ShiftTimes, tooClose } from './shift-rules.js';
import { ShiftSwapsService } from './shift-swaps.service.js';
import type {
  CopiedShiftsDto,
  CopyShiftsDto,
  CreateShiftsDto,
  MyShiftsDto,
  PlannedShiftDto,
  PublishedShiftsDto,
  PublishShiftsDto,
  ShiftListDto,
  ShiftRangeQuery,
  ShiftWarning,
  ShiftWeekDto,
  ShiftWeekQuery,
  UpdateShiftDto,
} from './shifts.dto.js';

/** Who works when. Drafts are seen by those who plan; publishing tells the people concerned. */
@Injectable()
export class ShiftsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifier: NotifierService,
    private readonly scopes: ScopeService,
    private readonly swaps: ShiftSwapsService,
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
          shifts: { where: { day: { gte: addDays(monday, -2), lte: addDays(sunday, 2) } }, include: shiftInclude, orderBy: inOrder },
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
        include: { ...shiftInclude, offers: { include: { user: personRefSelect }, orderBy: { createdAt: 'asc' } } },
        orderBy: inOrder,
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
      this.prisma.shift.findMany({ where: { userId: me.userId, publishedAt: { not: null }, day: { gte: addDays(today(), -7), lte: addDays(today(), AHEAD) } }, include: shiftInclude, orderBy: inOrder }),
      this.openFor(this.prisma, me),
    ]);
    return { items: items.map(toShift), total: items.length, open: open.map(({ offers, ...s }) => ({ ...toShift(s), offered: offers.length > 0 })) };
  }

  async create(me: Principal, { userId, organisationId, departmentId, days, ...times }: CreateShiftsDto): Promise<void> {
    assertTimes(times);
    await this.prisma.$transaction(async (tx) => {
      const at = userId ? await placeOf(tx, me, userId) : await this.openPlace(tx, me, organisationId, departmentId);
      for (const day of days.map((d) => new Date(d)).sort((a, b) => a.getTime() - b.getTime())) {
        assertDay(day);
        if (userId) await this.assertFree(tx, userId, { day, ...times });
        await tx.shift.create({ data: { ...times, ...at, day, userId: userId ?? null, createdById: me.userId } });
      }
      await this.audit.record(tx, { action: 'shift.created', resourceType: 'shift', resourceId: userId ?? at.organisationId, organisationId: at.organisationId, metadata: { userId: userId ?? null, days } });
    });
  }

  /** The caller's own, for the calendar. */
  async between(me: Principal, { from, to }: ShiftRangeQuery): Promise<ShiftListDto> {
    const range = { gte: new Date(from), lte: new Date(to) };
    if (range.gte > range.lte || addDays(range.gte, 62) < range.lte) throw badRequest('INVALID_RANGE', 'Ask for between 1 and 62 days, earliest first.');
    const rows = await this.prisma.shift.findMany({ where: { userId: me.userId, publishedAt: { not: null }, day: range }, include: shiftInclude, orderBy: inOrder });
    return { items: rows.map(toShift), total: rows.length };
  }

  /** The person concerned is told at once when it was published. */
  async update(me: Principal, id: string, { userId, day, ...sent }: UpdateShiftDto): Promise<void> {
    // Fields that were not sent are there as undefined, and would wipe out what the row says.
    const data = Object.fromEntries(Object.entries(sent).filter(([, v]) => v !== undefined)) as typeof sent;
    await this.prisma.$transaction(async (tx) => {
      const row = await this.lock(tx, me, id, userId);
      const next: ShiftRow = { ...row, ...(data as Partial<ShiftRow>), day: day ? new Date(day) : row.day };
      assertTimes(next);
      if (day) assertDay(next.day);
      const to = userId === undefined ? row.userId : userId;
      let at = {};
      if (to !== row.userId) {
        if (to) at = await placeOf(tx, me, to);
        else await this.openPlace(tx, me, row.organisationId, row.departmentId ?? undefined);
      }
      if (to) await this.assertFree(tx, to, next, id);
      await tx.shift.update({ where: { id }, data: { ...data, ...at, day: next.day, userId: to } });
      if (to !== row.userId) await tx.shiftOffer.deleteMany({ where: { shiftId: id } });
      if (to !== row.userId || !sameTimes(row, next)) await this.swaps.lapse(tx, me, [id]);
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
      await this.swaps.lapse(tx, me, [id]);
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
      const drafts = await tx.shift.findMany({ where, orderBy: inOrder });
      const rows = drafts.length ? await tx.shift.updateManyAndReturn({ where: { id: { in: drafts.map((d) => d.id) }, publishedAt: null }, data: { publishedAt: new Date() } }) : [];
      const people = new Set(rows.flatMap((r) => r.userId ?? []));
      for (const userId of people) {
        const own = rows.filter((r) => r.userId === userId).sort((a, b) => a.day.getTime() - b.day.getTime());
        await this.notifier.tell(tx, [userId], { topic: 'EVENTS', by: me.userId, title: own.length === 1 ? 'You have a new shift' : `You have ${own.length} new shifts`, detail: `${own.length === 1 ? '' : 'The first is '}${shiftWords(own[0]!)}`, link: LINK });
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
        const rows = await tx.shift.findMany({ where: { AND: [plannedBy(me), { organisationId, day: { gte: start, lte: addDays(start, 6) } }] }, include: { user: { select: { status: true } } }, orderBy: inOrder });
        let made = 0;
        for (const { userId, user, organisationId: org, departmentId, startMinute, endMinute, breakMinutes, name, note, day } of rows) {
          const next = { day: new Date(day.getTime() + by), startMinute, endMinute };
          if (userId && (user?.status !== 'ACTIVE' || (await clashOf(tx, userId, next)) || (await tx.leave.count({ where: { userId, ...agreedLeave(next.day) } })))) continue;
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
      if (await clashOf(tx, me.userId, shift, { known: true })) throw conflict('SHIFT_OVERLAP', 'You already work at that time.');
      const { count } = await tx.shiftOffer.createMany({ data: [{ shiftId: id, userId: me.userId }], skipDuplicates: true });
      if (count) await this.notifier.tell(tx, [shift.createdById], { topic: 'EVENTS', by: me.userId, title: (who) => `${who} would take an open shift`, detail: shiftWords(shift), link: planLink(shift) });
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
      include: { ...shiftInclude, offers: { where: { userId: me.userId } } },
      orderBy: inOrder,
    });
  }

  private async openPlace(tx: Tx, me: Principal, organisationId?: string, departmentId?: string) {
    if (!organisationId) throw badRequest('INVALID_PLACE', 'Choose where the open shift is.');
    const scope = await this.scopes.resolve(tx, { organisationId, departmentId });
    if (!me.access.can('workforce.manage', scope)) throw forbidden();
    return { organisationId, departmentId: departmentId ?? null };
  }

  private async assertFree(tx: Tx, userId: string, times: ShiftTimes, exceptId?: string) {
    const clash = await clashOf(tx, userId, times, { except: [exceptId ?? null] });
    if (clash) throw conflict('SHIFT_OVERLAP', `They already work then: ${shiftWords(clash)}.`);
  }

  /** Holds the shift, whoever has it, and whoever is to have it. */
  private async lock(tx: Tx, me: Principal, id: string, to: string | null = null): Promise<ShiftRow> {
    await holdShifts(tx, [id]);
    const row = await tx.shift.findFirst({ where: { AND: [{ id }, plannedBy(me)] }, include: shiftInclude });
    if (!row) throw notFound('That shift');
    await holdPeople(tx, [row.userId, to]);
    return row;
  }

  private async tell(tx: Tx, me: Principal, userId: string | null, title: string, shift: ShiftTimes) {
    await this.notifier.tell(tx, [userId], { topic: 'EVENTS', by: me.userId, title, detail: shiftWords(shift), link: LINK });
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

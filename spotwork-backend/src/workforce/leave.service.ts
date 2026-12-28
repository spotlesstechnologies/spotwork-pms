import { Injectable } from '@nestjs/common';
import type { Principal } from '../access/decorators.js';
import { AuditService } from '../audit/audit.service.js';
import { addDays, today } from '../common/company-day.js';
import { badRequest, conflict, notFound } from '../common/errors.js';
import { personRefSelect, toPersonRef } from '../common/person.dto.js';
import type { LeaveType, Prisma } from '../generated/prisma/client.js';
import { NotifierService } from '../notifications/notifier.service.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';
import { RequestsService } from '../requests/requests.service.js';
import type { AdjustLeaveDto, AskLeaveDto, AwayListDto, AwayQuery, LeaveBalanceDto, LeaveDto, LeaveTypeDto, MyLeaveDto, PeopleLeaveQuery, PersonLeavePageDto } from './leave.dto.js';
import { agreedLeave, workDays } from './work-days.js';
import { lookedAfter } from './workforce-access.js';

const LONGEST_LOOK = 62;
const include = { user: personRefSelect, type: true, request: { select: { id: true, status: true } } } satisfies Prisma.LeaveInclude;
/** Counts against what is left. */
const COUNTED = ['PENDING', 'CHANGES', 'APPROVED'] as const;

@Injectable()
export class LeaveService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly requests: RequestsService,
    private readonly audit: AuditService,
    private readonly notifier: NotifierService,
  ) {}

  async mine(me: Principal, year = today().getUTCFullYear()): Promise<MyLeaveDto> {
    const [balances, leave] = await Promise.all([
      this.balances(this.prisma, [me.userId], year),
      this.prisma.leave.findMany({ where: { userId: me.userId, ...within(year) }, include, orderBy: [{ startDate: 'desc' }, { id: 'desc' }] }),
    ]);
    return { year, balances: balances.get(me.userId)!, leave: leave.map((l) => toLeave(l, me)) };
  }

  async ask(me: Principal, dto: AskLeaveDto): Promise<LeaveDto> {
    const id = await this.prisma.$transaction(async (tx) => {
      const { type, ...data } = await this.check(tx, me, dto);
      const requestId = await this.requests.open(tx, me, { purpose: 'LEAVE', ...words(type, data, dto.note) });
      return (await tx.leave.create({ data: { ...data, userId: me.userId, typeId: type.id, requestId } })).id;
    });
    return this.one(me, id);
  }

  /** Answers a request for changes. */
  async change(me: Principal, id: string, dto: AskLeaveDto): Promise<LeaveDto> {
    await this.prisma.$transaction(async (tx) => {
      const leave = await this.own(tx, me, id);
      if (leave.request.status !== 'CHANGES') throw conflict('NOT_SENT_BACK', 'Only leave sent back for changes can be changed. Withdraw it and ask again.');
      const { type, ...data } = await this.check(tx, me, dto, id);
      await tx.leave.update({ where: { id }, data: { ...data, typeId: type.id } });
      await this.requests.reopen(tx, me, leave.requestId, words(type, data, dto.note));
    });
    return this.one(me, id);
  }

  /** Leave already agreed that has not begun. The days are given back. */
  async cancel(me: Principal, id: string): Promise<LeaveDto> {
    await this.prisma.$transaction(async (tx) => {
      const leave = await this.own(tx, me, id);
      if (leave.request.status !== 'APPROVED' || leave.cancelledAt || leave.startDate <= today()) throw conflict('CANNOT_CANCEL', 'Only agreed leave that has not begun can be cancelled. Ask HR about the rest.');
      await tx.leave.update({ where: { id }, data: { cancelledAt: new Date() } });
      await this.audit.record(tx, { action: 'leave.cancelled', resourceType: 'leave', resourceId: id });
      const deciders = await tx.requestStep.findMany({ where: { requestId: leave.requestId, state: 'APPROVED' }, select: { decidedById: true } });
      await this.notifier.tell(tx, deciders.map((d) => d.decidedById), { topic: 'APPROVALS', by: me.userId, title: (who) => `${who} cancelled leave that you approved`, detail: dates(leave), link: `/requests/${leave.requestId}` });
    });
    return this.one(me, id);
  }

  /** Who is away, among the people the caller can see. Never why. */
  async away(me: Principal, { from, to, organisationId, departmentId }: AwayQuery): Promise<AwayListDto> {
    const [start, end] = [new Date(from), new Date(to)];
    if (end < start || end > addDays(start, LONGEST_LOOK)) throw badRequest('INVALID_DATES', `Look at up to ${LONGEST_LOOK} days at once.`);
    const rows = await this.prisma.leave.findMany({
      where: { ...agreedLeave(start, end), user: { status: 'ACTIVE', ...(organisationId || departmentId ? { memberships: { some: { organisationId, departmentId } } } : {}), OR: [me.access.userWhere('employee.read'), { profile: { managerId: me.userId } }] } },
      include: { user: personRefSelect },
      orderBy: [{ startDate: 'asc' }, { id: 'asc' }],
    });
    const items = rows.flatMap(({ user, startDate, endDate, halfDay }) => {
      const person = toPersonRef(user);
      return person ? [{ person, startDate, endDate, halfDay }] : [];
    });
    return { items, total: items.length };
  }

  /** What is left for each person the caller looks after. */
  async people(me: Principal, { year = today().getUTCFullYear(), organisationId, search, page, pageSize }: PeopleLeaveQuery): Promise<PersonLeavePageDto> {
    const words = search?.trim().split(/\s+/).filter(Boolean) ?? [];
    const where: Prisma.UserWhereInput = {
      AND: [
        lookedAfter(me),
        { status: 'ACTIVE', profile: { isNot: null } },
        organisationId ? { memberships: { some: { organisationId } } } : {},
        ...words.map((contains) => ({ profile: { OR: [{ firstName: { contains, mode: 'insensitive' as const } }, { lastName: { contains, mode: 'insensitive' as const } }] } })),
      ],
    };
    const [rows, total] = await Promise.all([
      this.prisma.user.findMany({ where, ...personRefSelect, orderBy: [{ profile: { lastName: 'asc' } }, { id: 'asc' }], skip: (page - 1) * pageSize, take: pageSize }),
      this.prisma.user.count({ where }),
    ]);
    const balances = await this.balances(this.prisma, rows.map((r) => r.id), year);
    return { items: rows.map((r) => ({ person: toPersonRef(r)!, balances: balances.get(r.id)! })), total, page, pageSize };
  }

  async adjust(me: Principal, dto: AdjustLeaveDto): Promise<LeaveBalanceDto[]> {
    await this.prisma.$transaction(async (tx) => {
      // HR changes the days of others, never their own.
      if (!(await tx.user.count({ where: { AND: [{ id: { equals: dto.userId, not: me.userId } }, me.access.userWhere('workforce.manage', { primary: true })] } }))) throw notFound('That person');
      if (!(await tx.leaveType.count({ where: { id: dto.typeId, daysPerYear: { not: null } } }))) throw badRequest('INVALID_TYPE', 'Days can only be changed where there is a limit.');
      const { id } = await tx.leaveAdjustment.create({ data: { ...dto, byId: me.userId } });
      await this.audit.record(tx, { action: 'leave.adjusted', resourceType: 'leave_adjustment', resourceId: id, metadata: { ...dto } });
    });
    return (await this.balances(this.prisma, [dto.userId], dto.year)).get(dto.userId)!;
  }

  async balances(tx: Tx, userIds: string[], year: number, except?: string): Promise<Map<string, LeaveBalanceDto[]>> {
    const [types, profiles, leave, adjustments] = await Promise.all([
      tx.leaveType.findMany({ orderBy: [{ paid: 'desc' }, { name: 'asc' }] }),
      tx.employeeProfile.findMany({ where: { userId: { in: userIds } }, select: { userId: true, startDate: true } }),
      tx.leave.findMany({ where: { userId: { in: userIds }, id: { not: except }, ...within(year), cancelledAt: null, request: { status: { in: [...COUNTED] } } }, select: { userId: true, typeId: true, days: true, request: { select: { status: true } } } }),
      tx.leaveAdjustment.groupBy({ by: ['userId', 'typeId'], where: { userId: { in: userIds }, year }, _sum: { days: true } }),
    ]);
    return new Map(
      userIds.map((userId) => {
        const startDate = profiles.find((p) => p.userId === userId)?.startDate ?? null;
        const own = leave.filter((l) => l.userId === userId);
        return [
          userId,
          types.flatMap((type) => {
            const sum = (approved: boolean) => own.filter((l) => l.typeId === type.id && (l.request.status === 'APPROVED') === approved).reduce((n, l) => n + l.days.toNumber(), 0);
            const [taken, pending] = [sum(true), sum(false)];
            if (type.archivedAt && !taken && !pending) return [];
            const allowance = type.daysPerYear === null ? null : shareOfYear(type.daysPerYear.toNumber(), startDate, year);
            const adjusted = adjustments.find((a) => a.userId === userId && a.typeId === type.id)?._sum.days?.toNumber() ?? 0;
            return [{ type: toLeaveType(type), allowance, adjusted, taken, pending, left: allowance === null ? null : allowance + adjusted - taken - pending }];
          }),
        ];
      }),
    );
  }

  /** Two requests at once must not both take the last day, so each person's leave takes turns. */
  private async check(tx: Tx, me: Principal, { typeId, startDate, endDate, halfDay = false }: AskLeaveDto, except?: string) {
    await tx.$queryRaw`SELECT 1 FROM "User" WHERE "id" = ${me.userId}::uuid FOR UPDATE`;
    const [start, end] = [new Date(startDate), new Date(endDate)];
    if (end < start) throw badRequest('INVALID_DATES', 'The last day comes before the first.');
    if (start.getUTCFullYear() !== end.getUTCFullYear()) throw badRequest('TWO_YEARS', 'Ask for each year separately, because the days are counted by year.');
    if (halfDay && startDate !== endDate) throw badRequest('INVALID_DATES', 'Half a day is for one day only.');
    // Sickness is often entered afterwards.
    if (start < addDays(today(), -60) || start > addDays(today(), 550)) throw badRequest('INVALID_DATES', 'Choose dates closer to today.');
    const type = await tx.leaveType.findFirst({ where: { id: typeId, archivedAt: null } });
    if (!type) throw badRequest('INVALID_TYPE', 'That kind of leave is not available.');
    if (await tx.leave.count({ where: { userId: me.userId, id: { not: except }, startDate: { lte: end }, endDate: { gte: start }, cancelledAt: null, request: { status: { in: [...COUNTED] } } } })) {
      throw conflict('DATES_TAKEN', 'You already asked for leave on some of those days.');
    }
    const days = (await workDays(tx, me.userId, start, end)).length * (halfDay ? 0.5 : 1);
    if (!days) throw badRequest('NO_WORK_DAYS', 'You do not work on those days, so no leave is needed.');
    const balance = (await this.balances(tx, [me.userId], start.getUTCFullYear(), except)).get(me.userId)!.find((b) => b.type.id === typeId);
    if (balance?.left != null && balance.left < days) throw conflict('NOT_ENOUGH_DAYS', `You have ${count(Math.max(0, balance.left))} of ${type.name.toLowerCase()} left, and this needs ${count(days)}.`);
    return { type, startDate: start, endDate: end, halfDay, days };
  }

  private async own(tx: Tx, me: Principal, id: string) {
    const found = await tx.leave.findFirst({ where: { id, userId: me.userId }, select: { requestId: true } });
    if (!found) throw notFound('That leave');
    // The approver decides under the same lock.
    await tx.$queryRaw`SELECT 1 FROM "WorkRequest" WHERE "id" = ${found.requestId}::uuid FOR UPDATE`;
    return tx.leave.findUniqueOrThrow({ where: { id }, include });
  }

  private async one(me: Principal, id: string) {
    return toLeave(await this.prisma.leave.findUniqueOrThrow({ where: { id }, include }), me);
  }
}

const within = (year: number) => ({ startDate: { gte: new Date(Date.UTC(year, 0, 1)), lte: new Date(Date.UTC(year, 11, 31)) } });
const count = (days: number) => `${days} ${days === 1 ? 'day' : 'days'}`;
const format = (day: Date) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(day);
const dates = (l: { startDate: Date; endDate: Date }) => (l.startDate.getTime() === l.endDate.getTime() ? format(l.startDate) : `${format(l.startDate)} to ${format(l.endDate)}`);
const words = (type: LeaveType, l: { startDate: Date; endDate: Date; days: number }, note = '') => ({
  title: `${type.name}, ${dates(l)}`,
  details: [`${count(l.days)}, ${type.paid ? 'paid' : 'not paid'}.`, note].filter(Boolean).join('\n\n'),
});

/** To the nearest half day, for the months from the first day worked. */
export function shareOfYear(days: number, startDate: Date | null, year: number): number {
  if (!startDate || startDate.getUTCFullYear() < year) return days;
  if (startDate.getUTCFullYear() > year) return 0;
  return Math.round(((days * (12 - startDate.getUTCMonth())) / 12) * 2) / 2;
}

export const toLeaveType = (t: LeaveType): LeaveTypeDto => ({ id: t.id, name: t.name, paid: t.paid, daysPerYear: t.daysPerYear?.toNumber() ?? null, archived: t.archivedAt !== null });
const toLeave = (l: Prisma.LeaveGetPayload<{ include: typeof include }>, me: Principal): LeaveDto => ({
  id: l.id,
  person: toPersonRef(l.user),
  type: toLeaveType(l.type),
  startDate: l.startDate,
  endDate: l.endDate,
  halfDay: l.halfDay,
  days: l.days.toNumber(),
  requestId: l.requestId,
  status: l.request.status,
  cancelled: l.cancelledAt !== null,
  canChange: l.userId === me.userId && l.request.status === 'CHANGES',
  canCancel: l.userId === me.userId && l.request.status === 'APPROVED' && !l.cancelledAt && l.startDate > today(),
});

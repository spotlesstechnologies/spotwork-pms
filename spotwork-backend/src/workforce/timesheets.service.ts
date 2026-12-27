import { Injectable } from '@nestjs/common';
import type { Principal } from '../access/decorators.js';
import { AuditService } from '../audit/audit.service.js';
import { csv } from '../common/csv.js';
import { addDays, today } from '../common/company-day.js';
import { badRequest, conflict, notFound } from '../common/errors.js';
import { personRefSelect, toPersonRef } from '../common/person.dto.js';
import type { Prisma, RequestStatus } from '../generated/prisma/client.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';
import { visibleProjects } from '../projects/project-access.js';
import { RequestsService } from '../requests/requests.service.js';
import { AttendanceService, range } from './attendance.service.js';
import type { CreateTimeEntryDto, PeriodQuery, PersonTimesheetPageDto, SheetState, TeamTimesheetsQuery, TimesheetDto, UpdateTimeEntryDto, WeekQuery } from './attendance.dto.js';
import { lookedAfter } from './workforce-access.js';

const LONGEST_EXPORT = 100;
/** Weeks back that can still be filled in. */
const BACK = 8;
const A_DAY = 24 * 60;

const monday = (day: Date) => addDays(day, -((day.getUTCDay() + 6) % 7));
const STATES: Record<RequestStatus, SheetState> = { PENDING: 'SENT', CHANGES: 'CHANGES', APPROVED: 'APPROVED', REJECTED: 'OPEN', WITHDRAWN: 'OPEN' };
const stateOf = (sheet?: { request: { status: RequestStatus } } | null): SheetState => (sheet ? STATES[sheet.request.status] : 'OPEN');
const taskSelect = { select: { id: true, number: true, title: true, project: { select: { id: true, key: true, name: true } } } } as const;

/** What time went into, by the week. Approved weeks can be handed to payroll. */
@Injectable()
export class TimesheetsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly requests: RequestsService,
    private readonly attendance: AttendanceService,
    private readonly audit: AuditService,
  ) {}

  async week(me: Principal, { date, userId = me.userId }: WeekQuery): Promise<TimesheetDto> {
    const own = userId === me.userId;
    if (!own && !(await this.prisma.user.count({ where: { AND: [{ id: userId }, lookedAfter(me)] } }))) throw notFound('That timesheet');
    const start = monday(new Date(date));
    const end = addDays(start, 6);
    const [person, sheet, entries, days] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: userId }, ...personRefSelect }),
      this.prisma.timesheet.findUnique({ where: { userId_weekStart: { userId, weekStart: start } }, include: { request: { select: { id: true, status: true } } } }),
      this.prisma.timeEntry.findMany({ where: { userId, date: { gte: start, lte: end } }, include: { task: taskSelect }, orderBy: [{ date: 'asc' }, { id: 'asc' }] }),
      this.attendance.days(this.prisma, userId, start, end),
    ]);
    // Someone may since have left a project. The hours stay theirs, but not its tasks.
    const seen = await this.prisma.project.findMany({ where: { AND: [{ id: { in: entries.flatMap((e) => e.task?.project.id ?? []) } }, visibleProjects(me)] }, select: { id: true } });
    const open = new Set(seen.map((p) => p.id));
    const state = stateOf(sheet);
    return {
      person: toPersonRef(person),
      weekStart: start,
      state,
      requestId: sheet?.requestId ?? null,
      days: days.map((d) => ({
        date: d.date,
        minutes: sum(entries.filter((e) => e.date.getTime() === d.date.getTime())),
        expectedMinutes: d.expectedMinutes,
        clockedMinutes: d.minutes,
        holiday: d.holiday,
        onLeave: d.onLeave,
      })),
      entries: entries.map((e) => ({
        id: e.id,
        date: e.date,
        task: e.task && open.has(e.task.project.id) ? { id: e.task.id, ref: `${e.task.project.key}-${e.task.number}`, title: e.task.title, projectName: e.task.project.name } : null,
        note: e.note,
        minutes: e.minutes,
      })),
      minutes: sum(entries),
      expectedMinutes: days.reduce((n, d) => n + d.expectedMinutes, 0),
      canEdit: own && isOpen(state) && start >= oldest(),
    };
  }

  async add(me: Principal, { date: day, taskId, note = '', minutes }: CreateTimeEntryDto): Promise<TimesheetDto> {
    const date = new Date(day);
    if (date > today()) throw badRequest('INVALID_DATES', 'Time can be added once the day has come.');
    if (!taskId && note.length < 2) throw badRequest('NOTE_NEEDED', 'Choose a task, or say what you worked on.');
    await this.prisma.$transaction(async (tx) => {
      await this.unlocked(tx, me.userId, date);
      if (taskId && !(await tx.task.count({ where: { id: taskId, project: visibleProjects(me) } }))) throw badRequest('INVALID_TASK', 'That task was not found.');
      await this.fits(tx, me.userId, date, minutes);
      await tx.timeEntry.create({ data: { userId: me.userId, date, taskId: taskId ?? null, note, minutes } });
    });
    return this.week(me, { date: day });
  }

  async update(me: Principal, id: string, dto: UpdateTimeEntryDto): Promise<TimesheetDto> {
    const date = await this.change(me, id, async (tx, entry) => {
      if (dto.minutes) await this.fits(tx, me.userId, entry.date, dto.minutes, id);
      if (!entry.taskId && dto.note !== undefined && dto.note.length < 2) throw badRequest('NOTE_NEEDED', 'Say what you worked on.');
      await tx.timeEntry.update({ where: { id }, data: dto });
    });
    return this.week(me, { date });
  }

  async remove(me: Principal, id: string): Promise<TimesheetDto> {
    const date = await this.change(me, id, async (tx) => void (await tx.timeEntry.delete({ where: { id } })));
    return this.week(me, { date });
  }

  /** Asks the manager to agree. The week is closed until they send it back. */
  async send(me: Principal, day: string): Promise<TimesheetDto> {
    const start = monday(new Date(day));
    if (start > today()) throw badRequest('INVALID_DATES', 'That week has not come yet.');
    const week = await this.week(me, { date: day });
    await this.prisma.$transaction(async (tx) => {
      const sheet = await this.unlocked(tx, me.userId, start);
      const entries = await tx.timeEntry.findMany({ where: { userId: me.userId, date: { gte: start, lte: addDays(start, 6) } }, include: { task: taskSelect } });
      if (!entries.length) throw badRequest('EMPTY_WEEK', 'Add the time you worked first.');
      const minutes = sum(entries);
      const words = { title: `Timesheet, week of ${format(start)}: ${hours(minutes)}`, details: describe(entries, minutes, week.expectedMinutes) };
      if (sheet?.request.status === 'CHANGES') {
        await tx.timesheet.update({ where: { id: sheet.id }, data: { minutes } });
        await this.requests.reopen(tx, me, sheet.requestId, words);
        return;
      }
      const requestId = await this.requests.open(tx, me, { purpose: 'TIMESHEET', ...words });
      if (sheet) await tx.timesheet.update({ where: { id: sheet.id }, data: { minutes, requestId } });
      else await tx.timesheet.create({ data: { userId: me.userId, weekStart: start, minutes, requestId } });
    });
    return this.week(me, { date: day });
  }

  /** The week of everyone the caller looks after. */
  async team(me: Principal, { date, organisationId, search, page, pageSize }: TeamTimesheetsQuery): Promise<PersonTimesheetPageDto> {
    const start = monday(new Date(date));
    const words = search?.trim().split(/\s+/).filter(Boolean) ?? [];
    const where: Prisma.UserWhereInput = {
      AND: [
        lookedAfter(me),
        { status: 'ACTIVE', profile: { employmentType: { not: 'GUEST' } } },
        organisationId ? { memberships: { some: { organisationId, isPrimary: true } } } : {},
        ...words.map((contains) => ({ profile: { OR: [{ firstName: { contains, mode: 'insensitive' as const } }, { lastName: { contains, mode: 'insensitive' as const } }] } })),
      ],
    };
    const [rows, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        select: {
          ...personRefSelect.select,
          timesheets: { where: { weekStart: start }, include: { request: { select: { status: true } } } },
          timeEntries: { where: { date: { gte: start, lte: addDays(start, 6) } }, select: { minutes: true } },
        },
        orderBy: [{ profile: { lastName: 'asc' } }, { id: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.user.count({ where }),
    ]);
    return {
      items: rows.map((u) => ({ person: toPersonRef(u)!, state: stateOf(u.timesheets[0]), minutes: sum(u.timeEntries), requestId: u.timesheets[0]?.requestId ?? null, requestStatus: u.timesheets[0]?.request.status ?? null })),
      total,
      page,
      pageSize,
    };
  }

  /** Approved hours only, one row for each person and week that begins in the period. Pays nobody by itself. */
  async export(me: Principal, { from, to }: PeriodQuery): Promise<string> {
    const [start, end] = range(from, to, LONGEST_EXPORT);
    return this.prisma.$transaction(async (tx) => {
      const rows = await tx.timesheet.findMany({
        where: { weekStart: { gte: start, lte: end }, request: { status: 'APPROVED' }, user: me.access.userWhere('workforce.manage', { primary: true }) },
        include: { user: { select: { email: true, profile: true, memberships: { where: { isPrimary: true }, select: { organisation: { select: { name: true } } } } } }, request: { select: { number: true, decidedAt: true } } },
        orderBy: [{ weekStart: 'asc' }, { userId: 'asc' }],
      });
      await this.audit.record(tx, { action: 'timesheets.exported', resourceType: 'timesheet', metadata: { from, to, rows: rows.length } });
      return csv(
        ['Staff number', 'First name', 'Last name', 'Email', 'Company', 'Week beginning', 'Hours', 'Approved on', 'Request'],
        rows.map(({ user, weekStart, minutes, request }) => [user.profile?.staffNumber, user.profile?.firstName, user.profile?.lastName, user.email, user.memberships[0]?.organisation.name, iso(weekStart), (minutes / 60).toFixed(2), request.decidedAt && iso(request.decidedAt), request.number]),
      );
    });
  }

  private async change(me: Principal, id: string, work: (tx: Tx, entry: { date: Date; taskId: string | null }) => Promise<void>): Promise<string> {
    return this.prisma.$transaction(async (tx) => {
      const entry = await tx.timeEntry.findFirst({ where: { id, userId: me.userId } });
      if (!entry) throw notFound('That entry');
      await this.unlocked(tx, me.userId, entry.date);
      await work(tx, entry);
      return iso(entry.date);
    });
  }

  /** The approver may be deciding at this moment, so both take the request's lock. */
  private async unlocked(tx: Tx, userId: string, date: Date) {
    await tx.$queryRaw`SELECT 1 FROM "User" WHERE "id" = ${userId}::uuid FOR UPDATE`;
    const weekStart = monday(date);
    if (weekStart < oldest()) throw conflict('WEEK_CLOSED', `Only the last ${BACK} weeks can be changed.`);
    const key = { userId_weekStart: { userId, weekStart } };
    const found = await tx.timesheet.findUnique({ where: key, select: { requestId: true } });
    if (!found) return null;
    await tx.$queryRaw`SELECT 1 FROM "WorkRequest" WHERE "id" = ${found.requestId}::uuid FOR UPDATE`;
    const sheet = await tx.timesheet.findUniqueOrThrow({ where: key, include: { request: { select: { status: true } } } });
    if (!isOpen(stateOf(sheet))) throw conflict('WEEK_SENT', 'That week was sent already. Withdraw it, or ask for it to be sent back, to change it.');
    return sheet;
  }

  private async fits(tx: Tx, userId: string, date: Date, minutes: number, except?: string) {
    const { _sum } = await tx.timeEntry.aggregate({ where: { userId, date, id: { not: except } }, _sum: { minutes: true } });
    if ((_sum.minutes ?? 0) + minutes > A_DAY) throw badRequest('TOO_LONG', 'That would be more than 24 hours in one day.');
  }
}

const isOpen = (state: SheetState) => state === 'OPEN' || state === 'CHANGES';
const oldest = () => addDays(monday(today()), -7 * BACK);
const sum = (entries: { minutes: number }[]) => entries.reduce((n, e) => n + e.minutes, 0);
const iso = (day: Date) => day.toISOString().slice(0, 10);
const format = (day: Date) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(day);
const hours = (minutes: number) => `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ''}`;

/** What the approver agrees to, in words that stay as they were. */
function describe(entries: { minutes: number; note: string; task: { project: { name: string } } | null }[], minutes: number, expected: number): string {
  const by = new Map<string, number>();
  for (const e of entries) {
    const name = e.task?.project.name ?? 'Other work';
    by.set(name, (by.get(name) ?? 0) + e.minutes);
  }
  const over = minutes - expected;
  return [
    `${hours(minutes)} of ${hours(expected)} in the schedule${over > 0 ? `, ${hours(over)} over` : ''}.`,
    [...by].sort((a, b) => b[1] - a[1]).map(([name, m]) => `${name}: ${hours(m)}`).join('\n'),
  ].join('\n\n');
}

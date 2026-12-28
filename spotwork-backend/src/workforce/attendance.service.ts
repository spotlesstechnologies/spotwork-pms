import { Injectable, type OnModuleInit } from '@nestjs/common';
import type { Principal } from '../access/decorators.js';
import { AuditService } from '../audit/audit.service.js';
import { addDays, dayOf, startOf, today } from '../common/company-day.js';
import { csv } from '../common/csv.js';
import { badRequest, conflict } from '../common/errors.js';
import { personRefSelect, toPersonRef } from '../common/person.dto.js';
import type { ClockEntry, Prisma } from '../generated/prisma/client.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';
import { RequestsService } from '../requests/requests.service.js';
import type { AttendanceDayDto, AttendanceExportQuery, AttendanceQuery, AttendanceState, ClockEntryDto, ClockInDto, CorrectDayDto, CorrectedEntryDto, CorrectionDto, MyAttendanceDto, PersonAttendancePageDto, TeamAttendanceQuery } from './attendance.dto.js';
import { agreedLeave, eachDay, holidaysIn, type Hours, hoursOf, minutesPerDay, usualHours } from './work-days.js';
import { lookedAfter } from './workforce-access.js';

const LONGEST_LOOK = 62;
const CORRECT_BACK = 60;
/** A shift may pass midnight, but an entry older than this was forgotten. */
const LONGEST_SHIFT = 16 * 3_600_000;

/** When people began and finished, as they said themselves. Nothing is recorded behind anyone's back. */
@Injectable()
export class AttendanceService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly requests: RequestsService,
    private readonly audit: AuditService,
  ) {}

  onModuleInit() {
    this.requests.whenEnded('ATTENDANCE', async (tx, request) => {
      if (request.status === 'APPROVED') await this.apply(tx, request.id);
    });
  }

  async mine(me: Principal, { from, to }: AttendanceQuery): Promise<MyAttendanceDto> {
    const [start, end] = range(from, to, LONGEST_LOOK);
    const [running, days] = await Promise.all([this.running(this.prisma, me.userId), this.days(this.prisma, me.userId, start, end)]);
    return { running: running && toEntry(running), days: days.reverse() };
  }

  async clockIn(me: Principal, { mode }: ClockInDto): Promise<ClockEntryDto> {
    return this.prisma.$transaction(async (tx) => {
      await this.turn(tx, me.userId);
      if (await this.running(tx, me.userId)) throw conflict('ALREADY_IN', 'You have already clocked in.');
      return toEntry(await tx.clockEntry.create({ data: { userId: me.userId, date: today(), startedAt: new Date(), mode } }));
    });
  }

  async clockOut(me: Principal): Promise<ClockEntryDto> {
    return this.prisma.$transaction(async (tx) => {
      await this.turn(tx, me.userId);
      const entry = await this.running(tx, me.userId);
      if (!entry) throw conflict('NOT_IN', 'You have not clocked in.');
      return toEntry(await tx.clockEntry.update({ where: { id: entry.id }, data: { endedAt: new Date() } }));
    });
  }

  /** Someone else agrees to every change of what was recorded. */
  async correct(me: Principal, { date: day, entries, reason }: CorrectDayDto): Promise<CorrectionDto> {
    const date = new Date(day);
    if (date > today() || date < addDays(today(), -CORRECT_BACK)) throw badRequest('INVALID_DATES', `Only the last ${CORRECT_BACK} days can be corrected.`);
    const sorted = [...entries].sort((a, b) => a.startMinute - b.startMinute);
    if (sorted.some((e, i) => e.endMinute <= e.startMinute || (i > 0 && e.startMinute < sorted[i - 1]!.endMinute))) throw badRequest('INVALID_TIMES', 'Each time must end after it starts, and none may overlap.');
    const now = Date.now();
    if (sorted.some((e) => instant(date, e.endMinute).getTime() > now)) throw badRequest('INVALID_TIMES', 'Those times have not come yet.');
    return this.prisma.$transaction(async (tx) => {
      await this.turn(tx, me.userId);
      if (await tx.attendanceCorrection.count({ where: { userId: me.userId, date, request: { status: { in: ['PENDING', 'CHANGES'] } } } })) throw conflict('ALREADY_ASKED', 'A correction of that day is already waiting. Withdraw it first to ask for another.');
      const requestId = await this.requests.open(tx, me, {
        purpose: 'ATTENDANCE',
        title: `Attendance on ${format(date)}`,
        details: [`Should be: ${sorted.map((e) => `${clock(e.startMinute)} to ${clock(e.endMinute)}, ${e.mode === 'REMOTE' ? 'remote' : 'on site'}`).join('; ') || 'nothing worked'}.`, reason].join('\n\n'),
      });
      await tx.attendanceCorrection.create({ data: { userId: me.userId, date, entries: sorted.map(({ startMinute, endMinute, mode }) => ({ startMinute, endMinute, mode })), requestId } });
      return { requestId };
    });
  }

  /** Where the people the caller looks after stand on a day. */
  async team(me: Principal, { date: day, organisationId, search, page, pageSize }: TeamAttendanceQuery): Promise<PersonAttendancePageDto> {
    const date = new Date(day);
    const words = search?.trim().split(/\s+/).filter(Boolean) ?? [];
    const where: Prisma.UserWhereInput = {
      AND: [
        lookedAfter(me),
        { status: 'ACTIVE', profile: { employmentType: { not: 'GUEST' } } },
        organisationId ? { memberships: { some: { organisationId, isPrimary: true } } } : {},
        ...words.map((contains) => ({ profile: { OR: [{ firstName: { contains, mode: 'insensitive' as const } }, { lastName: { contains, mode: 'insensitive' as const } }] } })),
      ],
    };
    const [rows, total, holidays] = await Promise.all([
      this.prisma.user.findMany({
        where,
        select: { ...personRefSelect.select, clockEntries: { where: { date }, orderBy: { startedAt: 'asc' } }, leave: { where: agreedLeave(date), select: { id: true } } },
        orderBy: [{ profile: { lastName: 'asc' } }, { id: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.user.count({ where }),
      holidaysIn(this.prisma, date, date),
    ]);
    const items = await Promise.all(
      rows.map(async (u) => {
        const open = u.clockEntries.find((e) => !e.endedAt);
        const state: AttendanceState = open && isRunning(open)
          ? 'IN'
          : u.clockEntries.length
            ? 'OUT'
            : u.leave.length
              ? 'LEAVE'
              : holidays.size
                ? 'HOLIDAY'
                : (await hoursOf(this.prisma, u.id)).days.includes(date.getUTCDay())
                  ? 'NOT_CLOCKED_IN'
                  : 'DAY_OFF';
        return { person: toPersonRef(u)!, state, mode: u.clockEntries.at(-1)?.mode ?? null, firstIn: u.clockEntries[0]?.startedAt ?? null, minutes: minutesOf(u.clockEntries) };
      }),
    );
    return { items, total, page, pageSize };
  }

  /**
   * What was recorded, for a spreadsheet: every day of everyone who works here, and the days worked by people who have left.
   * Leave is marked, never which kind.
   */
  async export(me: Principal, { from, to, organisationId }: AttendanceExportQuery): Promise<string> {
    const [start, end] = range(from, to, LONGEST_LOOK);
    if (end > today()) throw badRequest('INVALID_DATES', 'Those days have not come yet.');
    const dates = { gte: start, lte: end };
    return this.prisma.$transaction(async (tx) => {
      const [people, usual, holidays] = await Promise.all([
        tx.user.findMany({
          where: {
            AND: [
              me.access.userWhere('workforce.manage', { primary: true }),
              { profile: { employmentType: { not: 'GUEST' } }, OR: [{ status: 'ACTIVE' }, { clockEntries: { some: { date: dates } } }] },
              organisationId ? { memberships: { some: { organisationId, isPrimary: true } } } : {},
            ],
          },
          select: {
            status: true,
            profile: { include: { schedule: true } },
            memberships: { where: { isPrimary: true }, select: { organisation: { select: { name: true } }, department: { select: { name: true } } } },
            clockEntries: { where: { date: dates }, orderBy: { startedAt: 'asc' } },
            leave: { where: agreedLeave(start, end), select: { startDate: true, endDate: true, halfDay: true } },
          },
          orderBy: [{ profile: { lastName: 'asc' } }, { id: 'asc' }],
        }),
        usualHours(tx),
        holidaysIn(tx, start, end),
      ]);
      const rows = people.flatMap(({ status, profile, memberships: [at], clockEntries, leave }) =>
        [...eachDay(start, end)].flatMap((date) => {
          const entries = clockEntries.filter((e) => e.date.getTime() === date.getTime());
          const here = status === 'ACTIVE' && !(profile?.startDate && date < profile.startDate);
          if (!here && !entries.length) return [];
          const holiday = holidays.get(date.getTime());
          const away = leave.find((l) => l.startDate <= date && l.endDate >= date);
          const hours = profile?.schedule ?? usual;
          const last = entries.at(-1);
          const running = entries.some(isRunning);
          const state = running ? 'Clocked in' : last ? 'Recorded' : away ? 'On leave' : holiday ? 'Public holiday' : hours.days.includes(date.getUTCDay()) ? 'Nothing recorded' : 'Day off';
          const notes = [
            holiday,
            away && (away.halfDay ? 'Half a day of leave' : 'On leave'),
            entries.some((e) => !e.endedAt && !isRunning(e)) && 'Did not clock out',
            last?.endedAt && dayOf(last.endedAt) > date && 'Ended the next day',
            entries.some((e) => e.corrected) && 'Corrected',
          ];
          const modes = [...new Set(entries.map((e) => (e.mode === 'REMOTE' ? 'Remote' : 'On site')))];
          return [
            [
              profile?.staffNumber,
              profile?.firstName,
              profile?.lastName,
              at?.organisation.name,
              at?.department?.name,
              date.toISOString().slice(0, 10),
              state,
              modes.join(' and '),
              entries[0] && timeOf(entries[0].startedAt),
              !running && last?.endedAt ? timeOf(last.endedAt) : '',
              (minutesOf(entries) / 60).toFixed(2),
              (expectedOn(hours, date, holiday !== undefined, away) / 60).toFixed(2),
              notes.filter(Boolean).join('; '),
            ],
          ];
        }),
      );
      await this.audit.record(tx, { action: 'attendance.exported', resourceType: 'attendance', metadata: { from, to, rows: rows.length, ...(organisationId ? { organisationId } : {}) } });
      return csv(['Staff number', 'First name', 'Last name', 'Company', 'Department', 'Date', 'Day', 'Where', 'First clocked in', 'Last clocked out', 'Hours recorded', 'Hours expected', 'Notes'], rows);
    });
  }

  /** One row for each day, with or without anything recorded. */
  async days(tx: Tx, userId: string, start: Date, end: Date): Promise<AttendanceDayDto[]> {
    const dates = { gte: start, lte: end };
    const [entries, hours, holidays, leave, corrections] = await Promise.all([
      tx.clockEntry.findMany({ where: { userId, date: dates }, orderBy: { startedAt: 'asc' } }),
      hoursOf(tx, userId),
      holidaysIn(tx, start, end),
      tx.leave.findMany({ where: { userId, ...agreedLeave(start, end) }, select: { startDate: true, endDate: true, halfDay: true } }),
      tx.attendanceCorrection.findMany({ where: { userId, date: dates, request: { status: { in: ['PENDING', 'CHANGES'] } } }, select: { date: true, requestId: true } }),
    ]);
    return [...eachDay(start, end)].map((date) => {
      const own = entries.filter((e) => e.date.getTime() === date.getTime());
      const holiday = holidays.get(date.getTime()) ?? null;
      const away = leave.find((l) => l.startDate <= date && l.endDate >= date);
      return {
        date,
        entries: own.map(toEntry),
        minutes: minutesOf(own),
        expectedMinutes: expectedOn(hours, date, holiday !== null, away),
        holiday,
        onLeave: Boolean(away),
        unfinished: own.some((e) => !e.endedAt && !isRunning(e)),
        correctionId: corrections.find((c) => c.date.getTime() === date.getTime())?.requestId ?? null,
      };
    });
  }

  private async apply(tx: Tx, requestId: string) {
    const c = await tx.attendanceCorrection.findUniqueOrThrow({ where: { requestId } });
    await this.turn(tx, c.userId);
    const before = await tx.clockEntry.findMany({ where: { userId: c.userId, date: c.date }, orderBy: { startedAt: 'asc' } });
    await tx.clockEntry.deleteMany({ where: { userId: c.userId, date: c.date } });
    // Checked when it was asked for, and kept as it was approved.
    const entries = c.entries as unknown as CorrectedEntryDto[];
    await tx.clockEntry.createMany({ data: entries.map((e) => ({ userId: c.userId, date: c.date, startedAt: instant(c.date, e.startMinute), endedAt: instant(c.date, e.endMinute), mode: e.mode, corrected: true })) });
    // What it replaced stays on record.
    const old = before.map((e) => ({ startedAt: e.startedAt.toISOString(), endedAt: e.endedAt?.toISOString() ?? null, mode: e.mode }));
    await tx.attendanceCorrection.update({ where: { requestId }, data: { before: old, appliedAt: new Date() } });
    await this.audit.record(tx, { action: 'attendance.corrected', resourceType: 'attendance', resourceId: c.id, metadata: { userId: c.userId, date: c.date.toISOString().slice(0, 10), before: old } });
  }

  private async running(tx: Tx, userId: string) {
    const entry = await tx.clockEntry.findFirst({ where: { userId, endedAt: null }, orderBy: { startedAt: 'desc' } });
    return entry && isRunning(entry) ? entry : null;
  }

  /** Two clicks at once must not begin twice. */
  private turn(tx: Tx, userId: string) {
    return tx.$queryRaw`SELECT 1 FROM "User" WHERE "id" = ${userId}::uuid FOR UPDATE`;
  }
}

export function range(from: string, to: string, most: number): [Date, Date] {
  const [start, end] = [new Date(from), new Date(to)];
  if (end < start || end > addDays(start, most)) throw badRequest('INVALID_DATES', `Choose up to ${most} days.`);
  return [start, end];
}
export const expectedOn = (hours: Hours, date: Date, holiday: boolean, leave?: { halfDay: boolean }) =>
  holiday || !hours.days.includes(date.getUTCDay()) ? 0 : leave ? (leave.halfDay ? minutesPerDay(hours) / 2 : 0) : minutesPerDay(hours);
const isRunning = (e: ClockEntry) => !e.endedAt && Date.now() - e.startedAt.getTime() < LONGEST_SHIFT && dayOf(e.startedAt) >= addDays(today(), -1);
const minutesOf = (entries: ClockEntry[]) => Math.round(entries.reduce((sum, e) => sum + (e.endedAt ? e.endedAt.getTime() - e.startedAt.getTime() : 0), 0) / 60_000);
const instant = (date: Date, minute: number) => new Date(startOf(date).getTime() + minute * 60_000);
const clock = (minute: number) => `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
/** In the company's time. */
const timeOf = (at: Date) => clock(Math.floor((at.getTime() - startOf(dayOf(at)).getTime()) / 60_000));
const format = (day: Date) => new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(day);
const toEntry = (e: ClockEntry): ClockEntryDto => ({ id: e.id, startedAt: e.startedAt, endedAt: e.endedAt, mode: e.mode });

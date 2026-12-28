import { Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { type Dimension, metric, type MetricKey } from './metrics.js';

/** Whose figures. Whoever asks has checked that they may be shown. */
export interface Coverage {
  /** For figures about tasks. */
  projectIds: string[];
  /** For figures about people. For tasks, only those given to one of them, or null for all. */
  userIds: string[] | null;
  /** For time on timesheets. */
  onlyProject?: string;
}
/** By the first day of a week or month, by id, or '' for whatever belongs to none. */
export type Figures = Map<string, number>;

const { sql, empty } = Prisma;
/** The company's clock at an instant. */
const local = (column: Prisma.Sql) => sql`(${column} AT TIME ZONE 'Africa/Lagos')`;
const uuids = (ids: string[]) => sql`${ids}::uuid[]`;
const date = (day: Date) => sql`${day.toISOString().slice(0, 10)}::date`;
const NONE = sql`NULL::uuid`;
const NOW = sql`NULL::date`;

/**
 * Works out one figure. Each is a list of facts, with a day, a place, a
 * project, a person and an amount, and all lists are added up the same way.
 */
@Injectable()
export class MeasureService {
  constructor(private readonly prisma: PrismaService) {}

  async measure(key: MetricKey, by: Dimension, covered: Coverage, from: Date, to: Date): Promise<Figures> {
    const m = metric(key);
    const group = {
      TOTAL: sql`''::text`,
      WEEK: sql`to_char(date_trunc('week', f.day), 'YYYY-MM-DD')`,
      MONTH: sql`to_char(date_trunc('month', f.day), 'YYYY-MM-DD')`,
      ORGANISATION: sql`f.organisation::text`,
      DEPARTMENT: sql`f.department::text`,
      PROJECT: sql`f.project::text`,
      PERSON: sql`f.person::text`,
    }[by];
    const amount =
      m.unit === 'PERCENT'
        ? sql`100.0 * sum(f.amount) / count(*)`
        : m.unit === 'HOURS'
          ? sql`sum(f.amount) / 60.0`
          : m.unit === 'DAYS' && key !== 'LEAVE_DAYS'
            ? sql`percentile_cont(0.5) WITHIN GROUP (ORDER BY f.amount)`
            : sql`sum(f.amount)`;
    const rows = await this.prisma.$queryRaw<{ key: string | null; value: number | null }[]>`
      SELECT ${group} AS key, (${amount})::float8 AS value
      FROM (${this.facts(key, by === 'PERSON', covered, from, to)}) f
      ${m.now ? empty : sql`WHERE f.day BETWEEN ${date(from)} AND ${date(to)}`}
      GROUP BY 1`;
    return new Map(rows.flatMap((r) => (r.value === null ? [] : [[r.key ?? '', Math.round(r.value * 10) / 10] as const])));
  }

  private facts(key: MetricKey, byPerson: boolean, covered: Coverage, from: Date, to: Date): Prisma.Sql {
    const tasks = (day: Prisma.Sql, amount: Prisma.Sql, which: Prisma.Sql) => {
      const among = covered.userIds ? sql`AND a."userId" = ANY(${uuids(covered.userIds)})` : empty;
      // Work shared by two people counts for each of them, but once for everything else.
      const join = byPerson ? sql`JOIN "TaskAssignee" a ON a."taskId" = t."id" ${among}` : empty;
      const given = !byPerson && covered.userIds ? sql`AND EXISTS (SELECT 1 FROM "TaskAssignee" a WHERE a."taskId" = t."id" ${among})` : empty;
      return sql`
        SELECT ${day} AS day, p."organisationId" AS organisation, p."departmentId" AS department, p."id" AS project, ${byPerson ? sql`a."userId"` : NONE} AS person, (${amount})::float8 AS amount
        FROM "Task" t JOIN "Project" p ON p."id" = t."projectId" JOIN "WorkflowStatus" s ON s."id" = t."statusId" ${join}
        WHERE p."id" = ANY(${uuids(covered.projectIds)}) ${given} AND ${which}`;
    };
    /** Facts about people count where those mainly work. */
    const people = (day: Prisma.Sql, amount: Prisma.Sql, project: Prisma.Sql, source: Prisma.Sql, which: Prisma.Sql) => sql`
      SELECT ${day} AS day, m."organisationId" AS organisation, m."departmentId" AS department, ${project} AS project, x."userId" AS person, (${amount})::float8 AS amount
      FROM ${source} JOIN "Membership" m ON m."userId" = x."userId" AND m."isPrimary"
      WHERE x."userId" = ANY(${uuids(covered.userIds ?? [])}) AND ${which}`;

    const finishedOn = sql`${local(sql`t."completedAt"`)}::date`;
    const isDone = sql`s."category" = 'DONE' AND t."completedAt" IS NOT NULL`;
    const isOpen = sql`s."category" NOT IN ('DONE', 'CANCELLED')`;
    const inPeriod = (column: Prisma.Sql) => sql`${column} BETWEEN ${date(from)} AND ${date(to)}`;
    const time = sql`"TimeEntry" x LEFT JOIN "Task" t ON t."id" = x."taskId"`;
    const timeInPeriod = sql`${inPeriod(sql`x."date"`)} ${covered.onlyProject ? sql`AND t."projectId" = ${covered.onlyProject}::uuid` : empty}`;
    const decidedOn = sql`${local(sql`r."decidedAt"`)}::date`;
    const requests = sql`"WorkRequest" r CROSS JOIN LATERAL (SELECT r."requesterId" AS "userId") x LEFT JOIN "RequestType" k ON k."id" = r."typeId"`;
    const isDecided = sql`r."status" IN ('APPROVED', 'REJECTED') AND r."decidedAt" IS NOT NULL AND NOT COALESCE(k."confidential", false)`;

    switch (key) {
      case 'TASKS_CREATED':
        return tasks(sql`${local(sql`t."createdAt"`)}::date`, sql`1`, sql`TRUE`);
      case 'TASKS_FINISHED':
        return tasks(finishedOn, sql`1`, isDone);
      case 'ON_TIME_RATE':
        return tasks(finishedOn, sql`(${finishedOn} <= t."dueDate")::int`, sql`${isDone} AND t."dueDate" IS NOT NULL`);
      case 'DAYS_TO_FINISH':
        return tasks(finishedOn, sql`EXTRACT(EPOCH FROM t."completedAt" - t."createdAt") / 86400`, isDone);
      case 'OPEN_TASKS':
        return tasks(NOW, sql`1`, isOpen);
      case 'OVERDUE_TASKS':
        return tasks(NOW, sql`1`, sql`${isOpen} AND t."dueDate" < ${local(sql`now()`)}::date`);
      case 'BLOCKED_TASKS':
        return tasks(
          NOW,
          sql`1`,
          sql`${isOpen} AND (lower(s."name") = 'blocked' OR EXISTS (
            SELECT 1 FROM "TaskDependency" d JOIN "Task" b ON b."id" = d."blockerId" JOIN "WorkflowStatus" bs ON bs."id" = b."statusId"
            WHERE d."blockedId" = t."id" AND bs."category" NOT IN ('DONE', 'CANCELLED')))`,
        );
      case 'REPORTS_SENT':
        return people(sql`x."date"`, sql`1`, NONE, sql`"DailyReport" x`, inPeriod(sql`x."date"`));
      case 'REPORT_RATE':
        // The same rule as `expected` in reports/report-access.ts.
        return people(
          sql`d.day`,
          sql`EXISTS (SELECT 1 FROM "DailyReport" r WHERE r."userId" = x."userId" AND r."date" = d.day)::int`,
          NONE,
          sql`(SELECT g::date AS day FROM generate_series(${date(from)}, LEAST(${date(to)}, ${local(sql`now()`)}::date - 1), interval '1 day') g
               WHERE EXTRACT(ISODOW FROM g) <= 5 AND NOT EXISTS (SELECT 1 FROM "Holiday" h WHERE h."date" = g::date)) d
              CROSS JOIN "EmployeeProfile" x JOIN "User" u ON u."id" = x."userId"`,
          sql`u."status" = 'ACTIVE' AND ${local(sql`u."createdAt"`)}::date <= d.day AND x."managerId" IS NOT NULL AND x."employmentType" <> 'GUEST'
              AND (x."startDate" IS NULL OR x."startDate" <= d.day)
              AND NOT EXISTS (SELECT 1 FROM "Leave" l JOIN "WorkRequest" q ON q."id" = l."requestId"
                WHERE l."userId" = x."userId" AND d.day BETWEEN l."startDate" AND l."endDate" AND NOT l."halfDay" AND l."cancelledAt" IS NULL AND q."status" = 'APPROVED')`,
        );
      case 'HOURS_PRESENT':
        return people(sql`x."date"`, sql`EXTRACT(EPOCH FROM x."endedAt" - x."startedAt") / 60`, NONE, sql`"ClockEntry" x`, sql`x."endedAt" IS NOT NULL AND ${inPeriod(sql`x."date"`)}`);
      case 'HOURS_LOGGED':
        return people(sql`x."date"`, sql`x."minutes"`, sql`t."projectId"`, time, timeInPeriod);
      case 'HOURS_APPROVED':
        return people(
          sql`x."date"`,
          sql`x."minutes"`,
          sql`t."projectId"`,
          time,
          sql`${timeInPeriod} AND EXISTS (SELECT 1 FROM "Timesheet" w JOIN "WorkRequest" q ON q."id" = w."requestId"
              WHERE w."userId" = x."userId" AND w."weekStart" = date_trunc('week', x."date")::date AND q."status" = 'APPROVED')`,
        );
      case 'LEAVE_DAYS':
        return people(sql`x."startDate"`, sql`x."days"`, NONE, sql`"Leave" x JOIN "WorkRequest" q ON q."id" = x."requestId"`, sql`x."cancelledAt" IS NULL AND q."status" = 'APPROVED' AND ${inPeriod(sql`x."startDate"`)}`);
      case 'REQUESTS_DECIDED':
        return people(decidedOn, sql`1`, NONE, requests, isDecided);
      case 'DAYS_TO_DECIDE':
        return people(decidedOn, sql`EXTRACT(EPOCH FROM r."decidedAt" - r."submittedAt") / 86400`, NONE, requests, isDecided);
      case 'PEOPLE':
        return people(NOW, sql`1`, NONE, sql`"EmployeeProfile" x JOIN "User" u ON u."id" = x."userId"`, sql`u."status" = 'ACTIVE'`);
    }
  }
}

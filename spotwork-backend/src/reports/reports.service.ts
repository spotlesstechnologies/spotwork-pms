import { Injectable } from '@nestjs/common';
import type { Principal } from '../access/decorators.js';
import { AuditService } from '../audit/audit.service.js';
import { addDays, endOf, startOf, today } from '../common/company-day.js';
import { badRequest, conflict, forbidden, notFound } from '../common/errors.js';
import { PageQuery } from '../common/pagination.dto.js';
import { personRefSelect, toPersonRef } from '../common/person.dto.js';
import { filesInclude, toFile } from '../files/files.dto.js';
import { FilesService } from '../files/files.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { type Notice, NotifierService } from '../notifications/notifier.service.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';
import { visibleProjects } from '../projects/project-access.js';
import { holidaysIn } from '../workforce/work-days.js';
import { expected, overseen } from './report-access.js';
import type {
  MyReportsDto,
  OverseenDayQuery,
  OverseenPeopleQuery,
  PersonDayPageDto,
  ReportCountsDto,
  ReportDayDto,
  ReportDraftDto,
  ReportDto,
  ReportState,
  ReportSummaryDto,
  ReportTaskDto,
  ReviewReportDto,
  SubmitReportDto,
  WaitingReportsDto,
} from './reports.dto.js';

const DAYS_BACK = 7;

const reportsWaitingFor = (me: Principal): Prisma.DailyReportWhereInput => ({
  status: 'SUBMITTED',
  user: { profile: { managerId: me.userId } },
});

const primary = { where: { isPrimary: true }, select: { organisation: { select: { id: true, name: true, colour: true } } } } as const;
const reportInclude = {
  user: personRefSelect,
  reviewer: personRefSelect,
  tasks: { orderBy: { position: 'asc' } },
  comments: { include: { author: personRefSelect }, orderBy: { id: 'asc' } },
  files: filesInclude,
} satisfies Prisma.DailyReportInclude;

type Task = Omit<ReportTaskDto, 'taskId'> & { taskId: string };

@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifier: NotifierService,
    private readonly files: FilesService,
  ) {}

  async mine(me: Principal, q: PageQuery): Promise<MyReportsDto> {
    const where = { userId: me.userId };
    const now = today();
    const week = Array.from({ length: DAYS_BACK + 1 }, (_, i) => addDays(now, -i));
    const holidays = await holidaysIn(this.prisma, week.at(-1)!, now);
    const [total, rows, recent, owed, waiting, others] = await Promise.all([
      this.prisma.dailyReport.count({ where }),
      this.prisma.dailyReport.findMany({ where, orderBy: { date: 'desc' }, skip: (q.page - 1) * q.pageSize, take: q.pageSize }),
      this.prisma.dailyReport.findMany({ where: { ...where, date: { in: week } }, select: { date: true } }),
      Promise.all(week.map((date) => this.prisma.user.count({ where: { AND: [{ id: me.userId }, expected(date, holidays.has(date.getTime()))] } }))),
      this.prisma.dailyReport.count({ where: reportsWaitingFor(me) }),
      this.prisma.employeeProfile.count({ where: { managerId: me.userId } }),
    ]);
    const sent = new Set(recent.map((r) => r.date.getTime()));
    const [first, ...missing] = week.map((date, i) => ({ date, owed: owed[i]! > 0 && !sent.has(date.getTime()) }));
    return {
      items: rows.map(toSummary),
      total,
      page: q.page,
      pageSize: q.pageSize,
      dueToday: first!.owed,
      missing: missing.filter((d) => d.owed).map((d) => d.date),
      waiting,
      overseesOthers: others > 0 || me.access.hasAnywhere('report.review'),
    };
  }

  async waiting(me: Principal): Promise<WaitingReportsDto> {
    const where = reportsWaitingFor(me);
    const [total, rows] = await Promise.all([
      this.prisma.dailyReport.count({ where }),
      this.prisma.dailyReport.findMany({ where, include: { user: personRefSelect }, orderBy: [{ date: 'asc' }, { id: 'asc' }], take: 100 }),
    ]);
    return { items: rows.map((r) => ({ ...toSummary(r), author: toPersonRef(r.user)! })), total };
  }

  async draft(me: Principal, day: string): Promise<ReportDraftDto> {
    const date = writableDay(day);
    const row = await this.prisma.dailyReport.findUnique({ where: { userId_date: { userId: me.userId, date } }, select: { id: true } });
    const [report, tasks] = await Promise.all([row ? this.get(me, row.id) : null, this.tasksFor(this.prisma, me.userId, date)]);
    return { date, report, tasks };
  }

  /** Sends a report, or sends it again after a change. */
  async submit(me: Principal, dto: SubmitReportDto): Promise<ReportDto> {
    const date = writableDay(dto.date);
    const text = { summary: dto.summary, deliverables: dto.deliverables ?? '', blockers: dto.blockers ?? '', plans: dto.plans };
    const id = await this.prisma.$transaction(async (tx) => {
      const key = { userId_date: { userId: me.userId, date } };
      const found = await tx.dailyReport.findUnique({ where: key, select: { id: true } });
      if (found) {
        await this.lock(tx, found.id);
        const { status } = await tx.dailyReport.findUniqueOrThrow({ where: key });
        if (status === 'APPROVED') throw conflict('REPORT_APPROVED', 'This report has been approved and can no longer be changed.');
        await tx.dailyReportTask.deleteMany({ where: { reportId: found.id } });
      }
      const report = found
        ? await tx.dailyReport.update({
            where: key,
            data: { ...text, status: 'SUBMITTED', submittedAt: new Date(), reviewerId: null, reviewedAt: null },
          })
        : await tx.dailyReport.create({ data: { ...text, userId: me.userId, date } });
      const tasks = (await this.tasksFor(tx, me.userId, date)).filter((t) => !dto.leaveOutTaskIds?.includes(t.taskId));
      await tx.dailyReportTask.createMany({ data: tasks.map((t, position) => ({ ...t, position, reportId: report.id })) });
      if (dto.fileIds) {
        const kept = await tx.storedFile.findMany({ where: { reportId: report.id, id: { in: dto.fileIds } }, select: { id: true } });
        const ids = kept.map((f) => f.id);
        await this.files.release(tx, { reportId: report.id, id: { notIn: ids } });
        await this.files.attach(tx, me, dto.fileIds.filter((id) => !ids.includes(id)), { reportId: report.id });
      }
      const again = found ? ' again' : '';
      await this.notifier.tell(tx, await this.managerOf(tx, me.userId), about(me, report, (who) => `${who} sent a daily report${again}`));
      return report.id;
    });
    return this.get(me, id);
  }

  async get(me: Principal, id: string): Promise<ReportDto> {
    const r = await this.prisma.dailyReport.findFirst({
      where: { id, OR: [{ userId: me.userId }, { user: overseen(me) }] },
      include: reportInclude,
    });
    if (!r) throw notFound('That report');
    const own = r.userId === me.userId;
    const [direct, open] = await Promise.all([
      this.prisma.employeeProfile.count({ where: { userId: r.userId, managerId: me.userId } }),
      this.prisma.task.findMany({
        where: { id: { in: r.tasks.flatMap((t) => t.taskId ?? []) }, project: visibleProjects(me) },
        select: { id: true },
      }),
    ]);
    const openable = new Set(open.map((t) => t.id));
    const canOpen = (id: string | null) => id !== null && openable.has(id);
    // The author chose to tell their manager. Anyone else sees only tasks they could open anyway.
    const shown = r.tasks.filter((t) => own || direct || canOpen(t.taskId));
    return {
      ...toSummary(r),
      author: toPersonRef(r.user)!,
      summary: r.summary,
      deliverables: r.deliverables,
      blockers: r.blockers,
      plans: r.plans,
      tasks: shown.map(({ taskId, group, ref, title, projectName }) => ({ taskId: canOpen(taskId) ? taskId : null, group, ref, title, projectName })),
      hiddenTasks: r.tasks.length - shown.length,
      comments: r.comments.map((c) => ({ id: c.id, author: toPersonRef(c.author), body: c.body, createdAt: c.createdAt })),
      files: r.files.map(toFile),
      reviewer: toPersonRef(r.reviewer),
      reviewedAt: r.reviewedAt,
      canEdit: own && r.status !== 'APPROVED' && r.date >= addDays(today(), -DAYS_BACK),
      canReview: !own && r.status === 'SUBMITTED',
    };
  }

  async review(me: Principal, id: string, dto: ReviewReportDto): Promise<ReportDto> {
    await this.prisma.$transaction(async (tx) => {
      const report = await this.open(tx, me, id);
      if (report.userId === me.userId) throw forbidden('You cannot review your own report.', 'OWN_REPORT');
      if (report.submittedAt.getTime() !== new Date(dto.submittedAt).getTime()) {
        throw conflict('REPORT_CHANGED', 'The report was sent again after you opened it. Read the new version first.');
      }
      if (report.status !== 'SUBMITTED') throw conflict('ALREADY_REVIEWED', 'This report has already been reviewed.');
      await tx.dailyReport.update({ where: { id }, data: { status: dto.decision, reviewerId: me.userId, reviewedAt: new Date() } });
      if (dto.comment) await tx.dailyReportComment.create({ data: { reportId: id, authorId: me.userId, body: dto.comment } });
      const verdict = dto.decision === 'APPROVED' ? 'approved' : 'asked for changes to';
      await this.notifier.tell(tx, [report.userId], about(me, report, (who) => `${who} ${verdict} your daily report`));
      await this.audit.record(tx, {
        action: 'report.reviewed',
        resourceType: 'daily_report',
        resourceId: id,
        organisationId: report.user.memberships[0]?.organisation.id,
        metadata: { userId: report.userId, date: report.date.toISOString().slice(0, 10), decision: dto.decision },
      });
    });
    return this.get(me, id);
  }

  async comment(me: Principal, id: string, body: string): Promise<ReportDto> {
    await this.prisma.$transaction(async (tx) => {
      const report = await this.open(tx, me, id);
      await tx.dailyReportComment.create({ data: { reportId: id, authorId: me.userId, body } });
      const own = report.userId === me.userId;
      await this.notifier.tell(
        tx,
        own ? [...(await this.managerOf(tx, me.userId)), report.reviewerId] : [report.userId],
        about(me, report, (who) => `${who} commented on ${own ? 'a' : 'your'} daily report`),
      );
    });
    return this.get(me, id);
  }

  /** The figures for one day across everyone the caller oversees. */
  async day(me: Principal, q: OverseenDayQuery): Promise<ReportDayDto> {
    const date = new Date(q.date);
    const rows = await this.prisma.user.findMany({
      where: await this.counted(me, date, q.organisationId),
      select: {
        ...personRefSelect.select,
        memberships: primary,
        dailyReports: { where: { date }, select: { id: true, status: true, blockers: true } },
      },
      orderBy: [{ profile: { lastName: 'asc' } }, { profile: { firstName: 'asc' } }, { id: 'asc' }],
    });
    const count = (people: typeof rows): ReportCountsDto => {
      const reports = people.flatMap((p) => p.dailyReports);
      const having = (status: string) => reports.filter((r) => r.status === status).length;
      return {
        people: people.length,
        sent: reports.length,
        waiting: having('SUBMITTED'),
        changesRequested: having('CHANGES_REQUESTED'),
        approved: having('APPROVED'),
        missing: people.length - reports.length,
        blocked: reports.filter((r) => r.blockers).length,
      };
    };
    const organisations = new Map(rows.flatMap((p) => p.memberships.map((m) => [m.organisation.id, m.organisation] as const)));
    return {
      date,
      ...count(rows),
      byOrganisation: [...organisations.values()]
        .map((o) => ({ ...o, ...count(rows.filter((p) => p.memberships[0]?.organisation.id === o.id)) }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      blockers: rows
        .flatMap((p) =>
          p.dailyReports
            .filter((r) => r.blockers)
            .map((r) => ({
              reportId: r.id,
              author: toPersonRef(p)!,
              organisationName: p.memberships[0]?.organisation.name ?? '',
              text: r.blockers,
            })),
        )
        .slice(0, 100),
    };
  }

  async people(me: Principal, q: OverseenPeopleQuery): Promise<PersonDayPageDto> {
    const date = new Date(q.date);
    const STATE: Record<ReportState, Prisma.UserWhereInput> = {
      WAITING: { dailyReports: { some: { date, status: 'SUBMITTED' } } },
      CHANGES_REQUESTED: { dailyReports: { some: { date, status: 'CHANGES_REQUESTED' } } },
      APPROVED: { dailyReports: { some: { date, status: 'APPROVED' } } },
      MISSING: { dailyReports: { none: { date } } },
      BLOCKED: { dailyReports: { some: { date, blockers: { not: '' } } } },
    };
    const words = q.search?.trim().split(/\s+/).filter(Boolean) ?? [];
    const where: Prisma.UserWhereInput = {
      AND: [
        await this.counted(me, date, q.organisationId),
        q.state ? STATE[q.state] : {},
        ...words.map((contains) => ({
          profile: { OR: [{ firstName: { contains, mode: 'insensitive' as const } }, { lastName: { contains, mode: 'insensitive' as const } }] },
        })),
      ],
    };
    const [total, rows] = await Promise.all([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        select: { ...personRefSelect.select, memberships: primary, dailyReports: { where: { date } } },
        orderBy: [{ profile: { lastName: 'asc' } }, { profile: { firstName: 'asc' } }, { id: 'asc' }],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
    ]);
    return {
      items: rows.map((p) => ({
        person: toPersonRef(p)!,
        organisationName: p.memberships[0]?.organisation.name ?? null,
        report: p.dailyReports[0] ? toSummary(p.dailyReports[0]) : null,
      })),
      total,
      page: q.page,
      pageSize: q.pageSize,
    };
  }

  /** The people the day's figures and list are about. */
  private async counted(me: Principal, date: Date, organisationId?: string): Promise<Prisma.UserWhereInput> {
    const holiday = (await holidaysIn(this.prisma, date, date)).size > 0;
    return {
      AND: [
        overseen(me),
        { profile: { isNot: null } },
        { OR: [{ dailyReports: { some: { date } } }, expected(date, holiday)] },
        organisationId ? { memberships: { some: { isPrimary: true, organisationId } } } : {},
      ],
    };
  }

  /** What the author finished that day, and what they have in hand and ahead of them now. */
  private async tasksFor(db: Tx, userId: string, date: Date): Promise<Task[]> {
    const rows = await db.task.findMany({
      where: {
        assignees: { some: { userId } },
        project: { archivedAt: null },
        OR: [
          { status: { category: 'DONE' }, completedAt: { gte: startOf(date), lt: endOf(date) } },
          { status: { category: { in: ['ACTIVE', 'TODO'] } } },
        ],
      },
      select: {
        id: true,
        number: true,
        title: true,
        status: { select: { category: true } },
        project: { select: { key: true, name: true } },
      },
      orderBy: [{ dueDate: { sort: 'asc', nulls: 'last' } }, { priority: 'desc' }, { id: 'asc' }],
      take: 300,
    });
    const GROUP = { DONE: 'COMPLETED', ACTIVE: 'IN_PROGRESS', TODO: 'PENDING' } as const;
    const tasks = rows.map((t) => ({
      taskId: t.id,
      group: GROUP[t.status.category as keyof typeof GROUP],
      ref: `${t.project.key}-${t.number}`,
      title: t.title,
      projectName: t.project.name,
    }));
    return Object.values(GROUP).flatMap((group) => tasks.filter((t) => t.group === group));
  }

  private async managerOf(tx: Tx, userId: string) {
    const profile = await tx.employeeProfile.findUnique({ where: { userId }, select: { managerId: true } });
    return [profile?.managerId ?? null];
  }

  /** Finds a report the caller may read, holding its lock. */
  private async open(tx: Tx, me: Principal, id: string) {
    await this.lock(tx, id);
    const report = await tx.dailyReport.findFirst({
      where: { id, OR: [{ userId: me.userId }, { user: overseen(me) }] },
      include: { user: { select: { memberships: primary } } },
    });
    if (!report) throw notFound('That report');
    return report;
  }

  private lock(tx: Tx, id: string) {
    return tx.$queryRaw`SELECT 1 FROM "DailyReport" WHERE "id" = ${id}::uuid FOR UPDATE`;
  }
}

function writableDay(day: string): Date {
  const date = new Date(day);
  if (date > today() || date < addDays(today(), -DAYS_BACK)) {
    throw badRequest('DAY_CLOSED', `Reports can be written for today and the ${DAYS_BACK} days before it.`);
  }
  return date;
}

const about = (me: Principal, report: { id: string; date: Date }, title: (who: string) => string): Notice => ({
  topic: 'REPORTS',
  by: me.userId,
  title,
  detail: new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(report.date),
  link: `/reports/${report.id}`,
});

const toSummary = (r: Prisma.DailyReportGetPayload<object>): ReportSummaryDto => ({
  id: r.id,
  date: r.date,
  status: r.status,
  submittedAt: r.submittedAt,
  late: r.createdAt >= endOf(r.date),
  hasBlockers: r.blockers !== '',
});

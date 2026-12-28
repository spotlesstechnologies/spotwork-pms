import { Injectable } from '@nestjs/common';
import type { Principal } from '../access/decorators.js';
import { AuditService } from '../audit/audit.service.js';
import { addDays, today } from '../common/company-day.js';
import { badRequest, forbidden } from '../common/errors.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { visibleProjects } from '../projects/project-access.js';
import type { ExportReportDto, ForecastDto, ForecastListDto, ForecastQuery, MetricDto, MetricListDto, ReportResultDto, ReportSettingsDto } from './analytics.dto.js';
import { type ExportedFile, exportReport } from './export-report.js';
import { type Coverage, type Figures, MeasureService } from './measure.service.js';
import { type Dimension, dimensionsOf, metric, METRIC_KEYS, type MetricKey } from './metrics.js';
import { daysOf, startOfStep, stepsIn } from './periods.js';

const MOST_ROWS = 500;
const WEEKS = 8;
/** Fewer weeks with finished work than this say nothing about the pace. */
const ENOUGH_WEEKS = 3;

@Injectable()
export class AnalyticsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly measures: MeasureService,
    private readonly audit: AuditService,
  ) {}

  metrics(me: Principal): MetricListDto {
    const items = METRIC_KEYS.filter((k) => this.mayHave(me, k)).map(toMetric);
    return { items, total: items.length };
  }

  async run(me: Principal, settings: ReportSettingsDto): Promise<ReportResultDto> {
    const { metrics, by, projectId } = settings;
    const [from, to] = daysOf(settings.period, settings.from, settings.to);
    for (const key of metrics) {
      if (!this.mayHave(me, key)) throw forbidden();
      if (!dimensionsOf(key).includes(by)) throw badRequest('INVALID_DIMENSION', `"${metric(key).name}" cannot be divided that way.`);
      if (projectId && !metric(key).project) throw badRequest('INVALID_FILTER', `"${metric(key).name}" does not belong to a project.`);
    }
    const covered = new Map(await Promise.all([...new Set(metrics.map((k) => metric(k).needs))].map(async (needs) => [needs, await this.coverage(me, needs, settings)] as const)));
    const measure = (key: MetricKey, dimension: Dimension) => this.measures.measure(key, dimension, covered.get(metric(key).needs)!, from, to);
    const [columns, totals] = await Promise.all([Promise.all(metrics.map((k) => measure(k, by))), Promise.all(metrics.map((k) => measure(k, 'TOTAL')))]);
    const { rows, truncated } = await this.rows(by, columns, metrics, from, to);
    return {
      from,
      to,
      by,
      columns: metrics.map(toMetric),
      rows,
      totals: totals.map((t, i) => t.get('') ?? empty(metrics[i]!)),
      truncated,
    };
  }

  async export(me: Principal, { format, title, settings }: ExportReportDto): Promise<ExportedFile> {
    const result = await this.run(me, settings);
    const file = await exportReport(format, title, result);
    // Figures that leave the platform are out of its hands, so this is written down.
    await this.audit.record(this.prisma, {
      action: 'analytics.exported',
      resourceType: 'report',
      organisationId: settings.organisationId ?? null,
      metadata: { title, format, metrics: settings.metrics, by: settings.by, rows: result.rows.length },
    });
    return file;
  }

  async forecast(me: Principal, { organisationId }: ForecastQuery): Promise<ForecastListDto> {
    const projects = await this.prisma.project.findMany({
      where: { AND: [visibleProjects(me), { archivedAt: null, status: { in: ['PLANNING', 'ACTIVE'] } }, organisationId ? { organisation: { path: { contains: `/${organisationId}/` } } } : {}] },
      select: { id: true, key: true, name: true, dueDate: true },
      take: 200,
      orderBy: { id: 'desc' },
    });
    // Whole weeks only: this one has hardly begun on a Monday.
    const monday = startOfStep(today(), 'WEEK');
    const [from, to] = [addDays(monday, -7 * WEEKS), addDays(monday, -1)];
    const weeks = stepsIn('WEEK', from, to).map(iso);
    const items = await Promise.all(
      projects.map(async (p): Promise<ForecastDto | null> => {
        const covered: Coverage = { projectIds: [p.id], userIds: null };
        const [open, finished, added] = await Promise.all([
          this.measures.measure('OPEN_TASKS', 'TOTAL', covered, from, to),
          this.measures.measure('TASKS_FINISHED', 'WEEK', covered, from, to),
          this.measures.measure('TASKS_CREATED', 'WEEK', covered, from, to),
        ]);
        const openTasks = open.get('') ?? 0;
        if (!openTasks) return null;
        const paces = weeks.map((w) => finished.get(w) ?? 0);
        const tooLittleHistory = paces.filter(Boolean).length < ENOUGH_WEEKS;
        const end = (pace: number) => (tooLittleHistory || pace <= 0 || openTasks / pace > 260 ? null : addDays(today(), Math.ceil((openTasks / pace) * 7)));
        return {
          projectId: p.id,
          key: p.key,
          name: p.name,
          dueDate: p.dueDate,
          openTasks,
          finishedPerWeek: quantile(paces, 0.5),
          addedPerWeek: quantile(weeks.map((w) => added.get(w) ?? 0), 0.5),
          earliest: end(quantile(paces, 0.75)),
          latest: end(quantile(paces, 0.25)),
          tooLittleHistory,
        };
      }),
    );
    const known = items.filter((i) => i !== null);
    const last = (f: ForecastDto) => f.latest?.getTime() ?? f.earliest?.getTime() ?? 0;
    return { items: known.sort((a, b) => last(b) - last(a) || a.name.localeCompare(b.name)), total: known.length };
  }

  private readonly mayHave = (me: Principal, key: MetricKey) => {
    const { needs } = metric(key);
    return needs === null || me.access.hasAnywhere(needs);
  };

  /** Everything the caller may see of what they asked for. Anything else is left out, as if it did not exist. */
  private async coverage(me: Principal, needs: ReturnType<typeof metric>['needs'], { organisationId, departmentId, projectId, personId }: ReportSettingsDto): Promise<Coverage> {
    const beneath: Prisma.OrganisationWhereInput | undefined = organisationId ? { path: { contains: `/${organisationId}/` } } : undefined;
    const ids = (rows: { id: string }[]) => rows.map((r) => r.id);
    if (needs === null) {
      const projects = await this.prisma.project.findMany({
        where: { AND: [visibleProjects(me), { archivedAt: null, id: projectId ?? undefined, departmentId: departmentId ?? undefined, organisation: beneath }] },
        select: { id: true },
      });
      return { projectIds: ids(projects), userIds: personId ? [personId] : null };
    }
    const users = await this.prisma.user.findMany({
      where: {
        AND: [
          me.access.userWhere(needs, { primary: true }),
          { id: personId ?? undefined },
          beneath || departmentId ? { memberships: { some: { isPrimary: true, organisation: beneath, departmentId: departmentId ?? undefined } } } : {},
        ],
      },
      select: { id: true },
    });
    return { projectIds: [], userIds: ids(users), onlyProject: projectId ?? undefined };
  }

  private async rows(by: Dimension, columns: Figures[], metrics: MetricKey[], from: Date, to: Date) {
    const values = (key: string) => columns.map((c, i) => c.get(key) ?? empty(metrics[i]!));
    if (by === 'TOTAL') return { rows: [{ key: '', label: 'Total', values: values('') }], truncated: false };
    if (by === 'WEEK' || by === 'MONTH') return { rows: stepsIn(by, from, to).map((d) => ({ key: iso(d), label: stepName(d, by), values: values(iso(d)) })), truncated: false };
    const keys = [...new Set(columns.flatMap((c) => [...c.keys()]))];
    const names = await this.names(by, keys.filter(Boolean));
    const all = keys
      .map((key) => ({ key, label: names.get(key) ?? (key ? 'Not available' : by === 'PROJECT' ? 'No project' : 'No department'), values: values(key) }))
      .sort((a, b) => (b.values[0] ?? -1) - (a.values[0] ?? -1) || a.label.localeCompare(b.label));
    return { rows: all.slice(0, MOST_ROWS), truncated: all.length > MOST_ROWS };
  }

  private async names(by: Exclude<Dimension, 'TOTAL' | 'WEEK' | 'MONTH'>, keys: string[]): Promise<Map<string, string>> {
    const where = { id: { in: keys } };
    switch (by) {
      case 'ORGANISATION':
        return new Map((await this.prisma.organisation.findMany({ where, select: { id: true, name: true } })).map((o) => [o.id, o.name]));
      case 'DEPARTMENT':
        return new Map((await this.prisma.department.findMany({ where, select: { id: true, name: true, organisation: { select: { name: true } } } })).map((d) => [d.id, `${d.name}, ${d.organisation.name}`]));
      case 'PROJECT':
        return new Map((await this.prisma.project.findMany({ where, select: { id: true, key: true, name: true } })).map((p) => [p.id, `${p.name} (${p.key})`]));
      case 'PERSON':
        return new Map((await this.prisma.employeeProfile.findMany({ where: { userId: { in: keys } }, select: { userId: true, firstName: true, lastName: true } })).map((p) => [p.userId, `${p.firstName} ${p.lastName}`]));
    }
  }
}

const toMetric = (key: MetricKey): MetricDto => {
  const { name, about, unit } = metric(key);
  return { key, name, about, unit, by: dimensionsOf(key) };
};
/** Nothing counted is none. A share or a middle value of nothing is unknown. */
const empty = (key: MetricKey) => (metric(key).unit === 'COUNT' || metric(key).unit === 'HOURS' || key === 'LEAVE_DAYS' ? 0 : null);
const iso = (d: Date) => d.toISOString().slice(0, 10);
const stepName = (d: Date, by: 'WEEK' | 'MONTH') =>
  by === 'WEEK'
    ? `Week of ${new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(d)}`
    : new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(d);

export function quantile(values: number[], share: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  const at = (sorted.length - 1) * share;
  const low = sorted[Math.floor(at)] ?? 0;
  return Math.round((low + ((sorted[Math.ceil(at)] ?? low) - low) * (at % 1)) * 10) / 10;
}

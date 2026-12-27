import { Injectable } from '@nestjs/common';
import type { Principal } from '../access/decorators.js';
import { addDays, endOf, startOf, today } from '../common/company-day.js';
import { notFound } from '../common/errors.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { visibleProjects } from './project-access.js';
import { ProjectsService } from './projects.service.js';
import { cardInclude, toCard } from './tasks.service.js';
import type { PortfolioTimelineDto, ProjectTimelineDto, TimelineMilestoneDto, TrendsDto, TrendWeekDto } from './timeline.dto.js';
import { openTask } from './workflow.js';

const MAX_TASKS = 1000;
const MAX_PROJECTS = 200;
const WEEKS = 12;

/** Work laid out in time: one project's tasks, several projects, and the weeks behind us. */
@Injectable()
export class TimelineService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly projects: ProjectsService,
  ) {}

  async project(me: Principal, projectId: string): Promise<ProjectTimelineDto> {
    const project = await this.prisma.project.findFirst({
      where: { AND: [{ id: projectId }, visibleProjects(me)] },
      include: { milestones: { orderBy: [{ dueDate: 'asc' }, { name: 'asc' }] }, sprints: { orderBy: { startDate: 'asc' } } },
    });
    if (!project) throw notFound('That project');
    const rows = await this.prisma.task.findMany({
      where: {
        projectId,
        OR: [
          openTask,
          {
            status: { category: 'DONE' },
            completedAt: { gte: startOf(addDays(today(), -90)) },
            OR: [{ startDate: { not: null } }, { dueDate: { not: null } }],
          },
        ],
      },
      include: cardInclude,
      orderBy: { number: 'asc' },
      take: MAX_TASKS + 1,
    });
    return {
      tasks: rows.slice(0, MAX_TASKS).map((t) => ({ ...toCard(t), startDate: t.startDate, blockedByIds: t.blockedBy.map((d) => d.blocker.id) })),
      milestones: project.milestones.map(toMilestone),
      sprints: project.sprints.map(({ id, name, startDate, endDate }) => ({ id, name, startDate, endDate })),
      truncated: rows.length > MAX_TASKS,
    };
  }

  async portfolio(me: Principal, organisationId?: string): Promise<PortfolioTimelineDto> {
    const { rows, total } = await this.projects.open(me, organisationId, MAX_PROJECTS);
    const milestones = await this.prisma.milestone.findMany({
      where: { projectId: { in: rows.map((p) => p.id) } },
      orderBy: [{ dueDate: 'asc' }, { name: 'asc' }],
    });
    return { items: rows.map((p) => ({ ...p, milestones: milestones.filter((m) => m.projectId === p.id).map(toMilestone) })), total };
  }

  /** Counts tasks as they stand now: one reopened today was never finished, and so was open all along. */
  async trends(me: Principal, organisationId?: string): Promise<TrendsDto> {
    const day = today();
    const monday = addDays(day, -((day.getUTCDay() + 6) % 7));
    const tasks: Prisma.TaskWhereInput = { project: { AND: [visibleProjects(me), { organisationId, archivedAt: null }] } };
    const weeks = Array.from({ length: WEEKS }, (_, i): TrendWeekDto => {
      const start = addDays(monday, (i + 1 - WEEKS) * 7);
      return { start, end: i === WEEKS - 1 ? day : addDays(start, 6), created: 0, finished: 0, open: 0 };
    });
    const first = startOf(weeks[0]!.start);
    const [before, rows] = await Promise.all([
      this.prisma.task.count({ where: { AND: [tasks, { createdAt: { lt: first } }, { OR: [{ completedAt: null }, { completedAt: { gte: first } }] }] } }),
      this.prisma.task.findMany({
        where: { AND: [tasks, { OR: [{ createdAt: { gte: first } }, { completedAt: { gte: first } }] }] },
        select: { createdAt: true, completedAt: true, status: { select: { category: true } } },
      }),
    ]);
    let open = before;
    for (const week of weeks) {
      const inside = (at: Date | null) => at !== null && at >= startOf(week.start) && at < endOf(week.end);
      const created = rows.filter((t) => inside(t.createdAt)).length;
      const closed = rows.filter((t) => inside(t.completedAt));
      open += created - closed.length;
      Object.assign(week, { created, finished: closed.filter((t) => t.status.category === 'DONE').length, open });
    }
    return { weeks };
  }
}

const toMilestone = (m: { id: string; name: string; dueDate: Date; completedAt: Date | null }): TimelineMilestoneDto => ({
  id: m.id,
  name: m.name,
  dueDate: m.dueDate,
  completed: m.completedAt !== null,
  overdue: !m.completedAt && m.dueDate < today(),
});

import { Injectable } from '@nestjs/common';
import type { Principal } from '../access/decorators.js';
import { addDays, today } from '../common/company-day.js';
import { notFound } from '../common/errors.js';
import type { PageQuery } from '../common/pagination.dto.js';
import { personRefSelect, toPersonRef } from '../common/person.dto.js';
import type { Prisma } from '../generated/prisma/client.js';
import { NotifierService } from '../notifications/notifier.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { PlanChange } from './plan-change.js';
import { visibleProjects } from './project-access.js';
import type { PostUpdateDto, ProjectUpdateDto, ProjectUpdatePageDto, WorkloadDto, WorkloadListDto, WorkloadQuery } from './updates.dto.js';
import { openTask } from './workflow.js';

const include = { author: personRefSelect } satisfies Prisma.ProjectUpdateInclude;
const WORDS = { ON_TRACK: 'on track', AT_RISK: 'at risk', OFF_TRACK: 'off track' } as const;

/** How projects stand, in the words of their managers, and how the work is shared out. */
@Injectable()
export class UpdatesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly plan: PlanChange,
    private readonly notifier: NotifierService,
  ) {}

  async list(me: Principal, projectId: string, { page, pageSize }: PageQuery): Promise<ProjectUpdatePageDto> {
    if (!(await this.prisma.project.count({ where: { AND: [{ id: projectId }, visibleProjects(me)] } }))) throw notFound('That project');
    const [rows, total] = await Promise.all([
      this.prisma.projectUpdate.findMany({ where: { projectId }, include, orderBy: { id: 'desc' }, skip: (page - 1) * pageSize, take: pageSize }),
      this.prisma.projectUpdate.count({ where: { projectId } }),
    ]);
    return { items: rows.map(toUpdate), total, page, pageSize };
  }

  async post(me: Principal, projectId: string, { health, body }: PostUpdateDto): Promise<ProjectUpdateDto> {
    let id = '';
    await this.plan.run(me, projectId, 'project.status_reported', async (tx) => {
      const update = await tx.projectUpdate.create({ data: { projectId, authorId: me.userId, health, body } });
      id = update.id;
      const project = await tx.project.update({ where: { id: projectId }, data: { health }, select: { name: true, members: { select: { userId: true } } } });
      await this.notifier.tell(tx, project.members.map((m) => m.userId), {
        topic: 'TASKS',
        by: me.userId,
        title: (who) => `${who} says ${project.name} is ${WORDS[health]}`,
        detail: body.length > 140 ? `${body.slice(0, 139)}…` : body,
        link: `/projects/${projectId}?view=overview`,
      });
      return { health };
    });
    return toUpdate(await this.prisma.projectUpdate.findUniqueOrThrow({ where: { id }, include }));
  }

  /** Counts tasks the caller can already open one by one. It says how work is shared out, not how well anyone works. */
  async workload(me: Principal, { organisationId, projectId }: WorkloadQuery): Promise<WorkloadListDto> {
    const project: Prisma.ProjectWhereInput = { AND: [visibleProjects(me), { organisationId, id: projectId, archivedAt: null, status: { in: ['PLANNING', 'ACTIVE', 'ON_HOLD'] } }] };
    const [members, tasks] = await Promise.all([
      this.prisma.projectMember.findMany({ where: { project, role: { not: 'VIEWER' }, user: { status: 'ACTIVE' } }, select: { userId: true, user: personRefSelect } }),
      this.prisma.task.findMany({
        where: { project, ...openTask, assignees: { some: {} } },
        select: { dueDate: true, estimateHours: true, assignees: { select: { userId: true } } },
      }),
    ]);
    const now = today();
    const week = addDays(now, 6);
    const people = new Map<string, WorkloadDto>();
    for (const m of members) {
      const known = people.get(m.userId);
      const person = known ? null : toPersonRef(m.user);
      if (known) known.projects++;
      else if (person) people.set(m.userId, { person, openTasks: 0, overdueTasks: 0, dueThisWeek: 0, hours: 0, withoutEstimate: 0, projects: 1 });
    }
    for (const t of tasks) {
      for (const { userId } of t.assignees) {
        const load = people.get(userId);
        if (!load) continue;
        load.openTasks++;
        if (t.dueDate && t.dueDate < now) load.overdueTasks++;
        else if (t.dueDate && t.dueDate <= week) load.dueThisWeek++;
        if (t.estimateHours) load.hours += t.estimateHours.toNumber() / t.assignees.length;
        else load.withoutEstimate++;
      }
    }
    const items = [...people.values()]
      .map((l) => ({ ...l, hours: Math.round(l.hours * 10) / 10 }))
      .sort((a, b) => b.hours - a.hours || b.openTasks - a.openTasks || a.person.firstName.localeCompare(b.person.firstName));
    return { items, total: items.length };
  }
}

const toUpdate = (u: Prisma.ProjectUpdateGetPayload<{ include: typeof include }>): ProjectUpdateDto => ({
  id: u.id,
  author: toPersonRef(u.author),
  health: u.health,
  body: u.body,
  createdAt: u.createdAt,
});

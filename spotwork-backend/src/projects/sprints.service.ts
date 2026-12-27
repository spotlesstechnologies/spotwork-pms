import { Injectable } from '@nestjs/common';
import type { Principal } from '../access/decorators.js';
import { addDays, DAY, today } from '../common/company-day.js';
import { badRequest, conflict, notFound } from '../common/errors.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';
import { PlanChange } from './plan-change.js';
import { visibleProjects } from './project-access.js';
import { sprintState } from './projects.service.js';
import { type Measure, measure, NOTHING, recordSprintDay, runningSprint } from './sprint-days.js';
import type { BacklogDto, CreateSprintDto, SprintDayDto, SprintDto, SprintListDto, SprintReportDto, UpdateSprintDto } from './sprints.dto.js';
import { cardInclude, toCard } from './tasks.service.js';
import { CLOSED, openTask } from './workflow.js';

const MAX_DAYS = 56;
/** A sprint nobody completes stops adding to its chart after this. */
const MAX_CHART_DAYS = 120;

const withDays = { days: { orderBy: { date: 'asc' } } } satisfies Prisma.SprintInclude;
type Sprint = Prisma.SprintGetPayload<{ include: typeof withDays }>;
const ORDER = { ACTIVE: 0, PLANNED: 1, COMPLETED: 2 };

/** Sprints and the backlog. Reading them comes with the project; `TasksService.plan` moves tasks between them. */
@Injectable()
export class SprintsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly plan: PlanChange,
  ) {}

  async backlog(me: Principal, projectId: string): Promise<BacklogDto> {
    const project = await this.prisma.project.findFirst({
      where: { AND: [{ id: projectId }, visibleProjects(me)] },
      include: { sprints: { include: withDays } },
    });
    if (!project) throw notFound('That project');
    const [now, tasks] = await Promise.all([
      measure(this.prisma, project.sprints.filter((s) => !s.completedAt).map((s) => s.id)),
      this.prisma.task.findMany({
        where: { projectId, parentId: null, OR: [{ sprintId: null, ...openTask }, { sprintId: { not: null }, sprint: { completedAt: null } }] },
        include: cardInclude,
        orderBy: [{ rank: 'asc' }, { id: 'asc' }],
      }),
    ]);
    const sprints = project.sprints
      .map((s) => toSprint(s, now.get(s.id)))
      .sort(
        (a, b) =>
          ORDER[a.state] - ORDER[b.state] ||
          (b.completedAt?.getTime() ?? 0) - (a.completedAt?.getTime() ?? 0) ||
          a.startDate.getTime() - b.startDate.getTime(),
      );
    const recent = sprints.filter((s) => s.state === 'COMPLETED').slice(0, 3);
    return {
      sprints,
      tasks: tasks.map(toCard),
      averagePoints: recent.length ? Math.round(recent.reduce((n, s) => n + s.donePoints, 0) / recent.length) : null,
    };
  }

  /** Running and planned, in every open project the caller can see. */
  async current(me: Principal, organisationId?: string): Promise<SprintListDto> {
    const rows = await this.prisma.sprint.findMany({
      where: { completedAt: null, project: { AND: [visibleProjects(me), { organisationId, archivedAt: null }] } },
      include: { ...withDays, project: { select: { id: true, key: true, name: true, organisation: { select: { colour: true } } } } },
      orderBy: [{ startDate: 'asc' }, { id: 'asc' }],
    });
    const now = await measure(this.prisma, rows.map((s) => s.id));
    const items = rows
      .map(({ project: { organisation, ...project }, ...s }) => ({ ...toSprint(s, now.get(s.id)), project: { ...project, colour: organisation.colour } }))
      .sort((a, b) => ORDER[a.state] - ORDER[b.state]);
    return { items, total: items.length };
  }

  async get(me: Principal, projectId: string, id: string): Promise<SprintReportDto> {
    const sprint = await this.prisma.sprint.findFirst({
      where: { id, projectId, project: visibleProjects(me) },
      include: { ...withDays, tasks: { include: cardInclude, orderBy: [{ rank: 'asc' }, { id: 'asc' }] } },
    });
    if (!sprint) throw notFound('That sprint');
    const now = (await measure(this.prisma, [id])).get(id);
    return { ...toSprint(sprint, now), days: everyDay(sprint), tasks: sprint.tasks.map(toCard) };
  }

  async create(me: Principal, projectId: string, dto: CreateSprintDto): Promise<void> {
    const dates = { startDate: new Date(dto.startDate), endDate: new Date(dto.endDate) };
    assertLength(dates);
    await this.plan.run(me, projectId, 'project.sprint_created', async (tx) => {
      await this.plan.assertFree(tx.sprint, projectId, dto.name);
      await tx.sprint.create({ data: { ...dto, ...dates, projectId } });
      return { name: dto.name, startDate: dto.startDate, endDate: dto.endDate };
    });
  }

  async update(me: Principal, projectId: string, id: string, dto: UpdateSprintDto): Promise<void> {
    await this.plan.run(me, projectId, 'project.sprint_updated', async (tx) => {
      const sprint = await this.find(tx, projectId, id);
      if (sprint.completedAt) throw completed();
      const dates = {
        startDate: dto.startDate ? new Date(dto.startDate) : sprint.startDate,
        endDate: dto.endDate ? new Date(dto.endDate) : sprint.endDate,
      };
      if (sprint.startedAt && dates.startDate.getTime() !== sprint.startDate.getTime()) {
        throw conflict('SPRINT_STARTED', 'This sprint has started, so its first day can no longer change.');
      }
      assertLength(dates);
      if (dto.name) await this.plan.assertFree(tx.sprint, projectId, dto.name, id);
      await tx.sprint.update({ where: { id }, data: { ...dto, ...dates } });
      const { goal, ...changes } = dto;
      return { name: sprint.name, changes: { ...changes, ...(goal === undefined ? {} : { goal: 'changed' }) } };
    });
  }

  /** Begins today, whatever was planned. */
  async start(me: Principal, projectId: string, id: string): Promise<void> {
    await this.plan.run(me, projectId, 'project.sprint_started', async (tx) => {
      const sprint = await this.find(tx, projectId, id);
      if (sprint.completedAt) throw completed();
      if (sprint.startedAt) throw conflict('SPRINT_STARTED', 'This sprint has already started.');
      if (await tx.sprint.count({ where: { projectId, ...runningSprint } })) {
        throw conflict('SPRINT_RUNNING', 'Complete the sprint that is running first.');
      }
      const startDate = today();
      if (sprint.endDate < startDate) throw conflict('SPRINT_DATES', 'Its last day has passed. Change its dates first.');
      assertLength({ startDate, endDate: sprint.endDate });
      // Work finished beforehand is not this sprint's achievement.
      await this.release(tx, me, sprint, null, { status: { category: { in: CLOSED } } });
      const { totalPoints, totalTasks } = (await measure(tx, [id])).get(id) ?? NOTHING;
      if (!totalTasks) throw conflict('EMPTY_SPRINT', 'Put the tasks you plan to finish in this sprint first.');
      await tx.sprint.update({
        where: { id },
        data: { startDate, startedAt: new Date(), committedPoints: totalPoints, committedTasks: totalTasks },
      });
      await recordSprintDay(tx, projectId);
      return { name: sprint.name, committedPoints: totalPoints, committedTasks: totalTasks };
    });
  }

  async complete(me: Principal, projectId: string, id: string, moveToSprintId: string | null = null): Promise<void> {
    await this.plan.run(me, projectId, 'project.sprint_completed', async (tx) => {
      const sprint = await this.find(tx, projectId, id);
      if (sprint.completedAt) throw completed();
      if (!sprint.startedAt) throw conflict('SPRINT_NOT_STARTED', 'This sprint has not started.');
      const target = moveToSprintId ? await tx.sprint.findFirst({ where: { id: moveToSprintId, projectId, startedAt: null } }) : null;
      if (moveToSprintId && !target) {
        throw badRequest('INVALID_SPRINT', 'Unfinished tasks can go to the backlog or a planned sprint of this project.');
      }
      // The last day is noted while the unfinished tasks still count.
      await recordSprintDay(tx, projectId);
      const { donePoints, doneTasks } = (await measure(tx, [id])).get(id) ?? NOTHING;
      const unfinished = await this.release(tx, me, sprint, target, openTask);
      await tx.sprint.update({ where: { id }, data: { completedAt: new Date() } });
      return { name: sprint.name, donePoints, doneTasks, unfinished, movedTo: target?.name ?? 'backlog' };
    });
  }

  /** Only before it starts. Its tasks return to the backlog. */
  async remove(me: Principal, projectId: string, id: string): Promise<void> {
    await this.plan.run(me, projectId, 'project.sprint_deleted', async (tx) => {
      const sprint = await this.find(tx, projectId, id);
      if (sprint.startedAt) throw conflict('SPRINT_STARTED', 'A sprint that has started is part of the record and cannot be deleted.');
      const tasks = await this.release(tx, me, sprint, null, {});
      await tx.sprint.delete({ where: { id } });
      return { name: sprint.name, tasks };
    });
  }

  private async find(tx: Tx, projectId: string, id: string) {
    const sprint = await tx.sprint.findFirst({ where: { id, projectId } });
    if (!sprint) throw notFound('That sprint');
    return sprint;
  }

  /** Moves tasks out of a sprint to the top of another, or of the backlog, keeping their order. */
  private async release(
    tx: Tx,
    me: Principal,
    from: { id: string; name: string; projectId: string },
    to: { id: string; name: string } | null,
    which: Prisma.TaskWhereInput,
  ) {
    const tasks = await tx.task.findMany({
      where: { ...which, sprintId: from.id },
      orderBy: [{ rank: 'asc' }, { id: 'asc' }],
      select: { id: true },
    });
    if (!tasks.length) return 0;
    const ids = tasks.map((t) => t.id);
    const sprintId = to?.id ?? null;
    const { _min } = await tx.task.aggregate({ where: { projectId: from.projectId, parentId: null, sprintId }, _min: { rank: true } });
    const above = (_min.rank ?? 1) - ids.length - 1;
    await tx.$executeRaw`
      UPDATE "Task" t SET "sprintId" = ${sprintId}::uuid, "rank" = ${above}::int + v.ord
      FROM unnest(${ids}::uuid[]) WITH ORDINALITY AS v(id, ord)
      WHERE t."id" = v.id`;
    await tx.taskActivity.createMany({
      data: ids.map((taskId) => ({ taskId, actorId: me.userId, field: 'sprint', from: from.name, to: to?.name ?? null })),
    });
    return ids.length;
  }
}

const completed = () => conflict('SPRINT_COMPLETED', 'This sprint is completed and can no longer change.');

function assertLength({ startDate, endDate }: { startDate: Date; endDate: Date }) {
  if (startDate > endDate) throw badRequest('INVALID_DATES', 'The last day is before the first.');
  if (addDays(startDate, MAX_DAYS) <= endDate) throw badRequest('INVALID_DATES', 'A sprint can last up to eight weeks.');
}

function toSprint(s: Sprint, now = NOTHING): SprintDto {
  const { totalPoints, donePoints, totalTasks, doneTasks }: Measure = (s.completedAt && s.days.at(-1)) || now;
  return {
    id: s.id,
    name: s.name,
    goal: s.goal,
    state: sprintState(s),
    startDate: s.startDate,
    endDate: s.endDate,
    completedAt: s.completedAt,
    committedPoints: s.committedPoints,
    committedTasks: s.committedTasks,
    totalPoints,
    donePoints,
    totalTasks,
    doneTasks,
    unestimatedTasks: s.completedAt ? 0 : now.unestimatedTasks,
  };
}

/** Fills the days on which nothing changed. */
function everyDay({ days, completedAt }: Sprint): SprintDayDto[] {
  const [first, last] = [days[0], days.at(-1)];
  if (!first || !last) return [];
  const until = completedAt ? last.date : today();
  const length = Math.min(Math.round((until.getTime() - first.date.getTime()) / DAY) + 1, MAX_CHART_DAYS);
  let row = first;
  return Array.from({ length }, (_, i) => {
    const date = addDays(first.date, i);
    row = days.find((d) => d.date.getTime() === date.getTime()) ?? row;
    const { totalPoints, donePoints, totalTasks, doneTasks } = row;
    return { date, totalPoints, donePoints, totalTasks, doneTasks };
  });
}

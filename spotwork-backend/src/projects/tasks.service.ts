import { Injectable } from '@nestjs/common';
import { isUUID } from 'class-validator';
import { AccessService } from '../access/access.service.js';
import type { Principal } from '../access/decorators.js';
import { addDays, DAY, today } from '../common/company-day.js';
import { AppError, badRequest, conflict, forbidden, notFound } from '../common/errors.js';
import { personRefSelect, toPersonRef } from '../common/person.dto.js';
import { filesInclude, toFile } from '../files/files.dto.js';
import type { Prisma, StatusCategory } from '../generated/prisma/client.js';
import { type Notice, NotifierService } from '../notifications/notifier.service.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';
import { lockProject, rightsInclude, rightsOn, tasksOfDepartment, visibleProjects } from './project-access.js';
import { assertDates, toDate } from './projects.service.js';
import type { AddCommentDto, BulkResultDto, BulkTasksDto, CopyTaskDto, CreateTaskDto, MoveTaskDto, PlanTaskDto, TaskCardDto, TaskDto, TaskDue, TaskLinkDto, TaskPageDto, TaskQuery, TaskSummaryDto, TaskSummaryQuery, UpdateTaskDto, WorkActivityPageDto, WorkActivityQuery } from './tasks.dto.js';
import { followersOf } from './task-audience.js';
import { recordSprintDay } from './sprint-days.js';
import { CLOSED, isClosed, openTask, overdueTask, TASK_GROUPS, type TaskGroup } from './workflow.js';

const status = { select: { id: true, name: true, category: true } } as const;
const named = { select: { id: true, name: true } } as const;
const link = { id: true, number: true, title: true, status } as const;
/** Everything a task card shows. Use with `toCard`. */
export const cardInclude = {
  status,
  project: { select: { id: true, key: true, name: true, organisation: { select: { colour: true } } } },
  parent: { select: { number: true, sprint: named, epic: named, release: named } },
  sprint: named,
  epic: named,
  release: named,
  assignees: { select: { member: { select: { user: personRefSelect } } } },
  milestone: named,
  labels: { select: { label: { select: { id: true, name: true, colour: true } } }, orderBy: { label: { name: 'asc' } } },
  subtasks: { select: link, orderBy: { number: 'asc' } },
  blockedBy: { select: { blocker: { select: link } } },
  checklist: { select: { doneAt: true } },
  _count: { select: { comments: true } },
} satisfies Prisma.TaskInclude;
type Card = Prisma.TaskGetPayload<{ include: typeof cardInclude }>;

const keptTask: Prisma.TaskWhereInput = { status: { category: { not: 'CANCELLED' } } };
/** Small corrections stay in the task's own history. */
const NOTEWORTHY = ['created', 'recurring', 'status', 'assignees', 'dueDate', 'priority', 'milestone', 'sprint', 'release', 'file', 'blockedBy'];

const DUE: Record<TaskDue, () => Prisma.TaskWhereInput> = {
  NEXT_7_DAYS: () => ({ dueDate: { gte: today(), lte: addDays(today(), 7) } }),
  LAST_7_DAYS: () => ({ dueDate: { gte: addDays(today(), -7), lte: today() } }),
  OVERDUE: overdueTask,
};
/** Shared by the lists and the figures, so that they agree. */
const narrowed = (me: Principal, q: { departmentId?: string; due?: TaskDue }): Prisma.TaskWhereInput[] => [
  q.departmentId ? tasksOfDepartment(me, q.departmentId) : {},
  q.due ? DUE[q.due]() : {},
];

const STATE: Record<NonNullable<TaskQuery['state']>, () => Prisma.TaskWhereInput> = {
  OPEN: () => openTask,
  OVERDUE: overdueTask,
  UNASSIGNED: () => ({ ...openTask, assignees: { none: {} } }),
  CLOSED: () => ({ status: { category: { in: CLOSED } } }),
  DUE_TODAY: () => ({ ...openTask, dueDate: today() }),
  UPCOMING: () => ({ ...openTask, dueDate: { gt: today(), lte: addDays(today(), 7) } }),
  KEPT: () => keptTask,
  COMPLETED: () => TASK_GROUPS.COMPLETED,
  IN_PROGRESS: () => TASK_GROUPS.IN_PROGRESS,
  PENDING: () => TASK_GROUPS.PENDING,
  BLOCKED: () => TASK_GROUPS.BLOCKED,
};

const SORT: Record<NonNullable<TaskQuery['sort']>, Prisma.TaskOrderByWithRelationInput[]> = {
  DUE: [{ dueDate: { sort: 'asc', nulls: 'last' } }, { priority: 'desc' }],
  PRIORITY: [{ priority: 'desc' }, { dueDate: { sort: 'asc', nulls: 'last' } }],
  NEWEST: [{ createdAt: 'desc' }],
  TITLE: [{ title: 'asc' }],
};
const GROUP: Record<NonNullable<TaskQuery['group']>, Prisma.TaskOrderByWithRelationInput[]> = {
  PROJECT: [{ project: { name: 'asc' } }, { projectId: 'asc' }],
  STATUS: [{ status: { category: 'asc' } }, { status: { name: 'asc' } }],
  PRIORITY: [{ priority: 'desc' }],
};

interface Change {
  field: string;
  from?: string | null;
  to?: string | null;
}

/** Work is handed out by the managers of a project and by leaders with authority over it. Nobody else gives or takes it, not even for themselves. */
const assertMayAssign = (canManage: boolean) => {
  if (!canManage) throw forbidden('Only a manager of the project can choose who a task is given to.', 'MANAGERS_ASSIGN');
};

@Injectable()
export class TasksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly notifier: NotifierService,
  ) {}

  async list(me: Principal, q: TaskQuery): Promise<TaskPageDto> {
    const search = q.search?.trim();
    const ref = search ? parseRef(search) : null;
    const where: Prisma.TaskWhereInput = {
      AND: [
        // Archived projects are out of the way, unless one is asked for by itself.
        { project: { AND: [visibleProjects(me), { archivedAt: q.projectId ? undefined : null, organisationId: q.organisationId }] } },
        { projectId: q.projectId, priority: q.priority, milestoneId: q.milestoneId },
        q.sprintId ? { OR: [{ sprintId: q.sprintId }, { parent: { sprintId: q.sprintId } }] } : {},
        q.epicId ? { OR: [{ epicId: q.epicId }, { parent: { epicId: q.epicId } }] } : {},
        q.releaseId ? { OR: [{ releaseId: q.releaseId }, { parent: { releaseId: q.releaseId } }] } : {},
        q.watching ? { watchers: { some: { userId: me.userId } } } : {},
        q.labelId ? { labels: { some: { labelId: q.labelId } } } : {},
        q.assigneeId ? { assignees: { some: { userId: q.assigneeId } } } : {},
        { creatorId: q.creatorId },
        ...narrowed(me, q),
        q.state ? STATE[q.state]() : {},
        ref ?? (search ? { title: { contains: search, mode: 'insensitive' } } : {}),
      ],
    };
    const [total, rows] = await Promise.all([
      this.prisma.task.count({ where }),
      this.prisma.task.findMany({
        where,
        include: cardInclude,
        orderBy: [...(q.group ? GROUP[q.group] : []), ...SORT[q.sort ?? 'DUE'], { id: 'asc' }],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
    ]);
    return { items: rows.map(toCard), total, page: q.page, pageSize: q.pageSize };
  }

  /** The tasks of open and finished projects the caller can see. The same ones as `list`, so each figure matches its list. */
  private within(me: Principal, q: TaskSummaryQuery): Prisma.TaskWhereInput {
    return {
      projectId: q.projectId,
      project: { AND: [visibleProjects(me), { archivedAt: q.projectId ? undefined : null, organisationId: q.organisationId }] },
      AND: [q.assigneeId ? { assignees: { some: { userId: q.assigneeId } } } : {}, ...narrowed(me, q)],
    };
  }

  async summary(me: Principal, q: TaskSummaryQuery): Promise<TaskSummaryDto> {
    const count = (where: Prisma.TaskWhereInput) => this.prisma.task.count({ where: { AND: [this.within(me, q), where] } });
    const groups = Object.keys(TASK_GROUPS) as TaskGroup[];
    const ago = (days: number) => new Date(Date.now() - days * DAY);
    const [overdue, dueToday, completedLately, completedBefore, createdLately, ...counts] = await this.prisma.$transaction([
      count(overdueTask()),
      count(STATE.DUE_TODAY()),
      count({ ...TASK_GROUPS.COMPLETED, completedAt: { gte: ago(7) } }),
      count({ ...TASK_GROUPS.COMPLETED, completedAt: { gte: ago(14), lt: ago(7) } }),
      count({ ...keptTask, createdAt: { gte: ago(7) } }),
      ...groups.map((g) => count(TASK_GROUPS[g])),
    ], { isolationLevel: 'RepeatableRead' });
    const items = groups.map((group, i) => ({ group, count: counts[i]! })).filter((g) => g.count);
    return { items, total: items.reduce((sum, g) => sum + g.count, 0), overdue, dueToday, completedLately, completedBefore, createdLately };
  }

  /** What happened in the caller's projects, comments included. */
  async activity(me: Principal, q: WorkActivityQuery): Promise<WorkActivityPageDto> {
    const task = this.within(me, q);
    const changes = { field: { in: NOTEWORTHY }, task };
    // Two tables make one list, so as many rows of each as the page could need.
    const take = q.page * q.pageSize;
    const about = {
      select: { number: true, title: true, project: { select: { key: true, name: true, statuses: { where: { category: 'DONE' }, select: { name: true } } } } },
    } satisfies Prisma.TaskDefaultArgs;
    const [moves, comments, changed, commented] = await Promise.all([
      this.prisma.taskActivity.findMany({ where: changes, include: { actor: personRefSelect, task: about }, orderBy: { id: 'desc' }, take }),
      this.prisma.taskComment.findMany({ where: { task }, include: { author: personRefSelect, task: about }, orderBy: { id: 'desc' }, take }),
      this.prisma.taskActivity.count({ where: changes }),
      this.prisma.taskComment.count({ where: { task } }),
    ]);
    const all = [
      ...moves.map((m) => ({ ...m, person: m.actor })),
      ...comments.map((c) => ({ ...c, person: c.author, field: 'comment', from: null, to: c.body.length > 140 ? `${c.body.slice(0, 139)}…` : c.body })),
    ].sort((x, y) => y.createdAt.getTime() - x.createdAt.getTime() || (x.id < y.id ? 1 : -1));
    return {
      items: all.slice(take - q.pageSize, take).map((a) => ({
        id: a.id,
        actor: toPersonRef(a.person),
        field: a.field,
        from: a.from,
        to: a.to,
        automation: a.automation,
        createdAt: a.createdAt,
        taskRef: `${a.task.project.key}-${a.task.number}`,
        taskTitle: a.task.title,
        projectName: a.task.project.name,
        finished: a.field === 'status' && a.task.project.statuses.some((s) => s.name === a.to),
      })),
      total: changed + commented,
      page: q.page,
      pageSize: q.pageSize,
    };
  }

  async board(me: Principal, projectId: string): Promise<TaskCardDto[]> {
    const project = await this.prisma.project.findFirst({ where: { AND: [{ id: projectId }, visibleProjects(me)] }, select: { id: true } });
    if (!project) throw notFound('That project');
    const recently = new Date(Date.now() - 30 * 86_400_000);
    const rows = await this.prisma.task.findMany({
      where: { projectId, OR: [openTask, { completedAt: { gte: recently } }] },
      include: cardInclude,
      orderBy: [{ position: 'asc' }, { id: 'asc' }],
    });
    return rows.map(toCard);
  }

  async get(me: Principal, idOrRef: string): Promise<TaskDto> {
    const which = isUUID(idOrRef) ? { id: idOrRef } : parseRef(idOrRef);
    if (!which) throw notFound('That task');
    const t = await this.prisma.task.findFirst({
      where: { AND: [which, { project: visibleProjects(me) }] },
      include: {
        ...cardInclude,
        project: { include: rightsInclude(me) },
        creator: personRefSelect,
        blocking: { select: { blocked: { select: link } } },
        comments: { include: { author: personRefSelect, mentions: { select: { user: personRefSelect } } }, orderBy: { id: 'asc' } },
        activity: { include: { actor: personRefSelect }, orderBy: { id: 'desc' }, take: 100 },
        watchers: { select: { user: personRefSelect }, orderBy: { createdAt: 'asc' } },
        files: filesInclude,
        checklist: { include: { doneBy: personRefSelect }, orderBy: [{ position: 'asc' }, { id: 'asc' }] },
        status: { include: { next: { include: { to: true } } } },
      },
    });
    if (!t) throw notFound('That task');
    const { canManage, canContribute } = rightsOn(me, t.project);
    const { key } = t.project;
    return {
      ...toCard(t),
      description: t.description,
      startDate: t.startDate,
      estimateHours: t.estimateHours?.toNumber() ?? null,
      creator: toPersonRef(t.creator),
      createdAt: t.createdAt,
      completedAt: t.completedAt,
      subtasks: t.subtasks.map((s) => toLink(key, s)),
      blockedBy: t.blockedBy.map((d) => toLink(key, d.blocker)),
      blocking: t.blocking.map((d) => toLink(key, d.blocked)),
      comments: t.comments.map((c) => ({
        id: c.id,
        author: toPersonRef(c.author),
        body: c.body,
        automation: c.automation,
        mentions: c.mentions.flatMap((m) => toPersonRef(m.user) ?? []),
        createdAt: c.createdAt,
        canDelete: canContribute && (canManage || c.authorId === me.userId),
      })),
      checklist: t.checklist.map((i) => ({ id: i.id, text: i.text, done: i.doneAt !== null, doneBy: toPersonRef(i.doneBy), doneAt: i.doneAt })),
      files: t.files.map((f) => ({ ...toFile(f), canDelete: canContribute && (canManage || f.uploadedById === me.userId) })),
      activity: t.activity.map((a) => ({
        id: a.id,
        actor: toPersonRef(a.actor),
        field: a.field,
        from: a.from,
        to: a.to,
        automation: a.automation,
        createdAt: a.createdAt,
      })),
      moves: canContribute
        ? t.status.next
            .map((n) => n.to)
            .sort((a, b) => a.position - b.position)
            .map(({ id, name, category }) => ({ id, name, category }))
        : [],
      watchers: t.watchers.flatMap((w) => toPersonRef(w.user) ?? []),
      watching: t.watchers.some((w) => w.user.id === me.userId),
      repeats: t.recurringId !== null,
      canEdit: canContribute,
    };
  }

  async create(me: Principal, projectId: string, dto: CreateTaskDto): Promise<TaskDto> {
    const { assigneeIds = [], labelIds = [], statusId, parentId, sprintId = null, startDate, dueDate, ...data } = dto;
    const dates = { startDate: toDate(startDate), dueDate: toDate(dueDate) };
    assertDates(dates);
    const id = await this.prisma.$transaction(async (tx) => {
      const { canManage } = await lockProject(tx, me, projectId, 'contribute');
      if (assigneeIds.length) assertMayAssign(canManage);
      const start = await this.startStatus(tx, projectId, statusId);
      if (parentId) {
        const parent = await tx.task.findFirst({ where: { id: parentId, projectId }, include: { status: true } });
        if (!parent || parent.parentId) throw badRequest('INVALID_PARENT', 'Choose a task in this project that is not itself a subtask.');
        if (isClosed(parent.status.category)) throw conflict('PARENT_CLOSED', 'Reopen the main task before adding subtasks to it.');
      }
      if (data.milestoneId) await this.assertMilestone(tx, projectId, data.milestoneId);
      if (parentId && planning(data, sprintId)) throw subtaskNotPlanned();
      await this.assertGoals(tx, projectId, data);
      const planned = parentId ? {} : await this.enter(tx, projectId, sprintId, start.category);
      const task = await this.insert(tx, me, start.id, { ...data, ...dates, ...planned, projectId, parentId, creatorId: me.userId }, { assigneeIds });
      await this.label(tx, projectId, task.id, labelIds);
      if (sprintId) await recordSprintDay(tx, projectId);
      return task.id;
    });
    return this.get(me, id);
  }

  /** The status new tasks begin in: the one asked for, or the first that is ready to start. */
  async startStatus(tx: Tx, projectId: string, statusId?: string) {
    const start = await tx.workflowStatus.findFirst({
      where: { projectId, ...(statusId ? { id: statusId, category: { in: ['BACKLOG', 'TODO'] } } : { category: 'TODO' }) },
      orderBy: { position: 'asc' },
    });
    if (!start) throw badRequest('INVALID_STATUS', 'New tasks start in a status where work has not begun.');
    return start;
  }

  /** Adds a task that has already been checked, under the project's lock. Nobody is `by` when SpotWork does it. */
  async insert(
    tx: Tx,
    by: { userId: string } | null,
    statusId: string,
    data: Omit<Prisma.TaskUncheckedCreateInput, 'number' | 'position' | 'statusId'>,
    { assigneeIds, field = 'created' }: { assigneeIds: string[]; field?: string },
  ) {
    const { projectId } = data;
    const { nextTaskNumber, key } = await tx.project.update({ where: { id: projectId }, data: { nextTaskNumber: { increment: 1 } } });
    const { _max } = await tx.task.aggregate({ where: { statusId }, _max: { position: true } });
    const task = await tx.task.create({ data: { ...data, statusId, number: nextTaskNumber - 1, position: (_max.position ?? 0) + 1 } });
    await this.assign(tx, projectId, task.id, assigneeIds);
    await this.log(tx, by, task.id, [{ field }]);
    await this.tellAssignees(tx, by, { ...task, key }, assigneeIds);
    return task;
  }

  async update(me: Principal, id: string, dto: UpdateTaskDto): Promise<TaskDto> {
    await this.prisma.$transaction((tx) => this.change(tx, me, id, dto));
    return this.get(me, id);
  }

  private async change(tx: Tx, me: Principal, id: string, dto: UpdateTaskDto) {
    const { assigneeIds, labelIds, startDate, dueDate, ...data } = dto;
    const task = await this.open(tx, me, id);
    const dates = {
      startDate: startDate === undefined ? task.startDate : toDate(startDate),
      dueDate: dueDate === undefined ? task.dueDate : toDate(dueDate),
    };
    assertDates(dates);
    if (data.milestoneId) await this.assertMilestone(tx, task.projectId, data.milestoneId);
    if (task.parentId && planning(data, data.sprintId)) throw subtaskNotPlanned();
    if (data.releaseId !== undefined && data.releaseId !== task.releaseId && task.release?.releasedAt) {
      throw conflict('RELEASED', `This task went out in ${task.release.name}, so it stays there.`);
    }
    await this.assertGoals(tx, task.projectId, { epicId: data.epicId, releaseId: data.releaseId === task.releaseId ? null : data.releaseId });
    const replanned = data.sprintId !== undefined && data.sprintId !== task.sprintId;
    const planned = replanned ? await this.enter(tx, task.projectId, data.sprintId!, task.status.category) : {};
    const updated = await tx.task.update({
      where: { id },
      data: { ...data, ...dates, ...planned },
      include: { milestone: true, sprint: true, epic: true, release: true },
    });
    const day = (d: Date | null) => d?.toISOString().slice(0, 10) ?? null;
    const changes: Change[] = [
      { field: 'title', from: task.title, to: updated.title },
      { field: 'type', from: task.type, to: updated.type },
      { field: 'priority', from: task.priority, to: updated.priority },
      { field: 'startDate', from: day(task.startDate), to: day(updated.startDate) },
      { field: 'dueDate', from: day(task.dueDate), to: day(updated.dueDate) },
      { field: 'milestone', from: task.milestone?.name ?? null, to: updated.milestone?.name ?? null },
      { field: 'sprint', from: task.sprint?.name ?? null, to: updated.sprint?.name ?? null },
      { field: 'epic', from: task.epic?.name ?? null, to: updated.epic?.name ?? null },
      { field: 'release', from: task.release?.name ?? null, to: updated.release?.name ?? null },
      { field: 'points', from: task.points?.toString() ?? null, to: updated.points?.toString() ?? null },
      { field: 'estimate', from: task.estimateHours?.toString() ?? null, to: updated.estimateHours?.toString() ?? null },
    ].filter((c) => c.from !== c.to);
    if (task.description !== updated.description) changes.push({ field: 'description' });
    const before = assigneeIds ? await tx.taskAssignee.findMany({ where: { taskId: id }, select: { userId: true } }) : [];
    // Sending the same people again is not a change, so a form may do it.
    if (assigneeIds && (assigneeIds.length !== before.length || before.some((b) => !assigneeIds.includes(b.userId)))) {
      assertMayAssign(task.canManage);
      const from = await this.assigneeNames(tx, id);
      await tx.taskAssignee.deleteMany({ where: { taskId: id } });
      await this.assign(tx, task.projectId, id, assigneeIds);
      const to = await this.assigneeNames(tx, id);
      if (from !== to) changes.push({ field: 'assignees', from, to });
      await this.tellAssignees(tx, me, { ...task, title: updated.title }, assigneeIds.filter((a) => !before.some((b) => b.userId === a)));
    }
    if (labelIds) {
      const from = await this.labelNames(tx, id);
      await tx.taskLabel.deleteMany({ where: { taskId: id } });
      await this.label(tx, task.projectId, id, labelIds);
      const to = await this.labelNames(tx, id);
      if (from !== to) changes.push({ field: 'labels', from, to });
    }
    await this.log(tx, me, id, changes);
    if (replanned || data.points !== undefined) await recordSprintDay(tx, task.projectId);
  }

  async move(me: Principal, id: string, dto: MoveTaskDto): Promise<TaskDto> {
    await this.prisma.$transaction((tx) => this.shift(tx, me, id, dto));
    return this.get(me, id);
  }

  private async shift(tx: Tx, me: Principal, id: string, { statusId, beforeId }: MoveTaskDto) {
    const task = await this.open(tx, me, id);
    if (statusId !== task.statusId) {
      const allowed = await tx.workflowTransition.findUnique({
        where: { fromId_toId: { fromId: task.statusId, toId: statusId } },
        include: { to: true },
      });
      if (!allowed) throw conflict('MOVE_NOT_ALLOWED', `The workflow does not allow that move from ${task.status.name}.`);
      const { to } = allowed;
      if (to.category === 'DONE') await this.assertFinishable(tx, id);
      // A completed sprint keeps only finished work, so a reopened task is planned afresh.
      const left = task.sprint?.completedAt && !isClosed(to.category) ? task.sprint : null;
      await tx.task.update({
        where: { id },
        data: {
          statusId,
          completedAt: isClosed(to.category) ? new Date() : null,
          ...(left ? await this.enter(tx, task.projectId, null, to.category) : {}),
        },
      });
      await this.log(tx, me, id, [
        { field: 'status', from: task.status.name, to: to.name },
        ...(left ? [{ field: 'sprint', from: left.name }] : []),
      ]);
      await this.notifier.tell(tx, await followersOf(tx, this.access, id), about(me, task, (who, ref) => `${who} moved ${ref} to ${to.name}`));
      await recordSprintDay(tx, task.projectId);
    }
    const column = await tx.task.findMany({
      where: { statusId, id: { not: id } },
      orderBy: [{ position: 'asc' }, { id: 'asc' }],
      select: { id: true },
    });
    const ids = column.map((t) => t.id);
    // If that neighbour has just been moved away by someone else, go last.
    const at = beforeId ? ids.indexOf(beforeId) : -1;
    ids.splice(at < 0 ? ids.length : at, 0, id);
    await tx.$executeRaw`
      UPDATE "Task" t SET "position" = v.ord
      FROM unnest(${ids}::uuid[]) WITH ORDINALITY AS v(id, ord)
      WHERE t."id" = v.id AND t."position" <> v.ord`;
  }

  /** The same change to each task, by the same rules as one at a time. A task changes completely or not at all. */
  async bulk(me: Principal, { ids, statusId, addLabelId, ...change }: BulkTasksDto): Promise<BulkResultDto> {
    if (statusId === undefined && addLabelId === undefined && Object.values(change).every((v) => v === undefined)) {
      throw badRequest('NOTHING_TO_CHANGE', 'Choose what to change.');
    }
    const seen = await this.prisma.task.findMany({
      where: { id: { in: ids }, project: visibleProjects(me) },
      select: { id: true, number: true, parentId: true, project: { select: { key: true } }, labels: { select: { labelId: true } } },
      orderBy: { id: 'asc' },
    });
    const left: BulkResultDto['left'] = Array.from({ length: ids.length - seen.length }, () => ({ ref: null, reason: 'That task was not found.' }));
    let changed = 0;
    // A main task can only be finished after its subtasks.
    for (const task of seen.sort((a, b) => Number(b.parentId !== null) - Number(a.parentId !== null))) {
      try {
        await this.prisma.$transaction(async (tx) => {
          const labels = task.labels.map((l) => l.labelId);
          const labelIds = addLabelId && !labels.includes(addLabelId) ? [...labels, addLabelId] : undefined;
          if (labelIds && labelIds.length > 10) throw badRequest('TOO_MANY_LABELS', 'A task can have up to 10 labels.');
          await this.change(tx, me, task.id, { ...change, labelIds });
          if (statusId) await this.shift(tx, me, task.id, { statusId });
        });
        changed++;
      } catch (error) {
        if (!(error instanceof AppError)) throw error;
        left.push({ ref: refOf(task.project.key, task.number), reason: error.message });
      }
    }
    return { changed, left };
  }

  /** A new task like this one, not started. Comments, files, history and what it waits for stay behind. */
  async copy(me: Principal, id: string, dto: CopyTaskDto): Promise<TaskDto> {
    const copyId = await this.prisma.$transaction(async (tx) => {
      const { projectId, sprint, release, canManage } = await this.open(tx, me, id);
      const parts = {
        labels: true,
        assignees: true,
        checklist: { orderBy: [{ position: 'asc' }, { id: 'asc' }] },
        parent: { include: { status: true } },
      } satisfies Prisma.TaskInclude;
      if (dto.assignees) assertMayAssign(canManage);
      const from = await tx.task.findUniqueOrThrow({ where: { id }, include: { ...parts, subtasks: { where: keptTask, include: parts, orderBy: { number: 'asc' } } } });
      if (from.parent && isClosed(from.parent.status.category)) throw conflict('PARENT_CLOSED', 'Reopen the main task before adding subtasks to it.');
      const start = await this.startStatus(tx, projectId);
      const add = async (t: Omit<typeof from, 'subtasks'>, more: Partial<Prisma.TaskUncheckedCreateInput>) => {
        const { title, description, type, priority, startDate, dueDate, estimateHours, milestoneId, points, epicId } = t;
        const task = await this.insert(
          tx,
          me,
          start.id,
          { title, description, type, priority, startDate, dueDate, estimateHours, milestoneId, points, epicId, projectId, creatorId: me.userId, ...more },
          { assigneeIds: dto.assignees ? t.assignees.map((a) => a.userId) : [] },
        );
        await this.label(tx, projectId, task.id, t.labels.map((l) => l.labelId));
        if (t.checklist.length) await tx.checklistItem.createMany({ data: t.checklist.map(({ text, position }) => ({ taskId: task.id, text, position })) });
        return task.id;
      };
      const sprintId = sprint && !sprint.completedAt ? sprint.id : null;
      const planned = from.parentId ? { parentId: from.parentId } : await this.enter(tx, projectId, sprintId, start.category);
      const made = await add(from, { ...planned, title: dto.title, releaseId: release && !release.releasedAt ? release.id : null });
      if (dto.subtasks) for (const sub of from.subtasks) await add(sub, { parentId: made });
      if (sprintId && !from.parentId) await recordSprintDay(tx, projectId);
      return made;
    });
    return this.get(me, copyId);
  }

  /** Moves a main task between sprints and the backlog, or up and down within one. */
  async plan(me: Principal, id: string, { sprintId, beforeId }: PlanTaskDto): Promise<TaskDto> {
    await this.prisma.$transaction(async (tx) => {
      const task = await this.open(tx, me, id);
      if (task.parentId) throw subtaskNotPlanned();
      const target = sprintId === undefined ? task.sprintId : sprintId;
      if (target !== task.sprintId) {
        const data = await this.enter(tx, task.projectId, target, task.status.category);
        const updated = await tx.task.update({ where: { id }, data, include: { sprint: true } });
        await this.log(tx, me, id, [{ field: 'sprint', from: task.sprint?.name ?? null, to: updated.sprint?.name ?? null }]);
        await recordSprintDay(tx, task.projectId);
      }
      const others = await tx.task.findMany({
        where: { projectId: task.projectId, parentId: null, sprintId: target, id: { not: id }, ...(target ? {} : openTask) },
        orderBy: [{ rank: 'asc' }, { id: 'asc' }],
        select: { id: true },
      });
      const ids = others.map((t) => t.id);
      const at = beforeId ? ids.indexOf(beforeId) : -1;
      ids.splice(at < 0 ? ids.length : at, 0, id);
      await tx.$executeRaw`
        UPDATE "Task" t SET "rank" = v.ord
        FROM unnest(${ids}::uuid[]) WITH ORDINALITY AS v(id, ord)
        WHERE t."id" = v.id AND t."rank" <> v.ord`;
    });
    return this.get(me, id);
  }

  async addComment(me: Principal, id: string, { body, mentionIds = [] }: AddCommentDto): Promise<TaskDto> {
    await this.prisma.$transaction(async (tx) => {
      const task = await this.open(tx, me, id);
      const { projectId } = task;
      const named = await tx.projectMember.findMany({ where: { projectId, userId: { in: mentionIds } }, include: { user: personRefSelect } });
      if (named.length !== mentionIds.length) throw badRequest('NOT_A_MEMBER', 'Only people in this project can be mentioned.');
      const mentions = named.filter(({ userId, user: { profile: p } }) => userId !== me.userId && p && body.includes(`@${p.firstName} ${p.lastName}`));
      await tx.taskComment.create({
        data: { taskId: id, authorId: me.userId, body, mentions: { create: mentions.map(({ userId }) => ({ userId })) } },
      });
      const mentioned = mentions.map((m) => m.userId);
      await this.notifier.tell(tx, mentioned, { ...about(me, task, (who, ref) => `${who} mentioned you on ${ref}`), topic: 'MENTIONS' });
      const others = (await followersOf(tx, this.access, id)).filter((u) => !mentioned.includes(u));
      await this.notifier.tell(tx, others, about(me, task, (who, ref) => `${who} commented on ${ref}`));
    });
    return this.get(me, id);
  }

  async removeComment(me: Principal, id: string, commentId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const { canManage } = await this.open(tx, me, id);
      const comment = await tx.taskComment.findFirst({ where: { id: commentId, taskId: id } });
      if (!comment) throw notFound('That comment');
      if (!canManage && comment.authorId !== me.userId) throw forbidden();
      await tx.taskComment.delete({ where: { id: commentId } });
      await this.log(tx, me, id, [{ field: 'commentDeleted' }]);
    });
  }

  async addBlocker(me: Principal, id: string, ref: string): Promise<TaskDto> {
    await this.prisma.$transaction(async (tx) => {
      const { projectId } = await this.open(tx, me, id);
      const which = parseRef(ref);
      const blocker = which && (await tx.task.findFirst({ where: { AND: [which, { projectId }] }, include: { project: true } }));
      if (!blocker) throw badRequest('INVALID_BLOCKER', 'There is no such task in this project.');
      // Follow everything that waits for this task. A main task also waits for its subtasks.
      const [found] = await tx.$queryRaw<{ cycle: boolean }[]>`
        WITH RECURSIVE edge(blocker, blocked) AS (
          SELECT "blockerId", "blockedId" FROM "TaskDependency" WHERE "projectId" = ${projectId}::uuid
          UNION ALL
          SELECT "id", "parentId" FROM "Task" WHERE "projectId" = ${projectId}::uuid AND "parentId" IS NOT NULL
        ), waiting(id) AS (
          SELECT ${id}::uuid
          UNION
          SELECT edge.blocked FROM edge JOIN waiting ON edge.blocker = waiting.id
        )
        SELECT EXISTS (SELECT 1 FROM waiting WHERE id = ${blocker.id}::uuid) AS cycle`;
      if (found?.cycle) throw conflict('CIRCULAR_DEPENDENCY', 'Those tasks would then be waiting for each other.');
      await tx.taskDependency.create({ data: { blockerId: blocker.id, blockedId: id, projectId } });
      await this.log(tx, me, id, [{ field: 'blockedBy', to: refOf(blocker.project.key, blocker.number) }]);
    });
    return this.get(me, id);
  }

  async removeBlocker(me: Principal, id: string, blockerId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await this.open(tx, me, id);
      const where = { blockerId_blockedId: { blockerId, blockedId: id } };
      const row = await tx.taskDependency.findUnique({ where, include: { blocker: { include: { project: true } } } });
      if (!row) throw notFound('That dependency');
      await tx.taskDependency.delete({ where });
      await this.log(tx, me, id, [{ field: 'blockedBy', from: refOf(row.blocker.project.key, row.blocker.number) }]);
    });
  }

  /** Finds a task the caller may change, holding its project's lock. */
  async open(tx: Tx, me: Principal, id: string) {
    const found = await tx.task.findFirst({ where: { id, project: visibleProjects(me) }, select: { projectId: true } });
    if (!found) throw notFound('That task');
    const { canManage, project } = await lockProject(tx, me, found.projectId, 'contribute');
    const task = await tx.task.findUniqueOrThrow({ where: { id }, include: { status: true, milestone: true, sprint: true, epic: true, release: true } });
    return { ...task, canManage, key: project.key };
  }

  /** The last place in a sprint, or in the backlog, for a task that is still open. */
  async enter(tx: Tx, projectId: string, sprintId: string | null, category: StatusCategory) {
    if (isClosed(category)) throw conflict('TASK_CLOSED', 'This task is closed. Reopen it to plan it again.');
    if (sprintId && !(await tx.sprint.count({ where: { id: sprintId, projectId, completedAt: null } }))) {
      throw badRequest('INVALID_SPRINT', 'Choose a sprint of this project that is not completed.');
    }
    const { _max } = await tx.task.aggregate({ where: { projectId, parentId: null, sprintId }, _max: { rank: true } });
    return { sprintId, rank: (_max.rank ?? 0) + 1 };
  }

  private async assertFinishable(tx: Tx, id: string) {
    const [blockers, subtasks] = await Promise.all([
      tx.taskDependency.count({ where: { blockedId: id, blocker: openTask } }),
      tx.task.count({ where: { parentId: id, ...openTask } }),
    ]);
    if (blockers) throw conflict('WAITING', 'Finish the tasks this one is waiting for first.');
    if (subtasks) throw conflict('OPEN_SUBTASKS', 'Finish or cancel its subtasks first.');
  }

  private async assign(tx: Tx, projectId: string, taskId: string, userIds: string[]) {
    if (!userIds.length) return;
    await this.assertAble(tx, projectId, userIds);
    await tx.taskAssignee.createMany({ data: userIds.map((userId) => ({ taskId, projectId, userId })) });
  }

  private tellAssignees(tx: Tx, by: { userId: string } | null, task: Named, userIds: string[]) {
    return this.notifier.tell(tx, userIds, about(by, task, (who, ref) => (by ? `${who} gave you ${ref}` : `${ref} has come round again`)));
  }

  async assertAble(tx: Tx, projectId: string, userIds: string[]) {
    const able = await tx.projectMember.count({ where: { projectId, userId: { in: userIds }, role: { not: 'VIEWER' } } });
    if (able !== userIds.length) throw badRequest('NOT_A_MEMBER', 'Tasks can only be given to managers and members of the project.');
  }

  private async assertGoals(tx: Tx, projectId: string, { epicId, releaseId }: { epicId?: string | null; releaseId?: string | null }) {
    if (epicId && !(await tx.epic.count({ where: { id: epicId, projectId } }))) throw badRequest('INVALID_EPIC', 'Choose one of the epics of this project.');
    if (releaseId && !(await tx.release.count({ where: { id: releaseId, projectId, releasedAt: null } }))) {
      throw badRequest('INVALID_RELEASE', 'Choose a release of this project that is not out yet.');
    }
  }

  private async assertMilestone(tx: Tx, projectId: string, id: string) {
    if (!(await tx.milestone.count({ where: { id, projectId } }))) throw badRequest('INVALID_MILESTONE', 'Choose one of the milestones of this project.');
  }

  private async label(tx: Tx, projectId: string, taskId: string, labelIds: string[]) {
    if (!labelIds.length) return;
    const found = await tx.label.count({ where: { projectId, id: { in: labelIds } } });
    if (found !== labelIds.length) throw badRequest('INVALID_LABEL', 'Choose from the labels of this project.');
    await tx.taskLabel.createMany({ data: labelIds.map((labelId) => ({ taskId, projectId, labelId })) });
  }

  private async labelNames(tx: Tx, taskId: string) {
    const rows = await tx.taskLabel.findMany({ where: { taskId }, select: { label: { select: { name: true } } } });
    return rows.map((r) => r.label.name).sort().join(', ').slice(0, 500) || null;
  }

  private async assigneeNames(tx: Tx, taskId: string) {
    const rows = await tx.taskAssignee.findMany({
      where: { taskId },
      select: { member: { select: { user: { select: { profile: { select: { firstName: true, lastName: true } } } } } } },
    });
    const names = rows.flatMap(({ member: { user } }) => (user.profile ? [`${user.profile.firstName} ${user.profile.lastName}`] : []));
    return names.sort().join(', ').slice(0, 500) || null;
  }

  async log(tx: Tx, by: { userId: string } | null, taskId: string, changes: Change[]) {
    // One at a time, so ids keep the order of events.
    for (const change of changes) await tx.taskActivity.create({ data: { taskId, actorId: by?.userId, ...change } });
  }
}

type Named = { key: string; number: number; title: string };
export const about = (by: { userId: string } | null, { key, number, title }: Named, words: (who: string, ref: string) => string): Notice => {
  const ref = refOf(key, number);
  return { topic: 'TASKS', by: by?.userId, title: (who) => words(who, ref), detail: title, link: `/tasks/${ref}` };
};

const planning = (d: { points?: number | null; epicId?: string | null; releaseId?: string | null }, sprintId?: string | null) =>
  Boolean(sprintId || d.points != null || d.epicId || d.releaseId);

const subtaskNotPlanned = () => badRequest('SUBTASK', 'Plan the main task. Its subtasks go with it.');

const refOf = (key: string, number: number) => `${key}-${number}`;

function parseRef(text: string): Prisma.TaskWhereInput | null {
  const [, key, number] = /^([a-z][a-z0-9]{1,9})-(\d{1,9})$/i.exec(text) ?? [];
  return key && number ? { number: Number(number), project: { key: key.toUpperCase() } } : null;
}

const toLink = (key: string, t: { id: string; number: number; title: string; status: TaskLinkDto['status'] }): TaskLinkDto => ({
  id: t.id,
  ref: refOf(key, t.number),
  title: t.title,
  status: { id: t.status.id, name: t.status.name, category: t.status.category },
});

export function toCard(t: Card): TaskCardDto {
  const { key } = t.project;
  return {
    ...toLink(key, t),
    project: { id: t.project.id, key, name: t.project.name, colour: t.project.organisation.colour },
    type: t.type,
    priority: t.priority,
    dueDate: t.dueDate,
    overdue: t.dueDate !== null && t.dueDate < today() && !isClosed(t.status.category),
    assignees: t.assignees.flatMap((a) => toPersonRef(a.member.user) ?? []),
    milestone: t.milestone,
    labels: t.labels.map((l) => l.label),
    points: t.points,
    sprint: t.sprint ?? t.parent?.sprint ?? null,
    epic: t.epic ?? t.parent?.epic ?? null,
    release: t.release ?? t.parent?.release ?? null,
    parentRef: t.parent ? refOf(key, t.parent.number) : null,
    subtaskCount: t.subtasks.filter((s) => s.status.category !== 'CANCELLED').length,
    subtasksDone: t.subtasks.filter((s) => s.status.category === 'DONE').length,
    commentCount: t._count.comments,
    checklistCount: t.checklist.length,
    checklistDone: t.checklist.filter((i) => i.doneAt).length,
    waiting: t.blockedBy.some((d) => !isClosed(d.blocker.status.category)),
  };
}

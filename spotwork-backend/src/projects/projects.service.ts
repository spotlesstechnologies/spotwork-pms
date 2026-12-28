import { Injectable } from '@nestjs/common';
import type { Principal } from '../access/decorators.js';
import { AuditService } from '../audit/audit.service.js';
import { followProject } from '../chat/channel-access.js';
import { today } from '../common/company-day.js';
import { badRequest, conflict, forbidden, notFound } from '../common/errors.js';
import { personRefSelect, toPersonRef } from '../common/person.dto.js';
import { Prisma, type ProjectStatus } from '../generated/prisma/client.js';
import { LiveService } from '../live/live.service.js';
import { NotifierService } from '../notifications/notifier.service.js';
import { archiveChange } from '../organisation/organisations.service.js';
import { ScopeService } from '../organisation/scope.service.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';
import { lockProject, rightsOn, tasksOfDepartment, visibleProjects, visibleTemplates } from './project-access.js';
import { scoreOf } from './risk-rules.js';
import type {
  CreateProjectDto,
  DeliverySummaryDto,
  MilestoneDto,
  ProjectDto,
  ProjectPageDto,
  ProjectQuery,
  ProjectSummaryDto,
  SetProjectMemberDto,
  SprintState,
  UpdateProjectDto,
} from './projects.dto.js';
import { type TemplateContent, unfold } from './template-content.js';
import { createDefaultWorkflow, isClosed, openTask } from './workflow.js';

const summaryInclude = {
  organisation: true,
  department: { select: { name: true } },
  owner: personRefSelect,
} satisfies Prisma.ProjectInclude;
const goalTasks = { tasks: { select: { dueDate: true, status: { select: { category: true } } } } } as const;
const fullInclude = {
  ...summaryInclude,
  members: { include: { user: personRefSelect }, orderBy: { createdAt: 'asc' } },
  statuses: { include: { next: true, _count: { select: { tasks: true } } }, orderBy: { position: 'asc' } },
  milestones: {
    include: goalTasks,
    orderBy: [{ dueDate: 'asc' }, { name: 'asc' }],
  },
  labels: { orderBy: { name: 'asc' } },
  channel: { select: { id: true } },
  epics: { include: goalTasks, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] },
  releases: { include: goalTasks, orderBy: [{ releasedAt: { sort: 'desc', nulls: 'first' } }, { targetDate: { sort: 'asc', nulls: 'last' } }, { id: 'asc' }] },
  sprints: { orderBy: [{ startDate: 'desc' }, { id: 'desc' }] },
} satisfies Prisma.ProjectInclude;
type Milestone = Prisma.ProjectGetPayload<{ include: typeof fullInclude }>['milestones'][number];
type Summary = Prisma.ProjectGetPayload<{ include: typeof summaryInclude }>;

const OPEN: ProjectStatus[] = ['PLANNING', 'ACTIVE', 'ON_HOLD'];
const STATE: Record<NonNullable<ProjectQuery['state']>, Prisma.ProjectWhereInput> = {
  OPEN: { archivedAt: null, status: { in: OPEN } },
  CLOSED: { archivedAt: null, status: { notIn: OPEN } },
  ARCHIVED: { archivedAt: { not: null } },
};

interface Counts {
  projectId: string;
  open: number;
  done: number;
  overdue: number;
}

@Injectable()
export class ProjectsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scopes: ScopeService,
    private readonly audit: AuditService,
    private readonly live: LiveService,
    private readonly notifier: NotifierService,
  ) {}

  async list(me: Principal, q: ProjectQuery): Promise<ProjectPageDto> {
    const match = { contains: q.search?.trim(), mode: 'insensitive' as const };
    const where: Prisma.ProjectWhereInput = {
      AND: [
        visibleProjects(me),
        q.state ? STATE[q.state] : { archivedAt: null },
        { organisationId: q.organisationId, health: q.health },
        q.departmentId
          ? {
              OR: [
                { departmentId: q.departmentId, department: me.access.departmentWhere('department.read') },
                { tasks: { some: { AND: [{ status: { category: { not: 'CANCELLED' } } }, tasksOfDepartment(me, q.departmentId)] } } },
              ],
            }
          : {},
        q.search ? { OR: [{ name: match }, { key: match }] } : {},
        q.mine ? { members: { some: { userId: me.userId } } } : {},
        q.favourite ? { favourites: { some: { userId: me.userId } } } : {},
      ],
    };
    const [total, rows] = await Promise.all([
      this.prisma.project.count({ where }),
      this.prisma.project.findMany({
        where,
        include: summaryInclude,
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
    ]);
    const counts = await this.countTasks(rows.map((p) => p.id));
    return { items: rows.map((p) => toSummary(p, counts.get(p.id))), total, page: q.page, pageSize: q.pageSize };
  }

  /** Soonest to start first. */
  async open(me: Principal, organisationId: string | undefined, take: number): Promise<{ rows: ProjectSummaryDto[]; total: number }> {
    const where: Prisma.ProjectWhereInput = { AND: [visibleProjects(me), STATE.OPEN, { organisationId }] };
    const [total, rows] = await Promise.all([
      this.prisma.project.count({ where }),
      this.prisma.project.findMany({
        where,
        include: summaryInclude,
        orderBy: [{ startDate: { sort: 'asc', nulls: 'last' } }, { dueDate: { sort: 'asc', nulls: 'last' } }, { name: 'asc' }],
        take,
      }),
    ]);
    const counts = await this.countTasks(rows.map((p) => p.id));
    return { rows: rows.map((p) => toSummary(p, counts.get(p.id))), total };
  }

  async get(me: Principal, id: string): Promise<ProjectDto> {
    const p = await this.prisma.project.findFirst({ where: { AND: [{ id }, visibleProjects(me)] }, include: fullInclude });
    if (!p) throw notFound('That project');
    const counts = await this.countTasks([id]);
    return {
      ...toSummary(p, counts.get(id)),
      description: p.description,
      members: p.members.flatMap((m) => {
        const person = toPersonRef(m.user);
        return person ? [{ ...person, role: m.role }] : [];
      }),
      statuses: p.statuses.map((s) => ({
        id: s.id,
        name: s.name,
        category: s.category,
        nextIds: s.next.map((n) => n.toId),
        taskCount: s._count.tasks,
      })),
      workflowVersion: p.workflowVersion,
      milestones: p.milestones.map(toMilestone),
      labels: p.labels.map(({ id, name, colour }) => ({ id, name, colour })),
      epics: p.epics.map(({ id, name, description, completedAt, tasks }) => ({ id, name, description, completedAt, ...tally(tasks) })),
      releases: p.releases.map(({ id, name, notes, targetDate, releasedAt, tasks }) => ({
        id,
        name,
        notes,
        targetDate,
        releasedAt,
        overdue: !releasedAt && targetDate !== null && targetDate < today(),
        ...tally(tasks),
      })),
      sprints: p.sprints.map((s) => ({ id: s.id, name: s.name, state: sprintState(s) })),
      channelId: p.members.some((m) => m.userId === me.userId) ? (p.channel?.id ?? null) : null,
      ...rightsOn(me, p),
    };
  }

  async create(me: Principal, dto: CreateProjectDto): Promise<ProjectDto> {
    const { ownerId = me.userId, startDate, dueDate, templateId, ...data } = dto;
    const dates = { startDate: toDate(startDate), dueDate: toDate(dueDate) };
    assertDates(dates);
    const id = await this.prisma.$transaction(async (tx) => {
      const scope = await this.scopes.resolve(tx, dto);
      if (!me.access.can('project.create', scope)) throw forbidden();
      const template = templateId ? await tx.projectTemplate.findFirst({ where: { AND: [{ id: templateId }, visibleTemplates(me)] } }) : null;
      if (templateId && !template) throw badRequest('INVALID_TEMPLATE', 'That template no longer exists. Choose another.');
      if (ownerId !== me.userId) await this.assertAvailable(tx, me, ownerId);
      // Someone creating a project for a colleague should not lose sight of it.
      const managers = new Set(me.access.can('project.manage', scope) ? [ownerId] : [ownerId, me.userId]);
      const project = await tx.project.create({
        data: {
          ...data,
          ...dates,
          ownerId,
          members: { create: [...managers].map((userId) => ({ userId, role: 'MANAGER' })) },
        },
      });
      if (template) await unfold(tx, project.id, template.content as unknown as TemplateContent, dates.startDate ?? today(), me.userId);
      else await createDefaultWorkflow(tx, project.id);
      await this.record(tx, project, 'project.created', { key: project.key, name: project.name, ...(template ? { template: template.name } : {}) });
      await this.tellOwner(tx, me, project, ownerId);
      return project.id;
    });
    return this.get(me, id);
  }

  async update(me: Principal, id: string, dto: UpdateProjectDto): Promise<ProjectDto> {
    const { archived, startDate, dueDate, ...data } = dto;
    await this.prisma.$transaction(async (tx) => {
      const { project } = await lockProject(tx, me, id, 'manage');
      const dates = {
        startDate: startDate === undefined ? project.startDate : toDate(startDate),
        dueDate: dueDate === undefined ? project.dueDate : toDate(dueDate),
      };
      assertDates(dates);
      if (dto.ownerId) {
        const { count } = await tx.projectMember.updateMany({
          where: { projectId: id, userId: dto.ownerId },
          data: { role: 'MANAGER' },
        });
        if (!count) throw badRequest('NOT_A_MEMBER', 'Add that person to the project before making them its owner.');
        await followProject(tx, this.live, id, dto.ownerId, 'MANAGER');
        if (dto.ownerId !== project.ownerId) await this.tellOwner(tx, me, project, dto.ownerId);
      }
      await tx.project.update({ where: { id }, data: { ...data, ...dates, ...archiveChange(project, archived) } });
      const { description, ...changes } = dto;
      await this.record(tx, project, 'project.updated', {
        key: project.key,
        changes: { ...changes, ...(description === undefined ? {} : { description: 'changed' }) },
      });
    });
    return this.get(me, id);
  }

  /** For the caller alone, so it is neither audited nor told to anyone. */
  async setFavourite(me: Principal, projectId: string, favourite: boolean): Promise<void> {
    const key = { userId: me.userId, projectId };
    if (!favourite) {
      await this.prisma.projectFavourite.deleteMany({ where: key });
      return;
    }
    if (!(await this.prisma.project.count({ where: { AND: [{ id: projectId }, visibleProjects(me)] } }))) throw notFound('That project');
    await this.prisma.projectFavourite.createMany({ data: [key], skipDuplicates: true });
  }

  /** Adds someone, or changes what they may do. */
  async setMember(me: Principal, id: string, { userId, role }: SetProjectMemberDto): Promise<ProjectDto> {
    await this.prisma.$transaction(async (tx) => {
      const { project } = await lockProject(tx, me, id, 'manage');
      if (project.ownerId === userId && role !== 'MANAGER') throw ownerStays();
      const key = { projectId_userId: { projectId: id, userId } };
      const existing = await tx.projectMember.findUnique({ where: key });
      if (existing?.role === role) return;
      if (existing) {
        await tx.projectMember.update({ where: key, data: { role } });
        // Viewers do no work, so they cannot keep any.
        if (role === 'VIEWER') {
          await tx.taskAssignee.deleteMany({ where: { projectId: id, userId } });
          await tx.recurringAssignee.deleteMany({ where: { projectId: id, userId } });
          await releaseRisks(tx, id, userId);
        }
      } else {
        await this.assertAvailable(tx, me, userId);
        await tx.projectMember.create({ data: { projectId: id, userId, role } });
        await this.notifier.tell(tx, [userId], { topic: 'TASKS', by: me.userId, title: (who) => `${who} added you to ${project.name}`, link: `/projects/${id}` });
      }
      await followProject(tx, this.live, id, userId, role);
      await this.record(tx, project, 'project.member_set', { key: project.key, userId, role });
    });
    return this.get(me, id);
  }

  private tellOwner(tx: Tx, me: Principal, project: { id: string; name: string }, ownerId: string) {
    return this.notifier.tell(tx, [ownerId], { topic: 'TASKS', by: me.userId, title: (who) => `${who} made you the owner of ${project.name}`, link: `/projects/${project.id}` });
  }

  /** Also takes them off the project's tasks and open risks. */
  async removeMember(me: Principal, id: string, userId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const { project } = await lockProject(tx, me, id, 'manage');
      if (project.ownerId === userId) throw ownerStays();
      const { count } = await tx.projectMember.deleteMany({ where: { projectId: id, userId } });
      if (!count) throw notFound('That member');
      await followProject(tx, this.live, id, userId, null);
      await releaseRisks(tx, id, userId);
      await tx.taskWatcher.deleteMany({ where: { userId, task: { projectId: id } } });
      await this.record(tx, project, 'project.member_removed', { key: project.key, userId });
    });
  }

  async delivery(me: Principal, organisationId?: string): Promise<DeliverySummaryDto> {
    const visible: Prisma.ProjectWhereInput = { AND: [visibleProjects(me), { organisationId, archivedAt: null }] };
    const open: Prisma.ProjectWhereInput = { AND: [visible, STATE.OPEN] };
    const [health, projects, unassignedTasks, highRisks] = await Promise.all([
      this.prisma.project.groupBy({ by: ['health'], where: open, _count: true }),
      this.prisma.project.findMany({ where: visible, select: { id: true, status: true, organisation: true } }),
      this.prisma.task.count({ where: { project: visible, ...openTask, assignees: { none: {} } } }),
      this.prisma.risk.count({ where: { project: visible, state: 'OPEN', score: scoreOf('HIGH') } }),
    ]);
    const counts = await this.countTasks(projects.map((p) => p.id));
    const organisations = [...new Set(projects.map((p) => p.organisation.id))];
    const groups = organisations.map((id) => projects.filter((p) => p.organisation.id === id));
    const sum = (rows: typeof projects, field: 'open' | 'overdue') =>
      rows.reduce((n, p) => n + (counts.get(p.id)?.[field] ?? 0), 0);
    return {
      openProjects: health.reduce((n, h) => n + h._count, 0),
      byHealth: health.map((h) => ({ health: h.health, count: h._count })),
      openTasks: sum(projects, 'open'),
      overdueTasks: sum(projects, 'overdue'),
      unassignedTasks,
      highRisks,
      byOrganisation: groups
        .map((rows) => {
          const { id, name, colour } = rows[0]!.organisation;
          const openProjects = rows.filter((p) => OPEN.includes(p.status)).length;
          return { id, name, colour, openProjects, openTasks: sum(rows, 'open'), overdueTasks: sum(rows, 'overdue') };
        })
        .sort((a, b) => a.name.localeCompare(b.name)),
    };
  }

  private async countTasks(ids: string[]): Promise<Map<string, Counts>> {
    if (!ids.length) return new Map();
    const rows = await this.prisma.$queryRaw<Counts[]>`
      SELECT t."projectId",
        count(*) FILTER (WHERE s."category" NOT IN ('DONE', 'CANCELLED'))::int AS "open",
        count(*) FILTER (WHERE s."category" = 'DONE')::int AS "done",
        count(*) FILTER (WHERE s."category" NOT IN ('DONE', 'CANCELLED') AND t."dueDate" < ${today()}::date)::int AS "overdue"
      FROM "Task" t JOIN "WorkflowStatus" s ON s."id" = t."statusId"
      WHERE t."projectId" = ANY(${ids}::uuid[])
      GROUP BY t."projectId"`;
    return new Map(rows.map((r) => [r.projectId, r]));
  }

  /** People can only be brought into a project by someone who can already see them. */
  private async assertAvailable(tx: Tx, me: Principal, userId: string) {
    const found = await tx.user.count({
      where: { AND: [{ id: userId, status: { in: ['ACTIVE', 'INVITED'] } }, me.access.userWhere('employee.read')] },
    });
    if (!found) throw badRequest('PERSON_UNAVAILABLE', 'That person was not found among the people you work with.');
  }

  private record(tx: Tx, p: { id: string; organisationId: string }, action: string, metadata: Prisma.InputJsonObject) {
    return this.audit.record(tx, { action, resourceType: 'project', resourceId: p.id, organisationId: p.organisationId, metadata });
  }
}

export const sprintState = (s: { startedAt: Date | null; completedAt: Date | null }): SprintState =>
  s.completedAt ? 'COMPLETED' : s.startedAt ? 'ACTIVE' : 'PLANNED';

const releaseRisks = (tx: Tx, projectId: string, ownerId: string) => tx.risk.updateMany({ where: { projectId, ownerId, state: 'OPEN' }, data: { ownerId: null } });

const ownerStays = () => conflict('OWNER_STAYS', 'Choose another owner first.');

export const toDate = (value: string | null | undefined) => (value ? new Date(value) : null);

export function assertDates({ startDate, dueDate }: { startDate: Date | null; dueDate: Date | null }) {
  if (startDate && dueDate && startDate > dueDate) throw badRequest('INVALID_DATES', 'The due date is before the start date.');
}

function toMilestone({ id, name, description, dueDate, completedAt, tasks }: Milestone): MilestoneDto {
  return {
    id,
    name,
    description,
    dueDate,
    completedAt,
    overdue: !completedAt && dueDate < today(),
    ...tally(tasks),
  };
}

function tally(tasks: Milestone['tasks']) {
  const open = tasks.filter((t) => !isClosed(t.status.category));
  return {
    openTasks: open.length,
    doneTasks: tasks.filter((t) => t.status.category === 'DONE').length,
    overdueTasks: open.filter((t) => t.dueDate && t.dueDate < today()).length,
  };
}

function toSummary(p: Summary, counts?: Counts): ProjectSummaryDto {
  return {
    id: p.id,
    key: p.key,
    name: p.name,
    about: p.description.length > 160 ? `${p.description.slice(0, 159)}…` : p.description,
    organisation: { id: p.organisation.id, name: p.organisation.name, colour: p.organisation.colour },
    departmentName: p.department?.name ?? null,
    owner: toPersonRef(p.owner),
    status: p.status,
    health: p.health,
    startDate: p.startDate,
    dueDate: p.dueDate,
    archived: p.archivedAt !== null,
    openTasks: counts?.open ?? 0,
    doneTasks: counts?.done ?? 0,
    overdueTasks: counts?.overdue ?? 0,
  };
}

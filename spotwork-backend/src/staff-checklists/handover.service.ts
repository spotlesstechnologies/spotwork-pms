import { Injectable } from '@nestjs/common';
import type { Principal } from '../access/decorators.js';
import { AuditService } from '../audit/audit.service.js';
import { AppError, badRequest, notFound } from '../common/errors.js';
import { personRefSelect, toPersonRef } from '../common/person.dto.js';
import type { Prisma } from '../generated/prisma/client.js';
import { EmployeesService } from '../people/employees.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { visibleProjects } from '../projects/project-access.js';
import { ProjectsService } from '../projects/projects.service.js';
import { TasksService } from '../projects/tasks.service.js';
import { openTask } from '../projects/workflow.js';
import type { HandoverDto, HandOverDto, HandoverResultDto } from './staff-checklists.dto.js';
import { looksAfter } from './staff-checklists.service.js';

/**
 * Passes on what someone leaves behind. Each thing goes through the service that
 * always changes it, with the rights of whoever asks, so HR moves people and the
 * managers of projects move work. What could not be moved is named.
 */
@Injectable()
export class HandoverService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly employees: EmployeesService,
    private readonly projects: ProjectsService,
    private readonly tasks: TasksService,
    private readonly audit: AuditService,
  ) {}

  async get(me: Principal, id: string): Promise<HandoverDto> {
    const { userId, user, day } = await this.open(me, id);
    const p = this.prisma;
    const reports: Prisma.UserWhereInput = { profile: { managerId: userId }, status: { not: 'DEACTIVATED' } };
    const projects: Prisma.ProjectWhereInput = { ownerId: userId, archivedAt: null };
    const tasks: Prisma.TaskWhereInput = { ...openTask, project: { archivedAt: null }, assignees: { some: { userId } } };
    const [people, allPeople, own, allOwn, openTasks, allTasks, requests, automations, equipment] = await Promise.all([
      p.user.findMany({ where: { AND: [reports, me.access.userWhere('employee.read')] }, select: personRefSelect.select, orderBy: { id: 'asc' } }),
      p.user.count({ where: reports }),
      p.project.findMany({ where: { AND: [projects, visibleProjects(me)] }, select: { id: true, key: true, name: true }, orderBy: { name: 'asc' } }),
      p.project.count({ where: projects }),
      p.task.count({ where: { AND: [tasks, { project: visibleProjects(me) }] } }),
      p.task.count({ where: tasks }),
      p.workRequest.count({ where: { approverId: userId, status: 'PENDING' } }),
      p.automation.count({ where: { ownerId: userId, enabledAt: { not: null } } }),
      p.equipment.findMany({ where: { loans: { some: { userId, returnedOn: null } } }, select: { id: true, tag: true, name: true }, orderBy: { tag: 'asc' } }),
    ]);
    return {
      person: toPersonRef(user),
      day,
      reports: people.flatMap((u) => toPersonRef(u) ?? []),
      hiddenReports: allPeople - people.length,
      projects: own,
      hiddenProjects: allOwn - own.length,
      openTasks,
      hiddenTasks: allTasks - openTasks,
      requests,
      automations,
      equipment,
    };
  }

  async pass(me: Principal, id: string, dto: HandOverDto): Promise<HandoverResultDto> {
    const { userId } = await this.open(me, id);
    const { toId } = dto;
    const found = await this.prisma.user.count({ where: { AND: [{ id: toId, status: 'ACTIVE' }, { id: { not: userId } }, me.access.userWhere('employee.read')] } });
    if (!found) throw badRequest('INVALID_PERSON', 'Choose a colleague who works here and can sign in.');
    const result: HandoverResultDto = { reports: 0, projects: 0, tasks: 0, left: [] };
    const attempt = async (what: string, work: () => Promise<unknown>) => {
      try {
        await work();
        return true;
      } catch (error) {
        if (!(error instanceof AppError)) throw error;
        result.left.push({ what, reason: error.message });
        return false;
      }
    };

    if (dto.reports) {
      const people = await this.prisma.user.findMany({ where: { AND: [{ profile: { managerId: userId }, status: { not: 'DEACTIVATED' } }, me.access.userWhere('employee.read')] }, select: personRefSelect.select, orderBy: { id: 'asc' } });
      for (const u of people) {
        if (await attempt(`${u.profile!.firstName} ${u.profile!.lastName}`, () => this.employees.update(me, u.id, { managerId: toId }))) result.reports++;
      }
    }
    if (dto.projects) {
      const own = await this.prisma.project.findMany({ where: { AND: [{ ownerId: userId, archivedAt: null }, visibleProjects(me)] }, include: { members: { where: { userId: toId } } }, orderBy: { name: 'asc' } });
      for (const project of own) {
        const moved = await attempt(project.name, async () => {
          if (!project.members.length) await this.projects.setMember(me, project.id, { userId: toId, role: 'MANAGER' });
          await this.projects.update(me, project.id, { ownerId: toId });
        });
        if (moved) result.projects++;
      }
    }
    if (dto.tasks) await this.passTasks(me, userId, toId, result, attempt);
    await this.audit.record(this.prisma, {
      action: 'staff_checklist.handed_over',
      resourceType: 'user',
      resourceId: userId,
      organisationId: (await this.prisma.membership.findFirst({ where: { userId, isPrimary: true }, select: { organisationId: true } }))?.organisationId,
      metadata: { toId, reports: result.reports, projects: result.projects, tasks: result.tasks, left: result.left.length },
    });
    return result;
  }

  private async passTasks(me: Principal, fromId: string, toId: string, result: HandoverResultDto, attempt: (what: string, work: () => Promise<unknown>) => Promise<boolean>) {
    const rows = await this.prisma.task.findMany({
      where: { AND: [{ ...openTask, assignees: { some: { userId: fromId } } }, { project: { archivedAt: null } }, { project: visibleProjects(me) }] },
      select: { id: true, assignees: { select: { userId: true } }, project: { select: { id: true, name: true, members: { where: { userId: toId } } } } },
      orderBy: { id: 'asc' },
    });
    for (const project of new Map(rows.map((r) => [r.project.id, r.project])).values()) {
      const tasks = rows.filter((r) => r.project.id === project.id);
      const role = project.members[0]?.role;
      const what = `${tasks.length === 1 ? '1 task' : `${tasks.length} tasks`} in ${project.name}`;
      // Viewers do no work, so they are made members first.
      if ((!role || role === 'VIEWER') && !(await attempt(what, () => this.projects.setMember(me, project.id, { userId: toId, role: 'MEMBER' })))) continue;
      const groups = new Map<string, { ids: string[]; assigneeIds: string[] }>();
      for (const task of tasks) {
        const assigneeIds = [...new Set(task.assignees.map((a) => (a.userId === fromId ? toId : a.userId)))].sort();
        const group = groups.get(assigneeIds.join()) ?? { ids: [], assigneeIds };
        group.ids.push(task.id);
        groups.set(assigneeIds.join(), group);
      }
      for (const group of groups.values()) {
        const { changed, left } = await this.tasks.bulk(me, group);
        result.tasks += changed;
        result.left.push(...left.map((l) => ({ what: l.ref ?? 'A task', reason: l.reason })));
      }
    }
  }

  /** For whoever looks after the checklist, and the line manager of the person. */
  private async open(me: Principal, id: string) {
    const row = await this.prisma.staffChecklist.findFirst({
      where: { id, kind: 'LEAVING', closedAt: null, OR: [looksAfter(me), { user: { profile: { managerId: me.userId } } }] },
      include: { user: personRefSelect },
    });
    if (!row) throw notFound('That checklist');
    return row;
  }
}

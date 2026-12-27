import { Injectable } from '@nestjs/common';
import type { Principal } from '../access/decorators.js';
import { AuditService } from '../audit/audit.service.js';
import { addDays, today } from '../common/company-day.js';
import { badRequest, conflict, notFound } from '../common/errors.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';
import type { CalendarDto, CalendarQuery, CreateLabelDto, CreateMilestoneDto, UpdateLabelDto, UpdateMilestoneDto } from './planning.dto.js';
import { lockProject, visibleProjects } from './project-access.js';
import { cardInclude, toCard } from './tasks.service.js';

const MAX_LABELS = 50;
const MAX_CALENDAR_TASKS = 1000;

/** Milestones, labels and the calendar. Reading them comes with the project. */
@Injectable()
export class PlanningService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async createMilestone(me: Principal, projectId: string, dto: CreateMilestoneDto): Promise<void> {
    await this.change(me, projectId, 'project.milestone_created', async (tx) => {
      await this.assertFree(tx.milestone, projectId, dto.name);
      await tx.milestone.create({ data: { ...dto, dueDate: new Date(dto.dueDate), projectId } });
      return { name: dto.name, dueDate: dto.dueDate };
    });
  }

  async updateMilestone(me: Principal, projectId: string, id: string, dto: UpdateMilestoneDto): Promise<void> {
    await this.change(me, projectId, 'project.milestone_updated', async (tx) => {
      const found = await tx.milestone.findFirst({ where: { id, projectId } });
      if (!found) throw notFound('That milestone');
      if (dto.name) await this.assertFree(tx.milestone, projectId, dto.name, id);
      const { completed, dueDate, ...data } = dto;
      await tx.milestone.update({
        where: { id },
        data: {
          ...data,
          ...(dueDate ? { dueDate: new Date(dueDate) } : {}),
          ...(completed === undefined ? {} : { completedAt: completed ? (found.completedAt ?? new Date()) : null }),
        },
      });
      const { description, ...changes } = dto;
      return { name: found.name, changes: { ...changes, ...(description === undefined ? {} : { description: 'changed' }) } };
    });
  }

  /** Its tasks stay in the project, without a milestone. */
  async deleteMilestone(me: Principal, projectId: string, id: string): Promise<void> {
    await this.change(me, projectId, 'project.milestone_deleted', async (tx) => {
      const found = await tx.milestone.findFirst({ where: { id, projectId } });
      if (!found) throw notFound('That milestone');
      const { count } = await tx.task.updateMany({ where: { milestoneId: id }, data: { milestoneId: null } });
      await tx.milestone.delete({ where: { id } });
      return { name: found.name, tasks: count };
    });
  }

  async createLabel(me: Principal, projectId: string, dto: CreateLabelDto): Promise<void> {
    await this.change(me, projectId, 'project.label_created', async (tx) => {
      await this.assertFree(tx.label, projectId, dto.name);
      if ((await tx.label.count({ where: { projectId } })) >= MAX_LABELS) {
        throw conflict('TOO_MANY_LABELS', `A project can have ${MAX_LABELS} labels. Delete one you no longer use.`);
      }
      await tx.label.create({ data: { ...dto, projectId } });
      return { name: dto.name };
    });
  }

  async updateLabel(me: Principal, projectId: string, id: string, dto: UpdateLabelDto): Promise<void> {
    await this.change(me, projectId, 'project.label_updated', async (tx) => {
      const found = await tx.label.findFirst({ where: { id, projectId } });
      if (!found) throw notFound('That label');
      if (dto.name) await this.assertFree(tx.label, projectId, dto.name, id);
      await tx.label.update({ where: { id }, data: dto });
      return { name: found.name, changes: { ...dto } };
    });
  }

  /** Also takes it off every task. */
  async deleteLabel(me: Principal, projectId: string, id: string): Promise<void> {
    await this.change(me, projectId, 'project.label_deleted', async (tx) => {
      const found = await tx.label.findFirst({ where: { id, projectId } });
      if (!found) throw notFound('That label');
      await tx.label.delete({ where: { id } });
      return { name: found.name };
    });
  }

  async calendar(me: Principal, q: CalendarQuery): Promise<CalendarDto> {
    const range = { gte: new Date(q.from), lte: new Date(q.to) };
    if (range.gte > range.lte || addDays(range.gte, 62) < range.lte) {
      throw badRequest('INVALID_RANGE', 'Ask for between 1 and 62 days, earliest first.');
    }
    const project: Prisma.ProjectWhereInput = {
      AND: [
        visibleProjects(me),
        // One project's own calendar still works after it is archived.
        q.projectId ? { id: q.projectId } : { archivedAt: null },
        { organisationId: q.organisationId },
      ],
    };
    const [tasks, milestones] = await Promise.all([
      this.prisma.task.findMany({
        where: {
          project,
          dueDate: range,
          status: { category: { not: 'CANCELLED' } },
          ...(q.mine ? { assignees: { some: { userId: me.userId } } } : {}),
        },
        include: cardInclude,
        orderBy: [{ dueDate: 'asc' }, { priority: 'desc' }, { id: 'asc' }],
        take: MAX_CALENDAR_TASKS + 1,
      }),
      this.prisma.milestone.findMany({
        where: {
          project: q.mine ? { AND: [project, { members: { some: { userId: me.userId } } }] } : project,
          dueDate: range,
        },
        include: { project: cardInclude.project },
        orderBy: [{ dueDate: 'asc' }, { name: 'asc' }],
      }),
    ]);
    return {
      tasks: tasks.slice(0, MAX_CALENDAR_TASKS).map(toCard),
      milestones: milestones.map((m) => ({
        id: m.id,
        name: m.name,
        project: { id: m.project.id, key: m.project.key, name: m.project.name, colour: m.project.organisation.colour },
        dueDate: m.dueDate,
        completed: m.completedAt !== null,
        overdue: !m.completedAt && m.dueDate < today(),
      })),
      truncated: tasks.length > MAX_CALENDAR_TASKS,
    };
  }

  /** Runs one change under the project's lock and records it. */
  private async change(me: Principal, projectId: string, action: string, work: (tx: Tx) => Promise<Prisma.InputJsonObject>) {
    await this.prisma.$transaction(async (tx) => {
      const { project } = await lockProject(tx, me, projectId, 'plan');
      const metadata = { key: project.key, ...(await work(tx)) };
      await this.audit.record(tx, { action, resourceType: 'project', resourceId: projectId, organisationId: project.organisationId, metadata });
    });
  }

  /** "Design" and "design" would look like the same thing. Safe under the project's lock. */
  private async assertFree(table: Tx['milestone'] | Tx['label'], projectId: string, name: string, except?: string) {
    const count = (table as Tx['label']).count({ where: { projectId, name: { equals: name, mode: 'insensitive' }, id: { not: except } } });
    if (await count) throw conflict('ALREADY_EXISTS', 'This project already has one with that name.');
  }
}

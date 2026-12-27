import { Inject, Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import type { Principal } from '../access/decorators.js';
import { addDays, today } from '../common/company-day.js';
import { badRequest, conflict, notFound } from '../common/errors.js';
import { personRefSelect, toPersonRef } from '../common/person.dto.js';
import { ENV, type Env } from '../config/env.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';
import { PlanChange } from './plan-change.js';
import { visibleProjects } from './project-access.js';
import { advance, onOrAfter, type Rule } from './recurrence.js';
import type { CreateRecurringTaskDto, RecurringTaskDto, RecurringTaskListDto, UpdateRecurringTaskDto } from './recurring.dto.js';
import { TasksService } from './tasks.service.js';

const MAX_PER_PROJECT = 50;
const CHECK_EVERY = 10 * 60_000;

const include = {
  assignees: { select: { member: { select: { role: true, user: { select: { ...personRefSelect.select, status: true } } } } } },
} satisfies Prisma.RecurringTaskInclude;
type Row = Prisma.RecurringTaskGetPayload<{ include: typeof include }>;

/** Projects that are finished, on hold or archived create nothing. */
const ready = () =>
  ({ pausedAt: null, nextDate: { lte: today() }, project: { archivedAt: null, status: { in: ['PLANNING', 'ACTIVE'] } } }) satisfies Prisma.RecurringTaskWhereInput;

/** Work that comes round again. Managers set it up; the tasks it creates are ordinary ones. */
@Injectable()
export class RecurringService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger('RecurringTasks');
  private timer?: NodeJS.Timeout;

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly prisma: PrismaService,
    private readonly plan: PlanChange,
    private readonly tasks: TasksService,
  ) {}

  onApplicationBootstrap() {
    // Tests call `run` themselves.
    if (this.env.NODE_ENV === 'test') return;
    const check = () => void this.run().catch((error: unknown) => this.logger.error(error));
    this.timer = setInterval(check, CHECK_EVERY).unref();
    setTimeout(check, 5_000).unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  async list(me: Principal, projectId: string): Promise<RecurringTaskListDto> {
    if (!(await this.prisma.project.count({ where: { AND: [{ id: projectId }, visibleProjects(me)] } }))) throw notFound('That project');
    const rows = await this.prisma.recurringTask.findMany({ where: { projectId }, include, orderBy: [{ title: 'asc' }, { id: 'asc' }] });
    return { items: rows.map(toDto), total: rows.length };
  }

  async create(me: Principal, projectId: string, dto: CreateRecurringTaskDto): Promise<void> {
    const { assigneeIds = [], startDate, endDate, ...data } = dto;
    const rule = { frequency: dto.frequency, every: dto.every ?? 1, startDate: new Date(startDate) };
    const end = endDate ? new Date(endDate) : null;
    assertRule(rule, end);
    if (rule.startDate < today()) throw badRequest('INVALID_DATES', 'Start today or later.');
    await this.plan.run(me, projectId, 'project.recurring_created', async (tx) => {
      if ((await tx.recurringTask.count({ where: { projectId } })) >= MAX_PER_PROJECT) {
        throw conflict('TOO_MANY_RECURRING', `A project can have ${MAX_PER_PROJECT} repeating tasks. Delete one you no longer need.`);
      }
      await this.tasks.assertAble(tx, projectId, assigneeIds);
      await tx.recurringTask.create({
        data: {
          ...data,
          ...rule,
          projectId,
          endDate: end,
          nextDate: within(onOrAfter(rule, rule.startDate), end),
          createdById: me.userId,
          assignees: { create: assigneeIds.map((userId) => ({ userId, projectId })) },
        },
      });
      return { title: dto.title, frequency: dto.frequency, every: rule.every };
    });
    await this.run(projectId);
  }

  async update(me: Principal, projectId: string, id: string, dto: UpdateRecurringTaskDto): Promise<void> {
    await this.plan.run(me, projectId, 'project.recurring_updated', async (tx) => {
      const found = await this.find(tx, projectId, id);
      const { assigneeIds, startDate, endDate, paused, ...data } = dto;
      const rule: Rule = {
        frequency: dto.frequency ?? found.frequency,
        every: dto.every ?? found.every,
        startDate: startDate ? new Date(startDate) : found.startDate,
      };
      const end = endDate === undefined ? found.endDate : endDate ? new Date(endDate) : null;
      assertRule(rule, end);
      if (rule.startDate.getTime() !== found.startDate.getTime() && rule.startDate < today()) throw badRequest('INVALID_DATES', 'Start today or later.');
      const resumed = paused === false && found.pausedAt !== null;
      const rescheduled =
        rule.frequency !== found.frequency ||
        rule.every !== found.every ||
        rule.startDate.getTime() !== found.startDate.getTime() ||
        end?.getTime() !== found.endDate?.getTime();
      // Never a second task for a day that already has one, and none for days gone by.
      const from = found.lastDate && found.lastDate >= today() ? addDays(found.lastDate, 1) : today();
      if (assigneeIds) {
        await this.tasks.assertAble(tx, projectId, assigneeIds);
        await tx.recurringAssignee.deleteMany({ where: { recurringId: id } });
        await tx.recurringAssignee.createMany({ data: assigneeIds.map((userId) => ({ recurringId: id, userId, projectId })) });
      }
      await tx.recurringTask.update({
        where: { id },
        data: {
          ...data,
          ...rule,
          endDate: end,
          ...(resumed || rescheduled ? { nextDate: within(onOrAfter(rule, from), end) } : {}),
          ...(paused === undefined ? {} : { pausedAt: paused ? (found.pausedAt ?? new Date()) : null }),
        },
      });
      const { description, ...changes } = dto;
      return { title: found.title, changes: { ...changes, ...(description === undefined ? {} : { description: 'changed' }) } };
    });
    await this.run(projectId);
  }

  /** The tasks it has created stay. */
  async remove(me: Principal, projectId: string, id: string): Promise<void> {
    await this.plan.run(me, projectId, 'project.recurring_deleted', async (tx) => {
      const { title } = await this.find(tx, projectId, id);
      await tx.recurringTask.delete({ where: { id } });
      return { title };
    });
  }

  /** Creates every task whose day has come. Safe to run on several servers at once. */
  async run(projectId?: string): Promise<number> {
    const due = await this.prisma.recurringTask.findMany({ where: { ...ready(), projectId }, select: { id: true, projectId: true }, orderBy: { id: 'asc' } });
    let created = 0;
    for (const rule of due) {
      try {
        if (await this.createNext(rule.id, rule.projectId)) created++;
      } catch (error) {
        // One that fails must not hold up the others. It is tried again next time.
        this.logger.error(error);
      }
    }
    return created;
  }

  private async createNext(id: string, projectId: string): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "Project" WHERE "id" = ${projectId}::uuid FOR UPDATE`;
      // Looked up again under the lock: another server may have just done it.
      const row = await tx.recurringTask.findFirst({ where: { id, ...ready() }, include });
      if (!row?.nextDate) return false;
      const until = row.endDate && row.endDate < today() ? row.endDate : today();
      const { day, next } = advance(row, row.nextDate, until);
      const people = row.assignees.map((a) => a.member).filter((m) => m.role !== 'VIEWER' && m.user.status !== 'SUSPENDED' && m.user.status !== 'DEACTIVATED');
      const start = await this.tasks.startStatus(tx, projectId);
      await this.tasks.insert(tx, null, start.id, {
        projectId,
        title: row.title,
        description: row.description,
        priority: row.priority,
        startDate: day,
        dueDate: row.dueInDays === null ? null : addDays(day, row.dueInDays),
        recurringId: id,
        creatorId: row.createdById,
        ...(await this.tasks.enter(tx, projectId, null, start.category)),
      }, { assigneeIds: people.map((m) => m.user.id), field: 'recurring' });
      await tx.recurringTask.update({ where: { id }, data: { lastDate: day, nextDate: within(next, row.endDate) } });
      return true;
    });
  }

  private async find(tx: Tx, projectId: string, id: string) {
    const found = await tx.recurringTask.findFirst({ where: { id, projectId } });
    if (!found) throw notFound('That repeating task');
    return found;
  }
}

const within = (day: Date, end: Date | null) => (end && day > end ? null : day);

function assertRule({ frequency, every, startDate }: Rule, end: Date | null) {
  if (frequency === 'WEEKDAYS' && every !== 1) throw badRequest('INVALID_RULE', 'Every weekday cannot skip any. Choose another frequency.');
  if (end && end < startDate) throw badRequest('INVALID_DATES', 'It ends before it starts.');
}

const toDto = (r: Row): RecurringTaskDto => ({
  id: r.id,
  title: r.title,
  description: r.description,
  priority: r.priority,
  frequency: r.frequency,
  every: r.every,
  startDate: r.startDate,
  endDate: r.endDate,
  nextDate: r.nextDate,
  dueInDays: r.dueInDays,
  paused: r.pausedAt !== null,
  assignees: r.assignees.flatMap((a) => toPersonRef(a.member.user) ?? []),
});

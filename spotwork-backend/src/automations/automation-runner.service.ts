import { Inject, Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { AccessService } from '../access/access.service.js';
import type { Principal } from '../access/decorators.js';
import { addDays, dayOf, minuteOfDay, today } from '../common/company-day.js';
import { AppError, conflict } from '../common/errors.js';
import { withContext } from '../common/request-context.js';
import { ENV, type Env } from '../config/env.js';
import type { Prisma, WorkEvent } from '../generated/prisma/client.js';
import { NotifierService } from '../notifications/notifier.service.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';
import { rightsInclude, rightsOn, visibleProjects } from '../projects/project-access.js';
import { TasksService } from '../projects/tasks.service.js';
import { blockedTask, openTask, overdueTask } from '../projects/workflow.js';
import { DEEPEST, fill, hasTask, holds, lastDue } from './automation-rules.js';
import type { AutomationActionDto } from './automations.dto.js';
import { AutomationsService, settingsOf } from './automations.service.js';

const EVERY = 60_000;
const BATCH = 20;
const MORNING = 8 * 60;
/** Older things are not brought up by an automation that is new. */
const LOOK_BACK = 7;
const MOST_FAILURES = 10;
/** Minutes to wait after a fault of SpotWork's own. What a rule forbids is not tried again by itself. */
const WAITS = [1, 10];
const KEEP_DAYS = 90;

type Run = Prisma.AutomationRunGetPayload<{ include: { automation: { include: { project: true } } } }>;
type NewRun = Prisma.AutomationRunCreateManyInput;

/**
 * Runs automations through the same services as the screens, with the rights
 * that whoever answers for them has at that moment. Any number of servers may
 * run it: a run is claimed by one, and the same thing sets a rule off once.
 */
@Injectable()
export class AutomationRunnerService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger('Automations');
  private timers: NodeJS.Timeout[] = [];
  private busy = false;

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly notifier: NotifierService,
    private readonly tasks: TasksService,
    private readonly automations: AutomationsService,
  ) {}

  onApplicationBootstrap() {
    // Tests call these themselves.
    if (this.env.NODE_ENV === 'test') return;
    const every = (ms: number, work: () => Promise<unknown>) => this.timers.push(setInterval(() => void work().catch((e: unknown) => this.logger.error(e)), ms).unref());
    every(EVERY, () => this.lookAtDates().then(() => this.work()));
    every(3_600_000, () => this.prisma.automationRun.deleteMany({ where: { createdAt: { lt: addDays(new Date(), -KEEP_DAYS) }, state: { not: 'WAITING' } } }));
  }
  onModuleDestroy() {
    this.timers.forEach(clearInterval);
  }

  /** Finds the rules for what has just happened. In the transaction that marks the events as handled, so none is lost or taken twice. */
  async take(tx: Tx, events: WorkEvent[]): Promise<void> {
    const shallow = events.filter((e) => e.depth < DEEPEST);
    const requestIds = shallow.filter((e) => e.kind === 'request.approved').flatMap((e) => e.requestId ?? []);
    // One stage of several is not an approval yet.
    const requests = await tx.workRequest.findMany({ where: { id: { in: requestIds }, status: 'APPROVED', type: { confidential: false } }, select: { id: true, typeId: true } });
    const rules = await tx.automation.findMany({
      where: { enabledAt: { not: null }, project: { archivedAt: null }, OR: [{ kind: { in: [...new Set(shallow.map((e) => e.kind))] }, projectId: { in: shallow.flatMap((e) => e.projectId ?? []) } }, ...(requests.length ? [{ kind: 'request.approved' }] : [])] },
    });
    if (!rules.length) return;
    const statuses = new Map((await tx.workflowStatus.findMany({ where: { projectId: { in: rules.map((r) => r.projectId) } }, select: { id: true, name: true } })).map((s) => [s.id, s.name]));
    const runs = rules.flatMap((r): NewRun[] => {
      const { trigger } = settingsOf(r);
      if (r.kind === 'request.approved') {
        return requests.filter((q) => q.typeId === trigger.requestTypeId).map((q) => ({ automationId: r.id, key: q.id, requestId: q.id }));
      }
      return shallow
        .filter((e) => e.kind === r.kind && e.projectId === r.projectId && (!trigger.statusId || statuses.get(trigger.statusId) === e.to))
        .map((e) => ({ automationId: r.id, key: e.id, taskId: e.taskId, depth: e.depth + 1 }));
    });
    await tx.automationRun.createMany({ data: runs, skipDuplicates: true });
  }

  /** What no event tells of: a date that came closer or went by, and the clock. */
  async lookAtDates(now = new Date()): Promise<void> {
    const rules = await this.prisma.automation.findMany({ where: { kind: { in: ['task.dueSoon', 'task.overdue', 'task.blocked', 'milestone.late', 'schedule'] }, enabledAt: { not: null }, project: { archivedAt: null, status: { in: ['PLANNING', 'ACTIVE'] } } } });
    const day = today();
    const data: NewRun[] = [];
    for (const r of rules) {
      const { trigger } = settingsOf(r);
      const { projectId } = r;
      if (r.kind === 'schedule') {
        const at = lastDue(trigger, now);
        if (at && at >= r.enabledAt!) data.push({ automationId: r.id, key: at.toISOString() });
        continue;
      }
      // Nobody is woken at midnight.
      if (minuteOfDay() < MORNING && this.env.NODE_ENV !== 'test') continue;
      const days = trigger.days ?? 1;
      const add = (id: string, key: string) => data.push({ automationId: r.id, key: `${id}:${key}`, taskId: id });
      const dated = (where: Prisma.DateTimeNullableFilter) => this.prisma.task.findMany({ where: { ...openTask, projectId, dueDate: where }, select: { id: true, dueDate: true }, orderBy: { dueDate: 'asc' }, take: 200 });
      if (r.kind === 'task.dueSoon') for (const t of await dated({ gte: day, lte: addDays(day, days) })) add(t.id, dateKey(t.dueDate!));
      if (r.kind === 'task.overdue') for (const t of await dated({ gte: addDays(day, -days - LOOK_BACK), lte: addDays(day, -days) })) add(t.id, dateKey(t.dueDate!));
      if (r.kind === 'task.blocked') {
        const quiet = await this.prisma.task.findMany({
          where: { ...blockedTask, projectId, activity: { none: { createdAt: { gt: addDays(now, -days) } } } },
          select: { id: true, activity: { orderBy: { id: 'desc' }, take: 1, select: { id: true } } },
          take: 200,
        });
        // Once for each time it goes quiet.
        for (const t of quiet) add(t.id, t.activity[0]?.id ?? '');
      }
      if (r.kind === 'milestone.late') {
        const late = await this.prisma.milestone.findMany({ where: { projectId, completedAt: null, dueDate: { lt: day, gte: addDays(day, -LOOK_BACK) } } });
        data.push(...late.map((m) => ({ automationId: r.id, key: `${m.id}:${dateKey(m.dueDate)}`, milestoneId: m.id })));
      }
    }
    if (data.length) await this.prisma.automationRun.createMany({ data, skipDuplicates: true });
  }

  /** Does everything that is waiting. */
  async work(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      for (;;) {
        // Taken for five minutes, in case this server stops in the middle.
        const taken = await this.prisma.$queryRaw<{ id: string }[]>`
          UPDATE "AutomationRun" SET "nextAt" = now() + interval '5 minutes', "tries" = "tries" + 1
          WHERE "id" IN (SELECT "id" FROM "AutomationRun" WHERE "state" = 'WAITING' AND "nextAt" <= now() ORDER BY "id" LIMIT ${BATCH} FOR UPDATE SKIP LOCKED)
          RETURNING "id"`;
        if (!taken.length) return;
        const runs = await this.prisma.automationRun.findMany({ where: { id: { in: taken.map((t) => t.id) } }, include: { automation: { include: { project: true } } }, orderBy: { id: 'asc' } });
        for (const run of runs) await this.one(run);
      }
    } finally {
      this.busy = false;
    }
  }

  private async one(run: Run): Promise<void> {
    const { automation: rule } = run;
    if (!rule.enabledAt) return this.end(run, 'SKIPPED', 'The automation was switched off meanwhile.');
    try {
      const done = await withContext({ automation: { name: rule.name, depth: run.depth } }, () => this.execute(run));
      await this.end(run, done ? 'DONE' : 'SKIPPED', done ? '' : 'The conditions were not met.');
    } catch (error) {
      const expected = error instanceof AppError;
      if (!expected) this.logger.error(error);
      const wait = expected ? undefined : WAITS[run.tries - 1];
      const words = expected ? error.message : 'Something went wrong on our side.';
      if (wait) await this.prisma.automationRun.update({ where: { id: run.id }, data: { error: words, nextAt: new Date(Date.now() + wait * 60_000) } });
      else await this.end(run, 'FAILED', words.slice(0, 300));
    }
  }

  private async end(run: Run, state: 'DONE' | 'SKIPPED' | 'FAILED', error: string): Promise<void> {
    const { automation: rule } = run;
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.automationRun.updateMany({ where: { id: run.id }, data: { state, error, doneAt: new Date() } });
      if (!count || state === 'SKIPPED') return;
      if (state === 'DONE') {
        await tx.automation.updateMany({ where: { id: rule.id, failures: { gt: 0 } }, data: { failures: 0 } });
        return;
      }
      const { failures } = await tx.automation.update({ where: { id: rule.id }, data: { failures: { increment: 1 } } });
      const off = failures >= MOST_FAILURES;
      if (off) await tx.automation.update({ where: { id: rule.id }, data: { enabledAt: null, version: { increment: 1 } } });
      // The first in a row, and the last. Not each of them.
      if (failures === 1 || off) await this.notifier.tell(tx, [rule.ownerId], { topic: 'TASKS', title: off ? `The automation ${rule.name} was switched off, because it failed ten times in a row` : `The automation ${rule.name} failed`, detail: error, link: `/projects/${rule.projectId}?view=automations` });
    });
  }

  /** False when the conditions do not hold. */
  private async execute(run: Run): Promise<boolean> {
    const { automation: rule } = run;
    const { trigger, conditions, actions } = settingsOf(rule);
    const owner = await this.prisma.user.findUniqueOrThrow({ where: { id: rule.ownerId }, select: { id: true, email: true, status: true } });
    const me: Principal = { userId: owner.id, email: owner.email, sessionId: '', client: 'WORKSPACE', access: await this.access.contextFor(this.prisma, owner.id) };
    const project = await this.prisma.project.findFirst({ where: { AND: [{ id: rule.projectId }, visibleProjects(me)] }, include: rightsInclude(me) });
    if (owner.status !== 'ACTIVE' || !project || !rightsOn(me, project).canManage) throw conflict('OWNER_GONE', 'Whoever answers for this automation no longer manages the project. Another manager can switch it off and on again to take it over.');
    // A status, label or person may have gone since it was written.
    if (!run.steps.length) await this.automations.check(this.prisma, me, rule.projectId, { trigger, conditions, actions });

    const task = run.taskId ? await this.prisma.task.findFirst({ where: { id: run.taskId, projectId: rule.projectId }, include: { labels: true, assignees: true, status: true } }) : null;
    if (hasTask(trigger.kind) && !task) throw conflict('TASK_GONE', 'The task no longer exists.');
    // A repeat goes on with what was begun, whatever its first steps have changed.
    if (task && !run.steps.length && !holds(conditions, { priority: task.priority, type: task.type, labelIds: task.labels.map((l) => l.labelId), assigned: task.assignees.length > 0 })) return false;
    const milestone = run.milestoneId ? await this.prisma.milestone.findUnique({ where: { id: run.milestoneId } }) : null;
    const request = run.requestId ? await this.prisma.workRequest.findUnique({ where: { id: run.requestId } }) : null;
    const ref = task ? `${project.key}-${task.number}` : undefined;
    const words = (text: string) => fill(text, { task: ref, project: project.name, milestone: milestone?.name, request: request ? `#${request.number} ${request.title}` : undefined });
    const link = ref ? `/tasks/${ref}` : `/projects/${project.id}?view=${milestone ? 'milestones' : 'overview'}`;

    for (const [i, a] of actions.entries()) {
      if (i < run.steps.length) continue;
      const step = await this.act(me, a, { run, i, project, task, words, link });
      run.steps.push(step.slice(0, 300));
      await this.prisma.automationRun.update({ where: { id: run.id }, data: { steps: run.steps } });
    }
    return true;
  }

  private async act(me: Principal, a: AutomationActionDto, { run, i, project, task, words, link }: {
    run: Run;
    i: number;
    project: { id: string; name: string; ownerId: string };
    task: { id: string; title: string; creatorId: string | null; statusId: string; assignees: { userId: string }[] } | null;
    words: (text: string) => string;
    link: string;
  }): Promise<string> {
    const userIds = a.userIds ?? [];
    if (a.kind === 'ASSIGN') {
      const { assignees } = await this.prisma.task.findUniqueOrThrow({ where: { id: task!.id }, select: { assignees: true } });
      const all = a.replace ? userIds : [...new Set([...assignees.map((x) => x.userId), ...userIds])];
      const updated = await this.tasks.update(me, task!.id, { assigneeIds: all });
      return `Given to ${updated.assignees.map((p) => `${p.firstName} ${p.lastName}`).join(', ')}`;
    }
    if (a.kind === 'STATUS') {
      const now = await this.prisma.task.findUniqueOrThrow({ where: { id: task!.id }, include: { status: true } });
      if (now.statusId === a.statusId) return `It was in ${now.status.name} already`;
      return `Moved to ${(await this.tasks.move(me, task!.id, { statusId: a.statusId! })).status.name}`;
    }
    if (a.kind === 'PRIORITY') {
      await this.tasks.update(me, task!.id, { priority: a.priority });
      return `Priority set to ${a.priority!.toLowerCase()}`;
    }
    if (a.kind === 'COMMENT') {
      await this.tasks.addComment(me, task!.id, { body: words(a.text!) });
      return 'Comment written';
    }
    if (a.kind === 'CREATE_TASK') {
      const made = await this.tasks.create(me, project.id, { title: words(a.text!).slice(0, 200), description: words(a.description ?? ''), assigneeIds: userIds, priority: a.priority, dueDate: a.dueInDays === undefined ? undefined : dateKey(addDays(today(), a.dueInDays)) });
      return `Created ${made.ref}`;
    }
    const people = await this.audience(a, project, task);
    const [title, detail] = a.kind === 'SUMMARY' ? [`Summary of ${project.name}`, await this.summary(project.id)] : [words(a.text!), task?.title ?? project.name];
    await this.prisma.$transaction((tx) => this.notifier.tell(tx, people, { topic: a.kind === 'SUMMARY' ? 'REPORTS' : 'TASKS', title: title.slice(0, 200), detail, link, key: `automation:${run.id}:${i}` }));
    return people.length === 1 ? 'Told 1 person' : `Told ${people.length} people`;
  }

  /** Only people of the project, whatever they are to the task. */
  private async audience({ audience, userIds = [] }: AutomationActionDto, project: { id: string; ownerId: string }, task: { creatorId: string | null; assignees: { userId: string }[] } | null): Promise<string[]> {
    const chosen = {
      ASSIGNEES: { userId: { in: task?.assignees.map((x) => x.userId) ?? [] } },
      CREATOR: { userId: { in: [task?.creatorId ?? project.ownerId] } },
      OWNER: { userId: project.ownerId },
      MANAGERS: { role: 'MANAGER' as const },
      PEOPLE: { userId: { in: userIds } },
    }[audience!];
    return (await this.prisma.projectMember.findMany({ where: { projectId: project.id, ...chosen }, select: { userId: true } })).map((m) => m.userId);
  }

  private async summary(projectId: string): Promise<string> {
    const count = (where: Prisma.TaskWhereInput) => this.prisma.task.count({ where: { AND: [{ projectId }, where] } });
    const [open, overdue, blocked, done] = await Promise.all([count(openTask), count(overdueTask()), count(blockedTask), count({ status: { category: 'DONE' }, completedAt: { gte: addDays(new Date(), -7) } })]);
    return `${open} open, ${overdue} overdue, ${blocked} blocked, ${done} finished in the last 7 days`;
  }
}

const dateKey = (d: Date) => dayOf(d).toISOString().slice(0, 10);

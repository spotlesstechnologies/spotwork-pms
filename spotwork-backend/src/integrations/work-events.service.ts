import { Inject, Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { AutomationRunnerService } from '../automations/automation-runner.service.js';
import { ENV, type Env } from '../config/env.js';
import { NotifierService } from '../notifications/notifier.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { safePost } from './safe-post.js';
import { sharedSecret } from './secrets.js';
import { signOutgoing } from './signing.js';

const EVERY = 5_000;
const BATCH = 100;
/** For one address at a time, so that a slow one is done before its messages are taken again. */
const AT_ONCE = 10;
/** Minutes to wait after each try. After the last, it is given up. */
const WAITS = [1, 5, 30, 120];
const MOST_FAILURES = 10;
const KEEP_DAYS = 30;

export const SENDER = Symbol('SENDER');
export type Sender = typeof safePost;

/**
 * Turns what happened into deliveries, and sends them. Any number of servers may
 * run it. A delivery goes out at least once; its id lets the receiver tell when
 * it comes twice.
 */
@Injectable()
export class WorkEventsService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger('WorkEvents');
  private timers: NodeJS.Timeout[] = [];
  private busy = false;

  constructor(
    @Inject(ENV) private readonly env: Env,
    @Inject(SENDER) private readonly send: Sender,
    private readonly prisma: PrismaService,
    private readonly notifier: NotifierService,
    private readonly automations: AutomationRunnerService,
  ) {}

  onApplicationBootstrap() {
    // Tests call `run` themselves.
    if (this.env.NODE_ENV === 'test') return;
    const every = (ms: number, work: () => Promise<unknown>) => this.timers.push(setInterval(() => void work().catch((e: unknown) => this.logger.error(e)), ms).unref());
    every(EVERY, () => this.run());
    every(3_600_000, () => this.tidy());
  }
  onModuleDestroy() {
    this.timers.forEach(clearInterval);
  }

  async run(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      while ((await this.handle()) === BATCH);
      await this.automations.work();
      while (await this.deliver());
    } finally {
      this.busy = false;
    }
  }

  async tidy(): Promise<void> {
    const before = new Date(Date.now() - KEEP_DAYS * 86_400_000);
    await this.prisma.workEvent.deleteMany({ where: { createdAt: { lt: before }, handledAt: { not: null } } });
    await this.prisma.webhookDelivery.deleteMany({ where: { createdAt: { lt: before }, state: { not: 'WAITING' } } });
  }

  private handle(): Promise<number> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(727003)`;
      const events = await tx.workEvent.findMany({ where: { handledAt: null }, orderBy: { id: 'asc' }, take: BATCH });
      if (!events.length) return 0;
      await tx.workEvent.updateMany({ where: { id: { in: events.map((e) => e.id) } }, data: { handledAt: new Date() } });
      await this.automations.take(tx, events);
      const ids = (of: (e: (typeof events)[number]) => string | null) => [...new Set(events.map(of).filter((x) => x !== null))];
      const projects = new Map((await tx.project.findMany({ where: { id: { in: ids((e) => e.projectId) } }, select: { id: true, key: true, name: true, organisationId: true } })).map((p) => [p.id, p]));
      const hooks = await tx.webhook.findMany({ where: { enabled: true, organisationId: { in: [...projects.values()].map((p) => p.organisationId) } } });
      if (!hooks.length) return events.length;
      const tasks = new Map((await tx.task.findMany({ where: { id: { in: ids((e) => e.taskId) } }, select: { id: true, number: true, title: true, status: { select: { name: true } } } })).map((t) => [t.id, t]));
      const people = new Map((await tx.user.findMany({ where: { id: { in: ids((e) => e.actorId) } }, select: { id: true, profile: { select: { firstName: true, lastName: true } } } })).map((u) => [u.id, u.profile]));
      const data = events.flatMap((e) => {
        const project = e.projectId ? projects.get(e.projectId) : undefined;
        if (!project) return [];
        const task = e.taskId ? tasks.get(e.taskId) : undefined;
        const actor = e.actorId ? people.get(e.actorId) : undefined;
        const body = {
          event: e.kind,
          at: e.createdAt.toISOString(),
          project: { id: project.id, key: project.key, name: project.name },
          task: task ? { id: task.id, ref: `${project.key}-${task.number}`, title: task.title, status: task.status.name, url: `${this.env.WORKSPACE_URL}/tasks/${task.id}` } : null,
          actor: actor ? `${actor.firstName} ${actor.lastName}` : null,
          from: e.from,
          to: e.to,
        };
        return hooks.filter((h) => h.organisationId === project.organisationId && (!h.projectId || h.projectId === project.id) && h.events.includes(e.kind)).map((h) => ({ webhookId: h.id, event: e.kind, body }));
      });
      await tx.webhookDelivery.createMany({ data });
      return events.length;
    });
  }

  private async deliver(): Promise<number> {
    // Taken for five minutes, in case this server stops in the middle.
    const taken = await this.prisma.$queryRaw<{ id: string }[]>`
      UPDATE "WebhookDelivery" SET "nextAt" = now() + interval '5 minutes', "tries" = "tries" + 1
      WHERE "id" IN (
        SELECT d."id" FROM "WebhookDelivery" d
        JOIN (SELECT "id", row_number() OVER (PARTITION BY "webhookId" ORDER BY "id") AS n FROM "WebhookDelivery" WHERE "state" = 'WAITING' AND "nextAt" <= now()) due ON due."id" = d."id"
        WHERE d."state" = 'WAITING' AND d."nextAt" <= now() AND due.n <= ${AT_ONCE}
        ORDER BY d."id" LIMIT ${BATCH} FOR UPDATE OF d SKIP LOCKED)
      RETURNING "id"`;
    const rows = await this.prisma.webhookDelivery.findMany({ where: { id: { in: taken.map((t) => t.id) } }, include: { webhook: true }, orderBy: { id: 'asc' } });
    // One address at a time stays in order; a slow one does not hold up the others.
    const byHook = new Map<string, typeof rows>();
    for (const r of rows) byHook.set(r.webhookId, [...(byHook.get(r.webhookId) ?? []), r]);
    await Promise.all([...byHook.values()].map(async (list) => {
      for (const d of list) await this.one(d);
    }));
    return taken.length;
  }

  private async one(d: { id: string; event: string; body: unknown; tries: number; createdAt: Date; webhook: { id: string; url: string; secretVersion: number; enabled: boolean } }): Promise<void> {
    const w = d.webhook;
    const body = JSON.stringify({ id: d.id, ...(d.body as object) });
    const secret = sharedSecret(this.env.JWT_SECRET, 'webhook', w.id, w.secretVersion);
    const { status, error } =
      w.enabled || d.event === 'test'
        ? await this.send(w.url, { 'content-type': 'application/json', 'user-agent': 'SpotWork', 'x-spotwork-event': d.event, 'x-spotwork-delivery': d.id, 'x-spotwork-signature': signOutgoing(secret, Math.floor(Date.now() / 1000), body) }, body)
        : { status: null, error: 'The webhook is switched off.' };
    const wait = w.enabled && d.event !== 'test' ? WAITS[d.tries - 1] : undefined;
    const state = !error ? 'DELIVERED' : wait ? 'WAITING' : 'FAILED';
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.webhookDelivery.updateMany({ where: { id: d.id }, data: { state, status, error: error.slice(0, 300), ...(wait && error ? { nextAt: new Date(Date.now() + wait * 60_000) } : { doneAt: new Date() }) } });
      if (!count || d.event === 'test' || state === 'WAITING' || !w.enabled) return;
      if (state === 'DELIVERED') {
        await tx.webhook.updateMany({ where: { id: w.id, failures: { gt: 0 } }, data: { failures: 0 } });
        return;
      }
      const after = await tx.webhook.update({ where: { id: w.id }, data: { failures: { increment: 1 } } });
      if (after.failures < MOST_FAILURES || !after.enabled) return;
      await tx.webhook.update({ where: { id: w.id }, data: { enabled: false } });
      await this.notifier.tell(tx, [after.createdById], { topic: 'SECURITY', title: `The webhook ${after.name} was switched off, because its address did not accept ten messages in a row`, link: '/notifications' });
    });
  }
}

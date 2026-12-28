import { Inject, Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { ENV, type Env } from '../config/env.js';
import type { Notification } from '../generated/prisma/client.js';
import { hiddenLinks } from '../hr-cases/hr-case-access.js';
import { MailService } from '../mail/mail.service.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';
import { PushService } from './push.service.js';

const EVERY = 10_000;
const BATCH = 200;
/** Someone else may try after this long, in case the instance that took it stopped. */
const LEASE_MINUTES = 10;
const MAX_TRIES = 5;
const GATHER_MINUTES = 10;
const TIDY_EVERY = 3_600_000;
const KEEP_DAYS = 90;

/**
 * Sends emails and browser notifications that are due. Any number of API instances
 * may run it: each takes rows that no other has. A message goes out at least once,
 * and twice only if an instance stops between sending it and noting that it did.
 */
@Injectable()
export class DeliveryService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger('Notifications');
  private timers: NodeJS.Timeout[] = [];
  private busy = false;

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly push: PushService,
  ) {}

  onApplicationBootstrap() {
    // Tests call `run` themselves.
    if (this.env.NODE_ENV === 'test') return;
    const every = (ms: number, work: () => Promise<void>) => this.timers.push(setInterval(() => void work().catch((e: unknown) => this.logger.error(e)), ms).unref());
    every(EVERY, () => this.run());
    every(TIDY_EVERY, () => this.tidy());
  }

  onModuleDestroy() {
    this.timers.forEach(clearInterval);
  }

  async run(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      while (await this.sendEmails());
      while (await this.sendPushes());
    } finally {
      this.busy = false;
    }
  }

  /** Old ones go, and so do those only ever meant for an email or a phone. Reminders stay, so as not to be given again. */
  async tidy(): Promise<void> {
    const before = (days: number) => new Date(Date.now() - days * 86_400_000);
    await this.prisma.notification.deleteMany({
      where: { OR: [{ createdAt: { lt: before(KEEP_DAYS) } }, { inApp: false, key: null, emailAt: null, pushAt: null, createdAt: { lt: before(1) } }] },
    });
    await this.prisma.pushDevice.deleteMany({ where: { session: { OR: [{ revokedAt: { not: null } }, { expiresAt: { lt: new Date() } }] } } });
  }

  /** One instance at a time, so that what one person is sent together is not split between two. */
  private claim(take: (tx: Tx) => Promise<Notification[]>): Promise<Notification[]> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(727002)`;
      return take(tx);
    });
  }

  private async sendEmails(): Promise<number> {
    // Whatever else the person is about to be sent goes along, so that a busy hour is not a dozen emails.
    const rows = await this.claim((tx) => tx.$queryRaw<Notification[]>`
      UPDATE "Notification" SET "emailAt" = now() + ${LEASE_MINUTES}::int * interval '1 minute', "emailTries" = "emailTries" + 1
      WHERE "id" IN (
        SELECT "id" FROM "Notification"
        WHERE "userId" IN (SELECT "userId" FROM "Notification" WHERE "emailAt" <= now() ORDER BY "emailAt" LIMIT ${BATCH})
          AND ("emailAt" <= now() OR ("emailTries" = 0 AND "emailAt" <= now() + ${GATHER_MINUTES}::int * interval '1 minute')))
      RETURNING *`);
    // A warning about someone's account is never one line among others.
    const [urgent, others] = [rows.filter((n) => n.topic === 'SECURITY'), rows.filter((n) => n.topic !== 'SECURITY')];
    for (const [userId, notices] of [...byPerson(urgent), ...byPerson(others)]) {
      const wanted = notices.filter((n) => !n.readAt);
      const user = await this.prisma.user.findFirst({ where: { id: userId, status: 'ACTIVE' }, select: { email: true, profile: { select: { firstName: true } } } });
      const sent = !user || !wanted.length || (await this.mail.send({ to: user.email, ...this.compose(user.profile?.firstName ?? 'there', wanted) }));
      const done = notices.filter((n) => sent || n.emailTries >= MAX_TRIES).map((n) => n.id);
      await this.prisma.notification.updateMany({ where: { id: { in: done } }, data: { emailAt: null } });
    }
    return rows.length;
  }

  private async sendPushes(): Promise<number> {
    // A phone that buzzes late is worse than one that does not, so these are tried once.
    const rows = await this.claim((tx) => tx.$queryRaw<Notification[]>`
      UPDATE "Notification" SET "pushAt" = NULL
      WHERE "id" IN (SELECT "id" FROM "Notification" WHERE "pushAt" <= now() ORDER BY "pushAt" LIMIT ${BATCH})
      RETURNING *`);
    if (!this.push.publicKey) return rows.length;
    for (const [userId, notices] of byPerson(rows)) {
      // The device may be that of whoever used a link they made. An email goes to the person's own address.
      const hidden = await hiddenLinks(this.prisma, userId);
      const wanted = notices.filter((n) => !n.readAt && !hidden.includes(n.link));
      const newest = wanted.at(-1);
      if (!newest) continue;
      const devices = await this.prisma.pushDevice.findMany({
        where: { userId, user: { status: 'ACTIVE' }, session: { revokedAt: null, expiresAt: { gt: new Date() } } },
      });
      const same = wanted.every((n) => n.title === newest.title && n.link === newest.link);
      const message =
        wanted.length === 1 || same
          ? { title: newest.title, body: newest.detail, link: newest.link }
          : { title: `${wanted.length} new notifications`, body: newest.title, link: '/notifications' };
      const gone = (await Promise.all(devices.map(async (d) => ((await this.push.send(d, message)) ? [] : [d.id])))).flat();
      await this.prisma.pushDevice.deleteMany({ where: { id: { in: gone } } });
    }
    return rows.length;
  }

  private compose(firstName: string, notices: Notification[]) {
    // Several messages in one conversation are one line.
    const lines = [...new Map(notices.map((n) => [`${n.title}\n${n.link}`, n])).values()];
    const one = lines.length === 1 ? lines[0]! : null;
    const text = lines.map((n) => [n.title, n.detail, this.env.WORKSPACE_URL + n.link].filter(Boolean).join('\n')).join('\n\n');
    return {
      // Headers must stay on one line, whatever someone named their task.
      subject: (one ? one.title : `${lines.length} new notifications in SpotWork`).replace(/[\r\n]+/g, ' '),
      text: `Hello ${firstName},\n\n${text}\n\nChoose what SpotWork emails you about: ${this.env.WORKSPACE_URL}/settings`,
    };
  }
}

function byPerson(rows: Notification[]): Map<string, Notification[]> {
  const people = new Map<string, Notification[]>();
  // UPDATE returns them in no particular order; ids follow time.
  for (const n of [...rows].sort((a, b) => a.id.localeCompare(b.id))) people.set(n.userId, [...(people.get(n.userId) ?? []), n]);
  return people;
}

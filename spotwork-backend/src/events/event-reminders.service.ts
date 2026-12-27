import { Inject, Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { DAY, dayOf } from '../common/company-day.js';
import { ENV, type Env } from '../config/env.js';
import { NotifierService } from '../notifications/notifier.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { eventLink, inWords } from './events.service.js';
import { occurrences } from './occurrences.js';

const EVERY = 60_000;

/** Tells people that an event is about to begin. Once for each day of it, however many servers run this. */
@Injectable()
export class EventRemindersService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger('EventReminders');
  private timer?: NodeJS.Timeout;

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly prisma: PrismaService,
    private readonly notifier: NotifierService,
  ) {}

  onApplicationBootstrap() {
    // Tests call `run` themselves.
    if (this.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => void this.run().catch((e: unknown) => this.logger.error(e)), EVERY).unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  async run(now = new Date()): Promise<void> {
    const events = await this.prisma.calendarEvent.findMany({
      where: {
        cancelledAt: null,
        remindMinutes: { not: null },
        startsAt: { lte: new Date(now.getTime() + DAY) },
        OR: [{ frequency: null, startsAt: { gte: now } }, { frequency: { not: null }, OR: [{ until: null }, { until: { gte: dayOf(now) } }] }],
      },
      include: { invited: { where: { reply: { not: 'NO' } }, select: { userId: true } }, skipped: { select: { day: true } } },
    });
    const due = events.flatMap((e) => {
      const skipped = new Set(e.skipped.map((s) => s.day.getTime()));
      const soon = new Date(now.getTime() + e.remindMinutes! * 60_000 + 1);
      return occurrences(e, now, soon)
        .filter((o) => o.start >= now && !skipped.has(o.day.getTime()))
        .map((o) => ({ event: e, key: `event:${e.id}:${o.start.getTime()}`, at: o.start }));
    });
    if (!due.length) return;
    const done = await this.prisma.notification.findMany({ where: { key: { in: due.map((d) => d.key) } }, distinct: ['key'], select: { key: true } });
    const told = new Set(done.map((d) => d.key));
    for (const { event: e, key, at } of due.filter((d) => !told.has(d.key))) {
      await this.prisma.$transaction((tx) =>
        this.notifier.tell(tx, [e.organiserId, ...e.invited.map((i) => i.userId)], {
          topic: 'EVENTS',
          key,
          title: `${e.title} starts ${inWords(at, e.allDay, now)}`,
          detail: e.place,
          link: eventLink(e.id),
        }),
      );
    }
  }
}

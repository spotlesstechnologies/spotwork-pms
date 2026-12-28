import { Inject, Injectable } from '@nestjs/common';
import { AccessService } from '../access/access.service.js';
import type { Principal } from '../access/decorators.js';
import { AuditService } from '../audit/audit.service.js';
import { addDays, today } from '../common/company-day.js';
import { randomToken, sha256 } from '../common/crypto.js';
import { notFound } from '../common/errors.js';
import { ENV, type Env } from '../config/env.js';
import { EventsService } from '../events/events.service.js';
import { beginsAt, endsAt, shiftInclude } from '../shifts/shift-parts.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { toIcs } from './ics.js';
import type { CalendarFeedCountDto, CalendarFeedDto, NewCalendarFeedDto } from './personal.dto.js';

/** Days before and after today, asked for in parts because the calendar answers for 62 days at most. */
const BEHIND = 30;
const AHEAD = 180;
const PART = 60;

/** A secret address that other calendars read. It goes one way: nothing comes back into SpotWork. */
@Injectable()
export class CalendarFeedService {
  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
    private readonly events: EventsService,
  ) {}

  async status(me: Principal): Promise<CalendarFeedDto> {
    const feed = await this.prisma.calendarFeed.findUnique({ where: { userId: me.userId } });
    return { createdAt: feed?.createdAt ?? null, lastUsedAt: feed?.lastUsedAt ?? null };
  }

  /** How many people use one, for administrators. Whose they are is nobody's business. */
  async count(me: Principal): Promise<CalendarFeedCountDto> {
    const user = me.access.userWhere('integration.manage');
    const [people, used] = await Promise.all([this.prisma.calendarFeed.count({ where: { user } }), this.prisma.calendarFeed.count({ where: { user, lastUsedAt: { not: null } } })]);
    return { people, used };
  }

  /** The address before it stops working. */
  async renew(me: Principal): Promise<NewCalendarFeedDto> {
    const token = randomToken(32);
    const fresh = { hash: sha256(token), createdAt: new Date(), lastUsedAt: null };
    await this.prisma.$transaction(async (tx) => {
      await tx.calendarFeed.upsert({ where: { userId: me.userId }, create: { userId: me.userId, ...fresh }, update: fresh });
      await this.audit.record(tx, { action: 'calendar_feed.created', resourceType: 'user', resourceId: me.userId });
    });
    return { address: `/api/v1/integrations/calendar/${token}.ics` };
  }

  async remove(me: Principal): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.calendarFeed.deleteMany({ where: { userId: me.userId } });
      if (count) await this.audit.record(tx, { action: 'calendar_feed.deleted', resourceType: 'user', resourceId: me.userId });
    });
  }

  /** From outside, without a session: whoever has the address may read. */
  async read(file: string): Promise<string> {
    const token = /^([\w-]{43})\.ics$/.exec(file)?.[1];
    const feed = token ? await this.prisma.calendarFeed.findUnique({ where: { hash: sha256(token) }, include: { user: { select: { email: true, status: true } } } }) : null;
    if (feed?.user.status !== 'ACTIVE') throw notFound('That calendar');
    const { userId } = feed;
    await this.prisma.calendarFeed.updateMany({ where: { userId, OR: [{ lastUsedAt: null }, { lastUsedAt: { lt: new Date(Date.now() - 300_000) } }] }, data: { lastUsedAt: new Date() } });
    const me: Principal = { userId, email: feed.user.email, sessionId: '', client: 'WORKSPACE', access: await this.access.contextFor(this.prisma, userId) };
    const day = (n: number) => addDays(today(), n).toISOString().slice(0, 10);
    const found = new Map<string, Parameters<typeof toIcs>[0][number]>();
    for (let from = -BEHIND; from < AHEAD; from += PART) {
      const { items } = await this.events.list(me, { from: day(from), to: day(Math.min(from + PART, AHEAD) - 1) });
      // One that goes on from one part into the next is found twice.
      for (const e of items) {
        const id = `${e.id}-${e.day.toISOString().slice(0, 10)}`;
        found.set(id, { id, title: e.title, start: e.start, end: e.end, allDay: e.allDay, place: e.place, link: `${this.env.WORKSPACE_URL}/calendar/${e.id}` });
      }
    }
    const shifts = await this.prisma.shift.findMany({ where: { userId, publishedAt: { not: null }, day: { gte: addDays(today(), -BEHIND), lt: addDays(today(), AHEAD) } }, include: shiftInclude });
    for (const s of shifts) {
      const id = `shift-${s.id}`;
      found.set(id, { id, title: `Shift: ${s.name}`, start: beginsAt(s), end: endsAt(s), allDay: false, place: s.department?.name ?? s.organisation.name, link: `${this.env.WORKSPACE_URL}/shifts` });
    }
    return toIcs([...found.values()]);
  }
}

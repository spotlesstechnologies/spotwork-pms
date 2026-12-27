import { Injectable } from '@nestjs/common';
import type { NotificationTopic } from '../generated/prisma/client.js';
import { LiveService } from '../live/live.service.js';
import type { Tx } from '../prisma/prisma.service.js';
import { channelsFor, TOPICS } from './topics.js';

export interface Notice {
  topic: NotificationTopic;
  /** Whoever caused it is not told about it themselves. */
  by?: string | null;
  /** Complete on its own, such as "Seun Alabi gave you EAT-12". Given the name of whoever caused it. */
  title: string | ((who: string) => string);
  /** Never the words of a message or comment: emails and phones show this outside SpotWork. */
  detail?: string;
  /** A path in the workspace. */
  link: string;
  /** The same person is told only once for each key. */
  key?: string;
}

/** Time for whoever is looking at the thing itself to be counted as having seen it. */
const PUSH_AFTER = 5_000;

/** Records who should be told of something. Part of the change itself: undone with it, and never lost after it. */
@Injectable()
export class NotifierService {
  constructor(private readonly live: LiveService) {}

  async tell(tx: Tx, people: Iterable<string | null>, notice: Notice): Promise<void> {
    const { topic, by, title, detail = '', link, key } = notice;
    const ids = [...new Set(people)].filter((id) => id !== null && id !== by) as string[];
    if (!ids.length) return;
    const now = Date.now();
    const users = await tx.user.findMany({
      where: { id: { in: ids }, status: 'ACTIVE' },
      select: { id: true, notificationChoices: { where: { topic } }, chatSetting: true },
    });
    const told = typeof title === 'string' ? title : title(await nameOf(tx, by));
    const rows = users.flatMap((u) => {
      const to = channelsFor(topic, u.notificationChoices[0]);
      if (!to.inApp && !to.email && !to.push) return [];
      // Do not disturb holds back the phone, except when an account may be at risk.
      const quiet = topic === 'SECURITY' ? 0 : (u.chatSetting?.quietUntil?.getTime() ?? 0);
      return [{
        userId: u.id,
        topic,
        title: told.slice(0, 300),
        detail: detail.slice(0, 300),
        link,
        key,
        inApp: to.inApp,
        emailAt: to.email ? new Date(now + TOPICS[topic].emailAfterMinutes * 60_000) : null,
        pushAt: to.push ? new Date(Math.max(now + PUSH_AFTER, quiet)) : null,
      }];
    });
    if (!rows.length) return;
    const added = await tx.notification.createManyAndReturn({ data: rows, skipDuplicates: true, select: { userId: true, inApp: true } });
    await this.live.tell(tx, added.filter((r) => r.inApp).map((r) => r.userId), { type: 'notification' });
  }

  /** Seen where it happened, so there is nothing left to tell. */
  async seen(tx: Tx, userId: string, link: string): Promise<void> {
    const { count } = await tx.notification.updateMany({ where: { userId, link, readAt: null }, data: { readAt: new Date() } });
    if (count) await this.live.tell(tx, [userId], { type: 'notification' });
  }
}

async function nameOf(tx: Tx, userId?: string | null): Promise<string> {
  const p = userId ? await tx.employeeProfile.findUnique({ where: { userId }, select: { firstName: true, lastName: true } }) : null;
  return p ? `${p.firstName} ${p.lastName}` : 'Someone';
}

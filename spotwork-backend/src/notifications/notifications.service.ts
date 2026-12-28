import { Injectable } from '@nestjs/common';
import type { Principal } from '../access/decorators.js';
import { conflict } from '../common/errors.js';
import { hiddenLinks } from '../hr-cases/hr-case-access.js';
import { LiveService } from '../live/live.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { MarkNotificationsDto, NotificationChoicesDto, NotificationPageDto, NotificationQuery, PushDeviceDto, SetNotificationChoiceDto } from './notifications.dto.js';
import { PushService } from './push.service.js';
import { channelsFor, TOPIC_KEYS, TOPICS } from './topics.js';

const MAX_DEVICES = 10;

/** What someone is told, and how. Only ever their own. */
@Injectable()
export class NotificationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly live: LiveService,
    private readonly push: PushService,
  ) {}

  async list(me: Principal, { page, pageSize, unread }: NotificationQuery): Promise<NotificationPageDto> {
    // That HR wrote, or that they wrote to HR, is hidden together with the case.
    const hidden = await hiddenLinks(this.prisma, me.userId);
    const all = { userId: me.userId, inApp: true, ...(hidden.length ? { link: { notIn: hidden } } : {}) };
    const where = { ...all, ...(unread ? { readAt: null } : {}) };
    const [total, count, rows] = await Promise.all([
      this.prisma.notification.count({ where }),
      this.prisma.notification.count({ where: { ...all, readAt: null } }),
      this.prisma.notification.findMany({ where, orderBy: { id: 'desc' }, skip: (page - 1) * pageSize, take: pageSize }),
    ]);
    return {
      items: rows.map(({ id, topic, title, detail, link, createdAt, readAt }) => ({ id, topic, title, detail, link, createdAt, read: readAt !== null })),
      total,
      unread: count,
      page,
      pageSize,
    };
  }

  async markRead(me: Principal, { ids, link }: MarkNotificationsDto): Promise<void> {
    const { count } = await this.prisma.notification.updateMany({ where: { userId: me.userId, readAt: null, link, ...(ids ? { id: { in: ids } } : {}) }, data: { readAt: new Date() } });
    // The person's other screens.
    if (count) await this.live.tell(this.prisma, [me.userId], { type: 'notification' });
  }

  async choices(me: Principal): Promise<NotificationChoicesDto> {
    const chosen = await this.prisma.notificationChoice.findMany({ where: { userId: me.userId } });
    return {
      items: TOPIC_KEYS.map((topic) => ({
        topic,
        ...channelsFor(topic, chosen.find((c) => c.topic === topic)),
        locked: [...(TOPICS[topic].fixed ?? []), ...(TOPICS[topic].never ?? [])],
      })),
      pushKey: this.push.publicKey,
    };
  }

  async choose(me: Principal, { topic, ...wanted }: SetNotificationChoiceDto): Promise<NotificationChoicesDto> {
    const data = channelsFor(topic, wanted);
    await this.prisma.notificationChoice.upsert({ where: { userId_topic: { userId: me.userId, topic } }, create: { userId: me.userId, topic, ...data }, update: data });
    return this.choices(me);
  }

  /** Belongs to this sign-in: signing out stops it. A browser shared by two people tells only the last. */
  async addDevice(me: Principal, device: PushDeviceDto): Promise<void> {
    if (!this.push.publicKey) throw conflict('PUSH_OFF', 'This installation does not send browser notifications.');
    this.push.assertKnownService(device.endpoint);
    const data = { ...device, userId: me.userId, sessionId: me.sessionId };
    await this.prisma.$transaction(async (tx) => {
      await tx.pushDevice.upsert({ where: { endpoint: device.endpoint }, create: data, update: data });
      const old = await tx.pushDevice.findMany({ where: { userId: me.userId }, orderBy: { createdAt: 'desc' }, skip: MAX_DEVICES, select: { id: true } });
      await tx.pushDevice.deleteMany({ where: { id: { in: old.map((d) => d.id) } } });
    });
  }

  async removeDevice(me: Principal, endpoint: string): Promise<void> {
    await this.prisma.pushDevice.deleteMany({ where: { endpoint, userId: me.userId } });
  }
}

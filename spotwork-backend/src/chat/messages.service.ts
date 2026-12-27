import { Injectable } from '@nestjs/common';
import type { Principal } from '../access/decorators.js';
import { AuditService } from '../audit/audit.service.js';
import { badRequest, conflict, forbidden, notFound } from '../common/errors.js';
import { personRefSelect, toPersonRef } from '../common/person.dto.js';
import { filesInclude, toFile } from '../files/files.dto.js';
import { FilesService } from '../files/files.service.js';
import type { ChannelKind, Prisma } from '../generated/prisma/client.js';
import { LiveService } from '../live/live.service.js';
import { NotifierService } from '../notifications/notifier.service.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';
import { channelInclude, channelRights, chatLink, lockChannel, placesOf, readable } from './channel-access.js';
import type { FindMessagesQuery, FoundMessageListDto, MessageDto, MessageListDto, MessageQuery, SendMessageDto } from './chat.dto.js';

const include = (me: Principal) =>
  ({
    author: personRefSelect,
    mentions: { select: { user: personRefSelect } },
    reactions: { select: { emoji: true, userId: true, user: personRefSelect }, orderBy: { createdAt: 'asc' } },
    saves: { where: { userId: me.userId }, select: { userId: true } },
    files: filesInclude,
  }) satisfies Prisma.MessageInclude;
type Row = Prisma.MessageGetPayload<{ include: ReturnType<typeof include> }>;
type Rights = ReturnType<typeof channelRights>;

const FOUND = 50;

@Injectable()
export class MessagesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly live: LiveService,
    private readonly audit: AuditService,
    private readonly notifier: NotifierService,
    private readonly files: FilesService,
  ) {}

  async list(me: Principal, channelId: string, q: MessageQuery): Promise<MessageListDto> {
    const rights = await this.rights(me, channelId);
    const forwards = q.after !== undefined || q.threadId !== undefined;
    const rows = await this.prisma.message.findMany({
      where: {
        channelId,
        seq: { lt: q.before, gt: q.after },
        // Pins are shown together, wherever they were written.
        ...(q.pinned ? { pinnedAt: { not: null } } : { threadId: q.threadId ?? null }),
      },
      include: include(me),
      orderBy: { seq: forwards ? 'asc' : 'desc' },
      take: q.limit + 1,
    });
    const items = rows.slice(0, q.limit);
    if (!forwards) items.reverse();
    return { items: items.map((m) => toMessage(me, m, rights)), more: rows.length > q.limit };
  }

  async get(me: Principal, channelId: string, id: string): Promise<MessageDto> {
    const rights = await this.rights(me, channelId);
    const row = await this.prisma.message.findFirst({ where: { id, channelId }, include: include(me) });
    if (!row) throw notFound('That message');
    return toMessage(me, row, rights);
  }

  async send(me: Principal, channelId: string, dto: SendMessageDto): Promise<MessageDto> {
    if (!dto.body && !dto.forwardId && !dto.fileIds?.length) throw badRequest('EMPTY_MESSAGE', 'Write something first.');
    const id = await this.prisma.$transaction(async (tx) => {
      const { channel, canPost, joined } = await lockChannel(tx, me, channelId);
      const again = await tx.message.findUnique({ where: { channelId_clientId: { channelId, clientId: dto.clientId } } });
      if (again) {
        if (again.authorId !== me.userId) throw conflict('ALREADY_EXISTS', 'Use a new id for each message.');
        return again.id;
      }
      if (!joined) throw forbidden('Join this channel to write in it.', 'NOT_JOINED');
      if (channel.archivedAt) throw conflict('CHANNEL_ARCHIVED', 'This channel is archived.');
      if (!canPost) throw forbidden('Only the managers of this channel write in it.', 'ANNOUNCEMENTS_ONLY');
      const { threadId = null } = dto;
      const thread = threadId ? await tx.message.findFirst({ where: { id: threadId, channelId, threadId: null, deletedAt: null } }) : null;
      if (threadId && !thread) {
        throw badRequest('INVALID_THREAD', 'That message cannot be replied to.');
      }
      const forwarded = dto.forwardId ? await this.quote(tx, me, dto.forwardId) : {};
      const members = await tx.channelMember.findMany({ where: { channelId }, include: { user: personRefSelect } });
      const named = members.filter(
        ({ userId, user: { profile: p } }) => dto.mentionIds?.includes(userId) && userId !== me.userId && p && dto.body.includes(`@${p.firstName} ${p.lastName}`),
      );
      const now = new Date();
      const { lastSeq: seq } = await tx.channel.update({ where: { id: channelId }, data: { lastSeq: { increment: 1 }, lastMessageAt: now } });
      const message = await tx.message.create({
        data: {
          ...forwarded,
          channelId,
          seq,
          clientId: dto.clientId,
          authorId: me.userId,
          body: dto.body,
          threadId,
          createdAt: now,
          mentions: { create: named.map(({ userId }) => ({ userId })) },
        },
      });
      await this.files.attach(tx, me, dto.fileIds, { messageId: message.id });
      if (threadId) await tx.message.update({ where: { id: threadId }, data: { replyCount: { increment: 1 }, lastReplyAt: now } });
      // Whoever answers has read what came before, unless they answered in a thread.
      else {
        await tx.channelMember.update({ where: { channelId_userId: { channelId, userId: me.userId } }, data: { readSeq: seq } });
        await this.notifier.seen(tx, me.userId, chatLink(channelId));
      }
      await this.live.tell(tx, members.map((m) => m.userId), { type: 'message', channelId, seq, threadId });
      await this.notify(tx, me, channel, members, named.map((m) => m.userId), thread);
      return message.id;
    });
    return this.get(me, channelId, id);
  }

  /** Says who wrote and where, never what. A muted conversation is quiet unless it names someone. */
  private async notify(
    tx: Tx,
    me: Principal,
    channel: { id: string; kind: ChannelKind; name: string; announceOnly: boolean },
    members: { userId: string; muted: boolean }[],
    named: string[],
    thread: { authorId: string | null } | null,
  ) {
    const from = { by: me.userId, link: chatLink(channel.id) };
    const inside = channel.kind === 'CHANNEL' ? ` in ${channel.name}` : '';
    await this.notifier.tell(tx, named, { ...from, topic: 'MENTIONS', title: (who) => `${who} mentioned you${inside || ' in a conversation'}` });
    const others = members.filter((m) => !m.muted && !named.includes(m.userId)).map((m) => m.userId);
    if (channel.kind !== 'CHANNEL') {
      await this.notifier.tell(tx, others, { ...from, topic: 'MESSAGES', title: (who) => `${who} ${channel.kind === 'DIRECT' ? 'sent you a message' : 'wrote in your group conversation'}` });
    } else if (thread) {
      await this.notifier.tell(tx, others.filter((id) => id === thread.authorId), { ...from, topic: 'MESSAGES', title: (who) => `${who} replied to you${inside}` });
    } else if (channel.announceOnly) {
      await this.notifier.tell(tx, others, { ...from, topic: 'ANNOUNCEMENTS', title: (who) => `${who} posted${inside}` });
    }
  }

  async edit(me: Principal, channelId: string, id: string, body: string): Promise<MessageDto> {
    await this.change(me, channelId, id, async (tx, message, { canPost }) => {
      if (message.authorId !== me.userId || !canPost) throw forbidden();
      if (message.body !== body) await tx.message.update({ where: { id }, data: { body, editedAt: new Date() } });
    });
    return this.get(me, channelId, id);
  }

  /** Its words are erased and its files can no longer be opened. The place it had stays, so that replies still make sense. */
  async remove(me: Principal, channelId: string, id: string): Promise<void> {
    await this.change(me, channelId, id, async (tx, message, { canManage, joined }, organisationId) => {
      if (!(joined && message.authorId === me.userId) && !canManage) throw forbidden();
      await tx.message.update({
        where: { id },
        data: { body: '', deletedAt: new Date(), pinnedAt: null, forwardedName: null, forwardedBody: null, mentions: { deleteMany: {} }, reactions: { deleteMany: {} }, saves: { deleteMany: {} } },
      });
      await this.files.release(tx, { messageId: id });
      if (message.authorId !== me.userId) {
        await this.audit.record(tx, { action: 'channel.message_removed', resourceType: 'channel', resourceId: channelId, organisationId, metadata: { messageId: id, authorId: message.authorId } });
      }
    });
  }

  async react(me: Principal, channelId: string, id: string, emoji: string, on: boolean): Promise<MessageDto> {
    await this.change(me, channelId, id, async (tx, _message, { joined }, _organisationId, archived) => {
      if (!joined || archived) throw forbidden('Join this channel to react.', 'NOT_JOINED');
      const row = { messageId: id, userId: me.userId, emoji };
      if (!on) await tx.reaction.deleteMany({ where: row });
      else {
        const kinds = await tx.reaction.findMany({ where: { messageId: id }, distinct: ['emoji'], select: { emoji: true } });
        if (kinds.length >= 20 && !kinds.some((k) => k.emoji === emoji)) throw conflict('TOO_MANY_REACTIONS', 'This message has 20 different reactions already.');
        await tx.reaction.createMany({ data: [row], skipDuplicates: true });
      }
    });
    return this.get(me, channelId, id);
  }

  async pin(me: Principal, channelId: string, id: string, on: boolean): Promise<MessageDto> {
    await this.change(me, channelId, id, async (tx, _message, { canPost }) => {
      if (!canPost) throw forbidden();
      await tx.message.update({ where: { id }, data: { pinnedAt: on ? new Date() : null } });
    });
    return this.get(me, channelId, id);
  }

  /** Private to the caller. */
  async save(me: Principal, channelId: string, id: string, on: boolean): Promise<MessageDto> {
    const message = await this.get(me, channelId, id);
    if (message.deleted) throw notFound('That message');
    const row = { messageId: id, userId: me.userId };
    if (on) await this.prisma.savedMessage.createMany({ data: [row], skipDuplicates: true });
    else await this.prisma.savedMessage.deleteMany({ where: row });
    return this.get(me, channelId, id);
  }

  /** Searches everything the caller can read, or what they saved. */
  async find(me: Principal, q: FindMessagesQuery): Promise<FoundMessageListDto> {
    const words = (q.search ?? '').split(/\s+/).filter(Boolean).slice(0, 8);
    if (!words.length && !q.saved) return { items: [], total: 0 };
    const where: Prisma.MessageWhereInput = {
      deletedAt: null,
      channelId: q.channelId,
      channel: readable(me.userId, await placesOf(this.prisma, me.userId)),
      AND: words.map((contains) => ({ OR: [{ body: { contains, mode: 'insensitive' as const } }, { files: { some: { name: { contains, mode: 'insensitive' as const } } } }] })),
      ...(q.saved ? { saves: { some: { userId: me.userId } } } : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.message.count({ where }),
      this.prisma.message.findMany({
        where,
        include: { ...include(me), channel: { include: { ...channelInclude(me), members: { include: { user: personRefSelect } } } } },
        orderBy: { createdAt: 'desc' },
        take: FOUND,
      }),
    ]);
    return {
      items: rows.map(({ channel: c, ...m }) => ({
        message: toMessage(me, m, channelRights(me, c)),
        channelId: c.id,
        channelName: c.kind === 'CHANNEL' ? c.name : c.members.filter((x) => x.userId !== me.userId).map((x) => `${x.user.profile?.firstName ?? ''} ${x.user.profile?.lastName ?? ''}`.trim()).join(', '),
      })),
      total,
    };
  }

  private async rights(me: Principal, channelId: string): Promise<Rights> {
    const channel = await this.prisma.channel.findFirst({
      where: { AND: [{ id: channelId }, readable(me.userId, await placesOf(this.prisma, me.userId))] },
      include: channelInclude(me),
    });
    if (!channel) throw notFound('That channel');
    return channelRights(me, channel);
  }

  private async change(
    me: Principal,
    channelId: string,
    id: string,
    work: (tx: Tx, message: { authorId: string | null; body: string }, rights: Rights, organisationId: string | null, archived: boolean) => Promise<void>,
  ) {
    await this.prisma.$transaction(async (tx) => {
      const { channel, ...rights } = await lockChannel(tx, me, channelId);
      const message = await tx.message.findFirst({ where: { id, channelId, deletedAt: null } });
      if (!message) throw notFound('That message');
      await work(tx, message, rights, channel.organisationId, channel.archivedAt !== null);
      const members = await tx.channelMember.findMany({ where: { channelId }, select: { userId: true } });
      await this.live.tell(tx, members.map((m) => m.userId), { type: 'changed', channelId, messageId: id, threadId: message.threadId });
    });
  }

  private async quote(tx: Tx, me: Principal, id: string) {
    const found = await tx.message.findFirst({
      where: { id, deletedAt: null, channel: readable(me.userId, await placesOf(tx, me.userId)) },
      include: { author: personRefSelect },
    });
    if (!found) throw badRequest('INVALID_FORWARD', 'That message can no longer be forwarded.');
    const p = found.author?.profile;
    // Passing on something already forwarded keeps the first person's words.
    if (found.forwardedBody) return { forwardedName: found.forwardedName, forwardedBody: found.forwardedBody };
    if (!found.body) throw badRequest('NOTHING_TO_FORWARD', 'Files are not forwarded. Download the file and send it again.');
    return { forwardedName: p ? `${p.firstName} ${p.lastName}` : 'A former colleague', forwardedBody: found.body };
  }
}

function toMessage(me: Principal, m: Row, { joined, canManage, canPost }: Rights): MessageDto {
  const deleted = m.deletedAt !== null;
  const own = m.authorId === me.userId;
  const emoji = [...new Set(m.reactions.map((r) => r.emoji))];
  return {
    id: m.id,
    seq: m.seq,
    clientId: m.clientId,
    author: toPersonRef(m.author),
    body: m.body,
    mentions: m.mentions.flatMap((x) => toPersonRef(x.user) ?? []),
    threadId: m.threadId,
    replyCount: m.replyCount,
    lastReplyAt: m.lastReplyAt,
    reactions: emoji.map((e) => {
      const rows = m.reactions.filter((r) => r.emoji === e);
      return { emoji: e, people: rows.map((r) => (r.user.profile ? `${r.user.profile.firstName} ${r.user.profile.lastName}` : 'A former colleague')), mine: rows.some((r) => r.userId === me.userId) };
    }),
    forwarded: m.forwardedBody ? { authorName: m.forwardedName ?? '', body: m.forwardedBody } : null,
    files: m.files.map(toFile),
    createdAt: m.createdAt,
    editedAt: m.editedAt,
    deleted,
    pinned: m.pinnedAt !== null,
    saved: m.saves.length > 0,
    canEdit: !deleted && own && canPost,
    canDelete: !deleted && ((own && joined) || canManage),
  };
}

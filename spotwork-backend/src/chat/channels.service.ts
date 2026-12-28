import { Injectable } from '@nestjs/common';
import type { Principal } from '../access/decorators.js';
import { AuditService } from '../audit/audit.service.js';
import { badRequest, conflict, forbidden, notFound } from '../common/errors.js';
import { personRefSelect, toPersonRef } from '../common/person.dto.js';
import type { Prisma } from '../generated/prisma/client.js';
import { GONE_AFTER, LiveService } from '../live/live.service.js';
import { NotifierService } from '../notifications/notifier.service.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';
import { lockProject } from '../projects/project-access.js';
import { acquainted, administers, channelRights, channelsFor, chatLink, conversationKey, lockChannel, openTo, placesOf, readable, staff } from './channel-access.js';
import type {
  ChannelDto,
  ChatSettingsDto,
  ConversationDto,
  ConversationListDto,
  CreateChannelDto,
  OpenChannelListDto,
  SetChannelMemberDto,
  StartConversationDto,
  UpdateChannelDto,
} from './chat.dto.js';

const people = { members: { include: { user: { select: { ...personRefSelect.select, status: true } } }, orderBy: { joinedAt: 'asc' } } } satisfies Prisma.ChannelInclude;
type WithPeople = Prisma.ChannelGetPayload<{ include: typeof people }>;

const ONLY_ADMINS = 'Only administrators can create channels.';

/** Channels and conversations: who is in them, and who may join. */
@Injectable()
export class ChannelsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly live: LiveService,
    private readonly notifier: NotifierService,
    private readonly audit: AuditService,
  ) {}

  /** The caller's own conversations. A direct one that nobody has written in shows only to whoever opened it. */
  async mine(me: Principal): Promise<ConversationListDto> {
    const rows = await this.prisma.channel.findMany({
      where: {
        members: { some: { userId: me.userId } },
        OR: [{ kind: 'CHANNEL' }, { lastSeq: { gt: 0 } }, { createdById: me.userId }],
      },
      include: {
        members: {
          where: { OR: [{ userId: me.userId }, { channel: { kind: { not: 'CHANNEL' } } }] },
          include: people.members.include,
          orderBy: { joinedAt: 'asc' },
        },
      },
      orderBy: [{ lastMessageAt: { sort: 'desc', nulls: 'last' } }, { createdAt: 'desc' }],
    });
    const [counts, online] = await Promise.all([this.unread(me.userId), this.online(rows.flatMap((c) => (c.kind === 'DIRECT' ? c.members.map((m) => m.userId) : [])))]);
    return { items: rows.map((c) => toConversation(me, c, counts.get(c.id), online)), total: rows.length };
  }

  /** Public channels the caller could join. */
  async open(me: Principal, search?: string): Promise<OpenChannelListDto> {
    const rows = await this.prisma.channel.findMany({
      where: {
        AND: [openTo(await placesOf(this.prisma, me.userId)), search?.trim() ? { name: { contains: search.trim(), mode: 'insensitive' } } : {}],
        isPrivate: false,
        archivedAt: null,
        members: { none: { userId: me.userId } },
      },
      include: { organisation: true, department: true, _count: { select: { members: true } } },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      take: 200,
    });
    return {
      items: rows.map((c) => ({
        id: c.id,
        name: c.name,
        topic: c.topic,
        organisationName: c.organisation?.name ?? null,
        departmentName: c.department?.name ?? null,
        peopleCount: c._count.members,
      })),
      total: rows.length,
    };
  }

  async get(me: Principal, id: string): Promise<ChannelDto> {
    const found = await this.prisma.channel.findFirst({
      where: { AND: [{ id }, readable(me.userId, await placesOf(this.prisma, me.userId))] },
      include: { organisation: true, department: true, project: true, members: { where: { userId: me.userId } }, _count: { select: { members: true } } },
    });
    if (!found) throw notFound('That channel');
    const { joined, canManage, canAdd, canPost } = channelRights(me, found);
    const members = await this.prisma.channelMember.findMany({
      where: {
        channelId: id,
        // A channel that crosses companies must not become a directory of all of them.
        ...(found.wide && !canManage ? { OR: [{ userId: me.userId }, { role: 'MANAGER' }, { user: me.access.userWhere('employee.read') }] } : {}),
      },
      ...people.members,
    });
    const c = { ...found, members };
    const ids = members.map((m) => m.userId);
    const [counts, online, quiet] = await Promise.all([
      this.unread(me.userId, id),
      this.online(ids),
      this.prisma.chatSetting.findMany({ where: { userId: { in: ids }, quietUntil: { gt: new Date() } } }),
    ]);
    const other = c.kind === 'DIRECT' ? c.members.find((m) => m.userId !== me.userId) : null;
    return {
      ...toConversation(me, c, counts.get(id), online),
      topic: c.topic,
      organisationName: c.organisation?.name ?? null,
      departmentName: c.department?.name ?? null,
      projectId: c.projectId,
      projectName: c.project?.name ?? null,
      wide: c.wide,
      peopleCount: found._count.members,
      people: c.members.flatMap((m) => {
        const person = toPersonRef(m.user);
        if (!person) return [];
        return [{
          ...person,
          role: m.role,
          online: online.has(m.userId),
          quietUntil: quiet.find((q) => q.userId === m.userId)?.quietUntil ?? null,
          readSeq: c.kind === 'CHANNEL' ? null : m.readSeq,
        }];
      }),
      readSeq: c.members.find((m) => m.userId === me.userId)?.readSeq ?? c.lastSeq,
      lastSeq: c.lastSeq,
      joined,
      canPost: canPost && other?.user.status !== 'SUSPENDED' && other?.user.status !== 'DEACTIVATED',
      canManage,
      canAdd,
    };
  }

  /** Administrators only, as is bringing people in. */
  async create(me: Principal, dto: CreateChannelDto): Promise<ChannelDto> {
    const id = await this.prisma.$transaction(async (tx) => {
      const place = dto.projectId ? await this.projectPlace(tx, me, dto) : await this.ownPlace(tx, me, dto);
      if (!dto.isPrivate) await this.assertFree(tx, place.organisationId, dto.name);
      const channel = await tx.channel.create({
        data: { kind: 'CHANNEL', name: dto.name, topic: dto.topic, isPrivate: dto.isPrivate, createdById: me.userId, ...place.data, members: { create: { userId: me.userId, role: 'MANAGER' } } },
      });
      const others = place.members.filter((m) => m.userId !== me.userId);
      await tx.channelMember.createMany({ data: others.map((m) => ({ ...m, channelId: channel.id })) });
      await this.record(tx, channel, 'channel.created', { name: dto.name, isPrivate: dto.isPrivate, people: others.length + 1 });
      await this.live.tell(tx, [me.userId, ...others.map((m) => m.userId)], { type: 'channels', channelId: channel.id });
      return channel.id;
    });
    return this.get(me, id);
  }

  async update(me: Principal, id: string, { archived, ...dto }: UpdateChannelDto): Promise<ChannelDto> {
    await this.prisma.$transaction(async (tx) => {
      const { channel, canManage } = await lockChannel(tx, me, id);
      if (!canManage) throw forbidden();
      if ((dto.name || archived === false) && !channel.isPrivate && channel.organisationId) {
        await this.assertFree(tx, channel.organisationId, dto.name ?? channel.name, id);
      }
      await tx.channel.update({
        where: { id },
        data: { ...dto, ...(archived === undefined ? {} : { archivedAt: archived ? (channel.archivedAt ?? new Date()) : null }) },
      });
      await this.record(tx, channel, 'channel.updated', { name: channel.name, changes: { ...dto, ...(archived === undefined ? {} : { archived }) } });
      await this.tellMembers(tx, id);
    });
    return this.get(me, id);
  }

  /** The same people always come back to the same conversation. */
  async start(me: Principal, { userIds }: StartConversationDto): Promise<ChannelDto> {
    const others = userIds.filter((u) => u !== me.userId);
    if (!others.length) throw badRequest('NOBODY', 'Choose someone other than yourself.');
    const ids = [me.userId, ...others];
    const directKey = conversationKey(ids);
    const id = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${directKey}, 0))`;
      const found = await tx.channel.findUnique({ where: { directKey } });
      if (found) return found.id;
      const known = await tx.user.count({ where: { AND: [{ id: { in: others } }, acquainted(me)] } });
      if (known !== others.length) throw badRequest('PERSON_UNAVAILABLE', 'That person was not found among the people you work with.');
      const channel = await tx.channel.create({
        data: {
          kind: others.length > 1 ? 'GROUP' : 'DIRECT',
          isPrivate: true,
          directKey,
          createdById: me.userId,
          members: { create: ids.map((userId) => ({ userId })) },
        },
      });
      return channel.id;
    });
    return this.get(me, id);
  }

  async join(me: Principal, id: string): Promise<ChannelDto> {
    await this.prisma.$transaction(async (tx) => {
      const { channel, joined } = await lockChannel(tx, me, id);
      if (joined) return;
      await tx.channelMember.create({ data: { channelId: id, userId: me.userId, readSeq: channel.lastSeq } });
      await this.tellMembers(tx, id);
    });
    return this.get(me, id);
  }

  /** Administrators bring people in. The managers of a channel choose who runs it with them. */
  async setMember(me: Principal, id: string, { userId, role }: SetChannelMemberDto): Promise<ChannelDto> {
    await this.prisma.$transaction(async (tx) => {
      const { channel, canManage, canAdd } = await lockChannel(tx, me, id);
      if (channel.kind !== 'CHANNEL') throw conflict('FIXED_PEOPLE', 'Start a new conversation to include someone else.');
      if (channel.projectId) throw conflict('PROJECT_CHANNEL', 'People join and leave this channel with the project.');
      if (channel.archivedAt) throw conflict('CHANNEL_ARCHIVED', 'This channel is archived.');
      if (role && !canManage) throw forbidden();
      const key = { channelId_userId: { channelId: id, userId } };
      const existing = await tx.channelMember.findUnique({ where: key });
      if (existing) {
        if (!role || role === existing.role) return;
        if (role === 'MEMBER') await this.assertManaged(tx, id, userId);
        await tx.channelMember.update({ where: key, data: { role } });
      } else {
        if (!canAdd) throw forbidden('Only administrators can add people to a channel.');
        const covers = await tx.channel.count({ where: { AND: [{ id }, channelsFor(await placesOf(tx, userId))] } });
        const active = await tx.user.count({ where: { id: userId, status: { in: ['ACTIVE', 'INVITED'] } } });
        if (!covers || !active) throw badRequest('NOT_COVERED', 'That person does not work where this channel belongs.');
        await tx.channelMember.create({ data: { channelId: id, userId, role, readSeq: channel.lastSeq } });
        await this.record(tx, channel, 'channel.member_added', { userId });
      }
      await this.tellMembers(tx, id);
    });
    return this.get(me, id);
  }

  /** Leaves, or takes someone out. Nothing more reaches them from that moment. */
  async removeMember(me: Principal, id: string, userId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const { channel, canManage } = await lockChannel(tx, me, id);
      if (channel.kind !== 'CHANNEL') throw conflict('FIXED_PEOPLE', 'A conversation keeps its people. Mute it instead.');
      if (channel.projectId) throw conflict('PROJECT_CHANNEL', 'People join and leave this channel with the project.');
      if (userId !== me.userId && !canManage) throw forbidden();
      if (channel.announceOnly) throw conflict('EVERYONE_STAYS', 'Announcements reach everyone here. Mute the channel instead.');
      if (!(await tx.channelMember.count({ where: { channelId: id, userId } }))) throw notFound('That member');
      await this.assertManaged(tx, id, userId);
      await this.tellMembers(tx, id);
      await tx.channelMember.delete({ where: { channelId_userId: { channelId: id, userId } } });
      if (!(await tx.channelMember.count({ where: { channelId: id } })) && channel.isPrivate) {
        // Nobody could ever open it again.
        await tx.channel.update({ where: { id }, data: { archivedAt: new Date() } });
      }
      if (userId !== me.userId) await this.record(tx, channel, 'channel.member_removed', { userId });
    });
  }

  async mute(me: Principal, id: string, muted: boolean): Promise<void> {
    const { count } = await this.prisma.channelMember.updateMany({ where: { channelId: id, userId: me.userId }, data: { muted } });
    if (!count) throw notFound('That channel');
    await this.live.tell(this.prisma, [me.userId], { type: 'channels', channelId: id });
  }

  /** Only ever moves forward. */
  async read(me: Principal, id: string, seq: number): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const moved = await tx.$queryRaw<{ kind: string }[]>`
        UPDATE "ChannelMember" m SET "readSeq" = LEAST(${seq}::int, c."lastSeq")
        FROM "Channel" c
        WHERE c."id" = m."channelId" AND m."channelId" = ${id}::uuid AND m."userId" = ${me.userId}::uuid
          AND m."readSeq" < LEAST(${seq}::int, c."lastSeq")
        RETURNING c."kind"::text AS "kind"`;
      // After the place in the channel, as saving a message does: the other way round the two can block each other.
      await this.notifier.seen(tx, me.userId, chatLink(id));
      if (!moved.length) {
        if (!(await tx.channelMember.count({ where: { channelId: id, userId: me.userId } }))) throw notFound('That channel');
        return;
      }
      if (moved[0]!.kind === 'CHANNEL') await this.live.tell(tx, [me.userId], { type: 'channels', channelId: id });
      else await this.tellMembers(tx, id, 'read');
    });
  }

  async settings(me: Principal): Promise<ChatSettingsDto> {
    const found = await this.prisma.chatSetting.findUnique({ where: { userId: me.userId } });
    return { quietUntil: found?.quietUntil && found.quietUntil > new Date() ? found.quietUntil : null };
  }

  async quiet(me: Principal, minutes: number | null): Promise<ChatSettingsDto> {
    const quietUntil = minutes ? new Date(Date.now() + minutes * 60_000) : null;
    await this.prisma.chatSetting.upsert({ where: { userId: me.userId }, create: { userId: me.userId, quietUntil }, update: { quietUntil } });
    return { quietUntil };
  }

  private async unread(userId: string, channelId?: string) {
    const rows = await this.prisma.$queryRaw<{ channelId: string; unread: number; mentions: number }[]>`
      SELECT cm."channelId", count(*)::int AS "unread", count(mm."userId")::int AS "mentions"
      FROM "ChannelMember" cm
      JOIN "Message" m ON m."channelId" = cm."channelId" AND m."seq" > cm."readSeq"
      LEFT JOIN "MessageMention" mm ON mm."messageId" = m."id" AND mm."userId" = cm."userId"
      WHERE cm."userId" = ${userId}::uuid AND (${channelId ?? null}::uuid IS NULL OR cm."channelId" = ${channelId ?? null}::uuid)
        AND (m."threadId" IS NULL OR mm."userId" IS NOT NULL) AND m."deletedAt" IS NULL AND m."authorId" IS DISTINCT FROM cm."userId"
      GROUP BY cm."channelId"`;
    return new Map(rows.map((r) => [r.channelId, r]));
  }

  private async online(ids: string[]): Promise<Set<string>> {
    if (!ids.length) return new Set();
    const rows = await this.prisma.liveConnection.findMany({
      where: { userId: { in: ids }, seenAt: { gt: new Date(Date.now() - GONE_AFTER) } },
      select: { userId: true },
      distinct: ['userId'],
    });
    return new Set(rows.map((r) => r.userId));
  }

  private async tellMembers(tx: Tx, channelId: string, type: 'channels' | 'read' = 'channels') {
    const members = await tx.channelMember.findMany({ where: { channelId }, select: { userId: true } });
    await this.live.tell(tx, members.map((m) => m.userId), { type, channelId });
  }

  /** Someone must be left to run the channel, unless nobody is left at all. */
  private async assertManaged(tx: Tx, channelId: string, without: string) {
    const rest = await tx.channelMember.findMany({ where: { channelId, userId: { not: without } }, select: { role: true } });
    if (rest.length && !rest.some((m) => m.role === 'MANAGER')) throw conflict('LAST_MANAGER', 'Make someone else a manager of this channel first.');
  }

  private async assertFree(tx: Tx, organisationId: string, name: string, except?: string) {
    const taken = await tx.channel.count({ where: { organisationId, kind: 'CHANNEL', isPrivate: false, archivedAt: null, name: { equals: name, mode: 'insensitive' }, id: { not: except } } });
    if (taken) throw conflict('ALREADY_EXISTS', 'There is already a public channel with that name.');
  }

  private async projectPlace(tx: Tx, me: Principal, dto: CreateChannelDto) {
    const { project } = await lockProject(tx, me, dto.projectId!, 'plan');
    if (dto.wide || dto.announceOnly) throw badRequest('INVALID_CHANNEL', 'A project channel is for the people of the project.');
    const organisation = await tx.organisation.findUniqueOrThrow({ where: { id: project.organisationId } });
    if (!administers(me, organisation, project.departmentId)) throw forbidden(ONLY_ADMINS);
    if (await tx.channel.count({ where: { projectId: project.id } })) throw conflict('ALREADY_EXISTS', 'This project already has a channel.');
    const members = await tx.projectMember.findMany({ where: { projectId: project.id } });
    return {
      organisationId: project.organisationId,
      data: { organisationId: project.organisationId, projectId: project.id, isPrivate: true },
      members: members.map((m) => ({ userId: m.userId, role: m.role === 'MANAGER' ? ('MANAGER' as const) : ('MEMBER' as const) })),
    };
  }

  private async ownPlace(tx: Tx, me: Principal, dto: CreateChannelDto) {
    const { organisationId, departmentId = null, wide = false, announceOnly = false } = dto;
    if (!organisationId) throw badRequest('INVALID_PLACE', 'Choose where the channel belongs.');
    const organisation = await tx.organisation.findFirst({ where: { id: organisationId, archivedAt: null } });
    const department = departmentId ? await tx.department.findFirst({ where: { id: departmentId, organisationId, archivedAt: null } }) : null;
    if (!organisation || (departmentId && !department)) throw badRequest('INVALID_PLACE', 'Choose a company or department that is in use.');
    if (!administers(me, organisation, departmentId)) throw forbidden(ONLY_ADMINS);
    const oversees = me.access.can('channel.manage', { organisationId, organisationPath: organisation.path, departmentId });
    if ((wide || announceOnly) && !oversees) throw forbidden('Only people who manage channels can reach everyone.');
    if (wide && departmentId) throw badRequest('INVALID_CHANNEL', 'A department channel cannot cover other companies.');
    if (announceOnly && dto.isPrivate) throw badRequest('INVALID_CHANNEL', 'Announcements are for everyone, so they cannot be private.');
    // Announcements reach everyone they cover without being joined.
    const reached = announceOnly
      ? await tx.user.findMany({
          where: {
            ...staff(),
            status: { in: ['ACTIVE', 'INVITED'] },
            memberships: { some: departmentId ? { departmentId } : { organisation: wide ? { path: { startsWith: organisation.path } } : { id: organisationId } } },
          },
          select: { id: true },
        })
      : [];
    return { organisationId, data: { organisationId, departmentId, wide, announceOnly }, members: reached.map((u) => ({ userId: u.id, role: 'MEMBER' as const })) };
  }

  private record(tx: Tx, c: { id: string; organisationId: string | null }, action: string, metadata: Prisma.InputJsonObject) {
    return this.audit.record(tx, { action, resourceType: 'channel', resourceId: c.id, organisationId: c.organisationId, metadata });
  }
}

function toConversation(me: Principal, c: WithPeople, count: { unread: number; mentions: number } | undefined, online: Set<string>): ConversationDto {
  const others = c.kind === 'CHANNEL' ? [] : c.members.filter((m) => m.userId !== me.userId).flatMap((m) => toPersonRef(m.user) ?? []);
  return {
    id: c.id,
    kind: c.kind,
    name: c.kind === 'CHANNEL' ? c.name : others.map((p) => `${p.firstName} ${p.lastName}`).join(', '),
    isPrivate: c.isPrivate,
    announceOnly: c.announceOnly,
    archived: c.archivedAt !== null,
    others,
    online: c.kind === 'DIRECT' && others.some((p) => online.has(p.id)),
    unread: count?.unread ?? 0,
    mentions: count?.mentions ?? 0,
    muted: c.members.find((m) => m.userId === me.userId)?.muted ?? false,
    lastMessageAt: c.lastMessageAt,
  };
}

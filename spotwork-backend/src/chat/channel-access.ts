import type { Principal } from '../access/decorators.js';
import { notFound } from '../common/errors.js';
import { createHash } from 'node:crypto';
import type { PermissionKey } from '../access/catalog.js';
import type { Prisma, ProjectRole } from '../generated/prisma/client.js';
import type { LiveService } from '../live/live.service.js';
import type { Tx } from '../prisma/prisma.service.js';

/**
 * Contractors and guests cannot see the company around them, so public channels
 * are not open to them either. They are in the channels they are added to.
 */
export const staff = () =>
  ({
    roleAssignments: {
      some: {
        role: { permissions: { some: { permissionKey: 'organisation.read' satisfies PermissionKey } } },
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
      },
    },
  }) satisfies Prisma.UserWhereInput;

/** Where someone works, which decides the channels open to them. */
export interface Places {
  isStaff: boolean;
  organisations: string[];
  /** Those organisations and every one above them. */
  above: string[];
  departments: string[];
}

export async function placesOf(tx: Tx, userId: string): Promise<Places> {
  const [rows, isStaff] = await Promise.all([
    tx.membership.findMany({ where: { userId }, select: { organisationId: true, departmentId: true, organisation: { select: { path: true } } } }),
    tx.user.count({ where: { id: userId, ...staff() } }),
  ]);
  return {
    isStaff: isStaff > 0,
    organisations: [...new Set(rows.map((r) => r.organisationId))],
    above: [...new Set(rows.flatMap((r) => r.organisation.path.split('/').filter(Boolean)))],
    departments: rows.flatMap((r) => r.departmentId ?? []),
  };
}

/** Channels whose place covers someone. Those of a project follow its members instead. */
export const channelsFor = (p: Places) =>
  ({
    kind: 'CHANNEL',
    projectId: null,
    OR: [
      { departmentId: { in: p.departments } },
      { departmentId: null, organisationId: { in: p.organisations } },
      { departmentId: null, wide: true, organisationId: { in: p.above } },
    ],
  }) satisfies Prisma.ChannelWhereInput;

/** Those anyone there may read, join and be told about. */
export const openTo = (p: Places) => (p.isStaff ? channelsFor(p) : { id: { in: [] as string[] } }) satisfies Prisma.ChannelWhereInput;

/**
 * What someone may read: conversations they are in, and public channels where
 * they work. No role opens a private channel or anyone's direct messages.
 */
export const readable = (userId: string, p: Places): Prisma.ChannelWhereInput => ({
  OR: [{ members: { some: { userId } } }, { ...openTo(p), isPrivate: false, archivedAt: null }],
});

export const channelInclude = (me: Principal) =>
  ({ organisation: true, members: { where: { userId: me.userId } } }) satisfies Prisma.ChannelInclude;
type WithRights = Prisma.ChannelGetPayload<{ include: ReturnType<typeof channelInclude> }>;

/** Channels are made, and people brought into them, only by administrators of the place: whoever may open the admin portal for it. */
export const administers = (me: Principal, place: { id: string; path: string }, departmentId: string | null) =>
  me.access.can('admin.access', { organisationId: place.id, organisationPath: place.path, departmentId });

export function channelRights(me: Principal, c: Omit<WithRights, 'members'> & { members: { userId: string; role: string }[] }) {
  const mine = c.members.find((m) => m.userId === me.userId);
  const oversees =
    !c.isPrivate &&
    c.organisation !== null &&
    me.access.can('channel.manage', { organisationId: c.organisation.id, organisationPath: c.organisation.path, departmentId: c.departmentId });
  const canManage = c.kind === 'CHANNEL' && (mine?.role === 'MANAGER' || oversees);
  // The people of a project's channel follow the project. An administrator still cannot let themselves into a private one.
  const canAdd = c.kind === 'CHANNEL' && !c.projectId && !c.archivedAt && c.organisation !== null && (Boolean(mine) || !c.isPrivate) && administers(me, c.organisation, c.departmentId);
  return { joined: Boolean(mine), canManage, canAdd, canPost: Boolean(mine) && !c.archivedAt && (!c.announceOnly || canManage) };
}

/** Locks a channel the caller may read. Messages and people of one channel change one at a time. */
export async function lockChannel(tx: Tx, me: Principal, id: string) {
  await tx.$queryRaw`SELECT 1 FROM "Channel" WHERE "id" = ${id}::uuid FOR UPDATE`;
  const channel = await tx.channel.findFirst({
    where: { AND: [{ id }, readable(me.userId, await placesOf(tx, me.userId))] },
    include: channelInclude(me),
  });
  if (!channel) throw notFound('That channel');
  return { channel, ...channelRights(me, channel) };
}

/**
 * Brings someone's channels in line with where they now work: out of those that
 * no longer cover them, and into announcements that do.
 */
export async function settleChannels(tx: Tx, live: LiveService, userId: string): Promise<void> {
  const places = await placesOf(tx, userId);
  const joined = { kind: 'CHANNEL', projectId: null, members: { some: { userId } } } satisfies Prisma.ChannelWhereInput;
  // Compared here, not with NOT in the query: that would pass over channels without a department.
  const kept = new Set((await tx.channel.findMany({ where: { AND: [joined, channelsFor(places)] }, select: { id: true } })).map((c) => c.id));
  const lost = (await tx.channel.findMany({ where: joined, select: { id: true } })).filter((c) => !kept.has(c.id));
  const news = await tx.channel.findMany({
    where: { ...openTo(places), announceOnly: true, archivedAt: null, members: { none: { userId } } },
    select: { id: true, lastSeq: true },
  });
  const channelId = { in: lost.map((c) => c.id) };
  if (lost.length) {
    // Waits for a message being sent, so none reaches them afterwards.
    await tx.$queryRaw`SELECT 1 FROM "Channel" WHERE "id" = ANY(${channelId.in}::uuid[]) ORDER BY "id" FOR UPDATE`;
    await tx.channelMember.deleteMany({ where: { userId, channelId } });
  }
  // Earlier announcements are there to read, but do not count as unread.
  await tx.channelMember.createMany({ data: news.map((c) => ({ channelId: c.id, userId, readSeq: c.lastSeq })), skipDuplicates: true });
  for (const c of [...lost, ...news]) await live.tell(tx, [userId], { type: 'channels', channelId: c.id });
}

/** Keeps the people of a project's channel the same as those of the project. Null when they leave it. */
export async function followProject(tx: Tx, live: LiveService, projectId: string, userId: string, projectRole: ProjectRole | null): Promise<void> {
  const [channel] = await tx.$queryRaw<{ id: string; lastSeq: number }[]>`SELECT "id", "lastSeq" FROM "Channel" WHERE "projectId" = ${projectId}::uuid FOR UPDATE`;
  if (!channel) return;
  const key = { channelId: channel.id, userId };
  const role = projectRole === 'MANAGER' ? 'MANAGER' : 'MEMBER';
  const before = await tx.channelMember.findMany({ where: { channelId: channel.id }, select: { userId: true } });
  if (projectRole) await tx.channelMember.upsert({ where: { channelId_userId: key }, create: { ...key, role, readSeq: channel.lastSeq }, update: { role } });
  else await tx.channelMember.deleteMany({ where: key });
  await live.tell(tx, [userId, ...before.map((m) => m.userId)], { type: 'channels', channelId: channel.id });
}

/** Whom someone may write to or invite: colleagues in their directory, and people met in a project or channel. */
export const acquainted = (me: Principal): Prisma.UserWhereInput => ({
  status: 'ACTIVE',
  OR: [
    me.access.userWhere('employee.read'),
    { projectMembers: { some: { project: { members: { some: { userId: me.userId } } } } } },
    { channelMembers: { some: { channel: { wide: false, members: { some: { userId: me.userId } } } } } },
  ],
});

/** Its page in the workspace. */
export const chatLink = (channelId: string) => `/chat/${channelId}`;

/** The same for the same people, in any order. */
export const conversationKey = (userIds: string[]) => createHash('sha256').update([...userIds].sort().join()).digest('hex');

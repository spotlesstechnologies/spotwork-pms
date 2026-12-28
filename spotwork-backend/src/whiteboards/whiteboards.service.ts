import { Injectable } from '@nestjs/common';
import type { Principal } from '../access/decorators.js';
import { acquainted, placesOf } from '../chat/channel-access.js';
import { badRequest, conflict, forbidden, notFound } from '../common/errors.js';
import { personRefSelect, toPersonRef } from '../common/person.dto.js';
import type { Prisma } from '../generated/prisma/client.js';
import { LiveService } from '../live/live.service.js';
import { NotifierService } from '../notifications/notifier.service.js';
import { ScopeService } from '../organisation/scope.service.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';
import { rightsInclude, rightsOn, visibleProjects } from '../projects/project-access.js';
import { BOARD_TEMPLATES, type BoardItem, cleanItem } from './board-items.js';
import type {
  BoardTemplateListDto,
  ChangeWhiteboardDto,
  CreateWhiteboardDto,
  PlacedItemDto,
  ShareWhiteboardDto,
  UpdateWhiteboardDto,
  WhiteboardChangesDto,
  WhiteboardCommentListDto,
  WhiteboardDto,
  WhiteboardPageDto,
  WhiteboardQuery,
  WhiteboardSummaryDto,
} from './whiteboards.dto.js';

const MOST_ITEMS = 5_000;
const MOST_BOARDS = 500;

const include = (me: Principal) =>
  ({
    owner: personRefSelect,
    organisation: { select: { name: true } },
    department: { select: { name: true } },
    project: { include: rightsInclude(me) },
    shares: { include: { user: personRefSelect }, orderBy: { userId: 'asc' } },
  }) satisfies Prisma.WhiteboardInclude;
type Row = Prisma.WhiteboardGetPayload<{ include: ReturnType<typeof include> }>;
const json = (item: BoardItem) => item as unknown as Prisma.InputJsonObject;

/**
 * A board belongs to whoever made it. They can open it to people, and to a
 * project, department or company. No role opens a board that is kept private.
 */
@Injectable()
export class WhiteboardsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly live: LiveService,
    private readonly notifier: NotifierService,
    private readonly scope: ScopeService,
  ) {}

  templates(): BoardTemplateListDto {
    return { items: BOARD_TEMPLATES.map(({ key, name, about }) => ({ key, name, about })), total: BOARD_TEMPLATES.length };
  }

  async list(me: Principal, { view, projectId, search, page, pageSize }: WhiteboardQuery): Promise<WhiteboardPageDto> {
    const views: Record<WhiteboardQuery['view'], Prisma.WhiteboardWhereInput> = {
      mine: { ownerId: me.userId, deletedAt: null },
      shared: { AND: [{ OR: [{ ownerId: null }, { ownerId: { not: me.userId } }] }, await this.visible(this.prisma, me)] },
      bin: { ownerId: me.userId, deletedAt: { not: null } },
    };
    const where: Prisma.WhiteboardWhereInput = { AND: [views[view], { projectId }, search ? { title: { contains: search, mode: 'insensitive' } } : {}] };
    const [rows, total] = await Promise.all([
      this.prisma.whiteboard.findMany({ where, include: include(me), orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }], skip: (page - 1) * pageSize, take: pageSize }),
      this.prisma.whiteboard.count({ where }),
    ]);
    return { items: rows.map(toSummary), total, page, pageSize };
  }

  async get(me: Principal, id: string): Promise<WhiteboardDto> {
    const b = await this.find(this.prisma, me, id);
    const items = await this.prisma.whiteboardItem.findMany({ where: { boardId: id, removed: false }, orderBy: { id: 'asc' } });
    return {
      ...toSummary(b),
      seq: b.seq,
      items: items.map(toPlaced),
      projectId: b.projectId,
      organisationId: b.organisationId,
      departmentId: b.departmentId,
      openToChange: b.openToChange,
      shares: b.shares.flatMap((s) => {
        const person = toPersonRef(s.user);
        return person ? [{ person, canEdit: s.canEdit }] : [];
      }),
      inBin: b.deletedAt !== null,
      isOwner: b.ownerId === me.userId,
      canEdit: mayChange(me, b),
    };
  }

  async create(me: Principal, { title, template, projectId }: CreateWhiteboardDto): Promise<WhiteboardDto> {
    const from = template ? BOARD_TEMPLATES.find((t) => t.key === template) : undefined;
    if (template && !from) throw badRequest('INVALID_TEMPLATE', 'That template was not found.');
    return this.make(me, { title, projectId }, from?.build() ?? []);
  }

  async copy(me: Principal, id: string): Promise<WhiteboardDto> {
    const b = await this.find(this.prisma, me, id);
    const items = await this.prisma.whiteboardItem.findMany({ where: { boardId: id, removed: false } });
    const ids = new Map(items.map((i) => [i.id, crypto.randomUUID() as string]));
    const other = (x?: string | null) => (x ? (ids.get(x) ?? null) : x);
    return this.make(
      me,
      { title: `${b.title} (copy)`.slice(0, 160) },
      items.map((i) => {
        const item = i.data as unknown as BoardItem;
        return { id: ids.get(i.id)!, item: item.kind === 'LINE' ? { ...item, from: other(item.from), to: other(item.to) } : item };
      }),
    );
  }

  private async make(me: Principal, { title, projectId }: { title: string; projectId?: string | null }, items: { id: string; item: BoardItem }[]): Promise<WhiteboardDto> {
    if ((await this.prisma.whiteboard.count({ where: { ownerId: me.userId } })) >= MOST_BOARDS) throw conflict('TOO_MANY_BOARDS', `You can keep ${MOST_BOARDS} whiteboards. Delete some first.`);
    const place = await this.placeFor(this.prisma, me, { projectId });
    const b = await this.prisma.whiteboard.create({
      data: { title, ownerId: me.userId, ...place, seq: 1, items: { create: items.map(({ id, item }) => ({ id, seq: 1, data: json(cleanItem(item)) })) } },
    });
    return this.get(me, b.id);
  }

  async update(me: Principal, id: string, { title, openToChange, projectId, organisationId, departmentId }: UpdateWhiteboardDto): Promise<WhiteboardDto> {
    await this.prisma.$transaction(async (tx) => {
      const b = await this.lock(tx, me, id);
      const moves = [projectId, organisationId, departmentId].some((x) => x !== undefined);
      if (b.ownerId !== me.userId && (moves || openToChange !== undefined)) throw forbidden('Only the owner of a whiteboard decides who can open it.');
      if (!mayChange(me, b)) throw forbidden();
      const place = moves ? await this.placeFor(tx, me, { projectId, organisationId, departmentId }) : {};
      await tx.whiteboard.update({ where: { id }, data: { title, openToChange, ...place, updatedAt: new Date() } });
      // Whoever may still open it comes back by themselves.
      if (moves) await this.live.closeRoom(tx, room(id));
    });
    return this.get(me, id);
  }

  async share(me: Principal, id: string, { people }: ShareWhiteboardDto): Promise<WhiteboardDto> {
    await this.prisma.$transaction(async (tx) => {
      const b = await this.lock(tx, me, id);
      if (b.ownerId !== me.userId) throw forbidden('Only the owner of a whiteboard decides who can open it.');
      const before = new Set(b.shares.map((s) => s.userId));
      const wanted = new Map(people.filter((p) => p.personId !== me.userId).map((p) => [p.personId, p.canEdit]));
      const added = [...wanted.keys()].filter((p) => !before.has(p));
      const known = await tx.user.count({ where: { AND: [{ id: { in: added } }, acquainted(me)] } });
      if (known !== added.length) throw badRequest('PERSON_UNAVAILABLE', 'One of those people has no active account, or is not in your directory.');
      const { count } = await tx.whiteboardShare.deleteMany({ where: { boardId: id, userId: { notIn: [...wanted.keys()] } } });
      for (const [userId, canEdit] of wanted) await tx.whiteboardShare.upsert({ where: { boardId_userId: { boardId: id, userId } }, create: { boardId: id, userId, canEdit }, update: { canEdit } });
      if (count) await this.live.closeRoom(tx, room(id));
      await this.notifier.tell(tx, added, { topic: 'KNOWLEDGE', by: me.userId, title: (who) => `${who} shared a whiteboard with you`, link: `/whiteboards/${id}` });
    });
    return this.get(me, id);
  }

  /** Into the bin, and from the bin for good. */
  async remove(me: Principal, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const b = await this.lock(tx, me, id);
      if (b.ownerId !== me.userId) throw forbidden('Only its owner can delete a whiteboard.');
      if (b.deletedAt) await tx.whiteboard.delete({ where: { id } });
      else await tx.whiteboard.update({ where: { id }, data: { deletedAt: new Date() } });
      await this.live.closeRoom(tx, room(id));
    });
  }

  async restore(me: Principal, id: string): Promise<WhiteboardDto> {
    const { count } = await this.prisma.whiteboard.updateMany({ where: { id, ownerId: me.userId }, data: { deletedAt: null } });
    if (!count) throw notFound('That whiteboard');
    return this.get(me, id);
  }

  // ---- what is on it

  async changes(me: Principal, id: string, since: number): Promise<WhiteboardChangesDto> {
    const b = await this.find(this.prisma, me, id);
    return this.after(this.prisma, id, b.seq, since);
  }

  /** The latest change to each thing counts. Things that nobody touched stay as they are. */
  async change(me: Principal, id: string, { since, changes }: ChangeWhiteboardDto): Promise<WhiteboardChangesDto> {
    const wanted = new Map(changes.map((c) => [c.id, c.item ? cleanItem(c.item) : null]));
    return this.prisma.$transaction(async (tx) => {
      const b = await this.lock(tx, me, id);
      if (!mayChange(me, b)) throw forbidden();
      const ids = [...wanted.keys()];
      const known = new Set((await tx.whiteboardItem.findMany({ where: { boardId: id, id: { in: ids } }, select: { id: true } })).map((i) => i.id));
      const added = ids.filter((i) => !known.has(i) && wanted.get(i));
      if (added.length && (await tx.whiteboardItem.count({ where: { boardId: id, removed: false } })) + added.length > MOST_ITEMS) throw conflict('BOARD_FULL', `A whiteboard holds ${MOST_ITEMS} things. Begin another one.`);
      const seq = b.seq + 1;
      // An id that is in use on another board is refused by the database.
      const { count } = await tx.whiteboardItem.createMany({ data: added.map((i) => ({ id: i, boardId: id, seq, data: json(wanted.get(i)!) })), skipDuplicates: true });
      if (count !== added.length) throw badRequest('INVALID_ITEM', 'Something on the board could not be added. Load it again.');
      for (const itemId of known) {
        const item = wanted.get(itemId);
        await tx.whiteboardItem.update({ where: { id: itemId }, data: item ? { seq, removed: false, data: json(item) } : { seq, removed: true } });
      }
      await tx.whiteboard.update({ where: { id }, data: { seq, updatedAt: new Date() } });
      await this.live.tellRoom(tx, room(id), { type: 'whiteboard', boardId: id, seq });
      return this.after(tx, id, seq, since);
    });
  }

  private async after(tx: Tx, boardId: string, seq: number, since: number): Promise<WhiteboardChangesDto> {
    if (since >= seq) return { seq, items: [] };
    return { seq, items: (await tx.whiteboardItem.findMany({ where: { boardId, seq: { gt: since } }, orderBy: { id: 'asc' } })).map(toPlaced) };
  }

  /** Lets a live connection of the caller hear what happens on the board. */
  async join(me: Principal, id: string, connection: string): Promise<void> {
    await this.find(this.prisma, me, id);
    if (!(await this.prisma.liveConnection.count({ where: { id: connection, userId: me.userId } }))) throw notFound('That connection');
    await this.live.enterRoom(this.prisma, room(id), connection);
  }

  // ---- comments

  async comments(me: Principal, id: string): Promise<WhiteboardCommentListDto> {
    const b = await this.find(this.prisma, me, id);
    const rows = await this.prisma.whiteboardComment.findMany({ where: { boardId: id }, include: { author: personRefSelect }, orderBy: { id: 'desc' }, take: 500 });
    return {
      items: rows.map((c) => ({ id: c.id, itemId: c.itemId, body: c.body, author: toPersonRef(c.author), createdAt: c.createdAt, resolved: c.resolvedAt !== null, canDelete: c.authorId === me.userId || b.ownerId === me.userId })),
      total: rows.length,
    };
  }

  async comment(me: Principal, id: string, body: string, itemId?: string | null): Promise<WhiteboardCommentListDto> {
    await this.prisma.$transaction(async (tx) => {
      const b = await this.lock(tx, me, id);
      if (b.deletedAt) throw conflict('IN_BIN', 'This whiteboard is in the bin.');
      if (itemId && !(await tx.whiteboardItem.count({ where: { id: itemId, boardId: id, removed: false } }))) throw badRequest('INVALID_ITEM', 'That is no longer on the board.');
      await tx.whiteboardComment.create({ data: { boardId: id, authorId: me.userId, body, itemId } });
      await this.live.tellRoom(tx, room(id), { type: 'whiteboard', boardId: id, seq: b.seq });
      await this.notifier.tell(tx, [b.ownerId], { topic: 'KNOWLEDGE', by: me.userId, title: (who) => `${who} commented on your whiteboard ${b.title}`, link: `/whiteboards/${id}` });
    });
    return this.comments(me, id);
  }

  async resolve(me: Principal, id: string, commentId: string, resolved: boolean): Promise<WhiteboardCommentListDto> {
    const b = await this.find(this.prisma, me, id);
    const c = await this.prisma.whiteboardComment.findFirst({ where: { id: commentId, boardId: id } });
    if (!c) throw notFound('That comment');
    if (c.authorId !== me.userId && !mayChange(me, b)) throw forbidden();
    await this.prisma.whiteboardComment.update({ where: { id: commentId }, data: { resolvedAt: resolved ? new Date() : null } });
    return this.comments(me, id);
  }

  async removeComment(me: Principal, id: string, commentId: string): Promise<void> {
    const b = await this.find(this.prisma, me, id);
    const c = await this.prisma.whiteboardComment.findFirst({ where: { id: commentId, boardId: id } });
    if (!c) throw notFound('That comment');
    if (c.authorId !== me.userId && b.ownerId !== me.userId) throw forbidden();
    await this.prisma.whiteboardComment.delete({ where: { id: commentId } });
  }

  // ---- who may do what

  private async visible(tx: Tx, me: Principal): Promise<Prisma.WhiteboardWhereInput> {
    const places = await placesOf(tx, me.userId);
    return {
      deletedAt: null,
      OR: [
        { ownerId: me.userId },
        { shares: { some: { userId: me.userId } } },
        { project: visibleProjects(me) },
        ...(places.isStaff ? [{ projectId: null, departmentId: null, organisationId: { in: places.above } }, { projectId: null, departmentId: { in: places.departments } }] : []),
      ],
    };
  }

  private async find(tx: Tx, me: Principal, id: string): Promise<Row> {
    const b = await tx.whiteboard.findFirst({ where: { AND: [{ id }, { OR: [{ ownerId: me.userId }, await this.visible(tx, me)] }] }, include: include(me) });
    if (!b) throw notFound('That whiteboard');
    return b;
  }

  private async lock(tx: Tx, me: Principal, id: string): Promise<Row> {
    await tx.$queryRaw`SELECT 1 FROM "Whiteboard" WHERE "id" = ${id}::uuid FOR UPDATE`;
    return this.find(tx, me, id);
  }

  /** Someone can open a board only to a place they belong to themselves. */
  private async placeFor(tx: Tx, me: Principal, p: { projectId?: string | null; organisationId?: string | null; departmentId?: string | null }) {
    if (p.projectId) {
      const project = await tx.project.findFirst({ where: { AND: [{ id: p.projectId }, visibleProjects(me)] }, include: rightsInclude(me) });
      if (!project) throw notFound('That project');
      if (!rightsOn(me, project).canContribute) throw forbidden();
      return { projectId: project.id, organisationId: null, departmentId: null };
    }
    if (!p.organisationId) return { projectId: null, organisationId: null, departmentId: null };
    const place = await this.scope.resolve(tx, { organisationId: p.organisationId, departmentId: p.departmentId });
    const mine = await placesOf(tx, me.userId);
    if (!mine.isStaff || !(place.departmentId ? mine.departments.includes(place.departmentId) : mine.above.includes(place.organisationId))) throw forbidden('You can open a whiteboard only to a place where you work.');
    return { projectId: null, organisationId: place.organisationId, departmentId: place.departmentId };
  }
}

const room = (id: string) => `board:${id}`;

function mayChange(me: Principal, b: Row): boolean {
  if (b.deletedAt) return false;
  if (b.ownerId === me.userId || b.shares.some((s) => s.userId === me.userId && s.canEdit)) return true;
  if (!b.openToChange) return false;
  // `find` has made sure that the caller belongs to its place, unless it was only shared with them.
  if (b.project) return rightsOn(me, b.project).canContribute;
  return b.organisationId !== null && !b.shares.some((s) => s.userId === me.userId);
}

const toSummary = (b: Row): WhiteboardSummaryDto => ({
  id: b.id,
  title: b.title,
  owner: toPersonRef(b.owner),
  placeName: b.project?.name ?? (b.organisation ? (b.department ? `${b.department.name}, ${b.organisation.name}` : b.organisation.name) : null),
  sharedWith: b.shares.length,
  updatedAt: b.updatedAt,
});

const toPlaced = (i: { id: string; removed: boolean; data: Prisma.JsonValue }): PlacedItemDto => ({ id: i.id, item: i.removed ? null : (i.data as unknown as BoardItem) });

import { Injectable } from '@nestjs/common';
import type { Principal } from '../access/decorators.js';
import { acquainted } from '../chat/channel-access.js';
import { badRequest, conflict, forbidden, notFound } from '../common/errors.js';
import { personRefSelect, toPersonRef } from '../common/person.dto.js';
import { cleanRichText, doc, excerpt, safeLink, words } from '../common/rich-text.js';
import { EventsService } from '../events/events.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { NotifierService } from '../notifications/notifier.service.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';
import { visibleProjects } from '../projects/project-access.js';
import type { BookmarkListDto, CreateBookmarkDto, CreateNoteDto, NotebookListDto, NoteDto, NotePageDto, NoteQuery, NoteSummaryDto, SaveNoteDto, ShareNoteDto } from './notes.dto.js';

const MOST_NOTES = 5_000;
const MOST_SMALL = 200;

const include = {
  owner: personRefSelect,
  shares: { include: { user: personRefSelect }, orderBy: { userId: 'asc' } },
} satisfies Prisma.NoteInclude;
type Row = Prisma.NoteGetPayload<{ include: typeof include }>;

/**
 * Notes belong to one person. Others read only what that person shares with
 * them, and no role changes that: not the CEO's, and not an administrator's.
 */
@Injectable()
export class NotesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifier: NotifierService,
    private readonly events: EventsService,
  ) {}

  async list(me: Principal, { view, kind, notebookId, projectId, eventId, search, page, pageSize }: NoteQuery): Promise<NotePageDto> {
    const term = search?.trim();
    const found = term ? { contains: term, mode: 'insensitive' as const } : undefined;
    const views: Record<NoteQuery['view'], Prisma.NoteWhereInput> = {
      mine: { ownerId: me.userId, deletedAt: null },
      shared: { deletedAt: null, shares: { some: { userId: me.userId } } },
      bin: { ownerId: me.userId, deletedAt: { not: null } },
    };
    const where: Prisma.NoteWhereInput = { AND: [views[view], { kind, notebookId, projectId, eventId }, found ? { OR: [{ title: found }, { text: found }] } : {}] };
    const [rows, total] = await Promise.all([
      this.prisma.note.findMany({ where, include, orderBy: [...(view === 'mine' ? [{ pinned: 'desc' as const }] : []), { updatedAt: 'desc' }, { id: 'desc' }], skip: (page - 1) * pageSize, take: pageSize }),
      this.prisma.note.count({ where }),
    ]);
    return { items: rows.map((n) => toSummary(me, n, term)), total, page, pageSize };
  }

  async get(me: Principal, id: string): Promise<NoteDto> {
    const n = await this.find(this.prisma, me, id);
    const [project, event] = await Promise.all([
      n.projectId ? this.prisma.project.findFirst({ where: { AND: [{ id: n.projectId }, visibleProjects(me)] }, select: { id: true, name: true } }) : null,
      n.eventId ? this.events.get(me, n.eventId).then((e) => ({ id: e.id, name: e.title }), () => null) : null,
    ]);
    const isOwner = n.ownerId === me.userId;
    return {
      ...toSummary(me, n),
      content: n.content as object,
      version: n.version,
      project,
      event,
      // Those it is shared with see who else reads it.
      shares: n.shares.flatMap((s) => {
        const person = toPersonRef(s.user);
        return person ? [{ person, canEdit: s.canEdit }] : [];
      }),
      inBin: n.deletedAt !== null,
      isOwner,
      canEdit: !n.deletedAt && (isOwner || n.shares.some((s) => s.userId === me.userId && s.canEdit)),
    };
  }

  async create(me: Principal, { text, ...dto }: CreateNoteDto): Promise<NoteDto> {
    if ((await this.prisma.note.count({ where: { ownerId: me.userId } })) >= MOST_NOTES) throw conflict('TOO_MANY_NOTES', 'You have reached the most notes one person can keep. Delete some first.');
    const clean = cleanRichText(doc(...(text ?? '').split('\n').map(words)));
    await this.checkPlaces(me, dto);
    const n = await this.prisma.note.create({ data: { ...dto, ownerId: me.userId, content: clean.content as unknown as Prisma.InputJsonObject, text: clean.text } });
    return this.get(me, n.id);
  }

  async save(me: Principal, id: string, { version, title, content, remindAt, ...own }: SaveNoteDto): Promise<NoteDto> {
    const clean = content ? cleanRichText(content) : null;
    if (clean?.pictures.length) throw badRequest('INVALID_CONTENT', 'Notes hold words only. Use a page of the knowledge base for pictures.');
    const written = title !== undefined || clean !== null;
    await this.checkPlaces(me, own);
    if (remindAt && remindAt.getTime() < Date.now()) throw badRequest('INVALID_TIME', 'Choose a time that is still to come.');
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "Note" WHERE "id" = ${id}::uuid FOR UPDATE`;
      const n = await this.find(tx, me, id);
      const isOwner = n.ownerId === me.userId;
      if (n.deletedAt) throw conflict('IN_BIN', 'This note is in the bin. Bring it back to change it.');
      if (!isOwner && !n.shares.some((s) => s.userId === me.userId && s.canEdit)) throw forbidden();
      if (!isOwner && (remindAt !== undefined || Object.values(own).some((v) => v !== undefined))) throw forbidden('Only the owner of a note can change this.');
      if (written && n.version !== version) throw conflict('CHANGED_MEANWHILE', 'Someone else has changed this note meanwhile. Copy what you wrote, then load it again.');
      await tx.note.update({
        where: { id },
        data: {
          ...own,
          title,
          ...(remindAt === undefined ? {} : { remindAt, remindedAt: null }),
          ...(clean ? { content: clean.content as unknown as Prisma.InputJsonObject, text: clean.text } : {}),
          // Pinning a note or moving it to a notebook does not make it the latest one.
          ...(written ? { version: { increment: 1 }, updatedAt: new Date() } : {}),
        },
      });
    });
    return this.get(me, id);
  }

  async share(me: Principal, id: string, { people }: ShareNoteDto): Promise<NoteDto> {
    await this.prisma.$transaction(async (tx) => {
      const n = await this.own(tx, me, id);
      const before = new Set(n.shares.map((s) => s.userId));
      const wanted = new Map(people.filter((p) => p.personId !== me.userId).map((p) => [p.personId, p.canEdit]));
      const added = [...wanted.keys()].filter((p) => !before.has(p));
      const known = await tx.user.count({ where: { AND: [{ id: { in: added } }, acquainted(me)] } });
      if (known !== added.length) throw badRequest('PERSON_UNAVAILABLE', 'One of those people has no active account, or is not in your directory.');
      await tx.noteShare.deleteMany({ where: { noteId: id, userId: { notIn: [...wanted.keys()] } } });
      for (const [userId, canEdit] of wanted) await tx.noteShare.upsert({ where: { noteId_userId: { noteId: id, userId } }, create: { noteId: id, userId, canEdit }, update: { canEdit } });
      // The title is private too, until they open it.
      await this.notifier.tell(tx, added, { topic: 'KNOWLEDGE', by: me.userId, title: (who) => `${who} shared a note with you`, link: `/notes/${id}` });
    });
    return this.get(me, id);
  }

  /** The owner puts it in the bin, or deletes it for good from there. Anyone else only stops reading it. */
  async remove(me: Principal, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const n = await this.find(tx, me, id);
      if (n.ownerId !== me.userId) await tx.noteShare.deleteMany({ where: { noteId: id, userId: me.userId } });
      else if (n.deletedAt) await tx.note.delete({ where: { id } });
      else await tx.note.update({ where: { id }, data: { deletedAt: new Date(), pinned: false } });
    });
  }

  async restore(me: Principal, id: string): Promise<NoteDto> {
    await this.own(this.prisma, me, id);
    await this.prisma.note.update({ where: { id }, data: { deletedAt: null } });
    return this.get(me, id);
  }

  // ---- notebooks and bookmarks

  async notebooks(me: Principal): Promise<NotebookListDto> {
    const rows = await this.prisma.notebook.findMany({ where: { ownerId: me.userId }, include: { _count: { select: { notes: { where: { deletedAt: null } } } } }, orderBy: { name: 'asc' } });
    return { items: rows.map((b) => ({ id: b.id, name: b.name, notes: b._count.notes })), total: rows.length };
  }
  async createNotebook(me: Principal, name: string): Promise<NotebookListDto> {
    if ((await this.prisma.notebook.count({ where: { ownerId: me.userId } })) >= MOST_SMALL) throw conflict('TOO_MANY_NOTEBOOKS', `You can keep ${MOST_SMALL} notebooks.`);
    await this.prisma.notebook.create({ data: { ownerId: me.userId, name } });
    return this.notebooks(me);
  }
  async renameNotebook(me: Principal, id: string, name: string): Promise<NotebookListDto> {
    const { count } = await this.prisma.notebook.updateMany({ where: { id, ownerId: me.userId }, data: { name } });
    if (!count) throw notFound('That notebook');
    return this.notebooks(me);
  }
  /** Its notes stay, outside any notebook. */
  async removeNotebook(me: Principal, id: string): Promise<void> {
    const { count } = await this.prisma.notebook.deleteMany({ where: { id, ownerId: me.userId } });
    if (!count) throw notFound('That notebook');
  }

  async bookmarks(me: Principal): Promise<BookmarkListDto> {
    const items = await this.prisma.bookmark.findMany({ where: { ownerId: me.userId }, select: { id: true, title: true, url: true }, orderBy: { title: 'asc' } });
    return { items, total: items.length };
  }
  async addBookmark(me: Principal, { title, url }: CreateBookmarkDto): Promise<BookmarkListDto> {
    // Someone who types "example.com" means the website.
    const address = safeLink(url) ?? (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(url) ? safeLink(`https://${url}`) : null);
    if (!address) throw badRequest('INVALID_LINK', 'That is not an address that can be opened. It should begin with https://');
    if ((await this.prisma.bookmark.count({ where: { ownerId: me.userId } })) >= MOST_SMALL) throw conflict('TOO_MANY_BOOKMARKS', `You can keep ${MOST_SMALL} bookmarks.`);
    await this.prisma.bookmark.create({ data: { ownerId: me.userId, title, url: address } });
    return this.bookmarks(me);
  }
  async removeBookmark(me: Principal, id: string): Promise<void> {
    const { count } = await this.prisma.bookmark.deleteMany({ where: { id, ownerId: me.userId } });
    if (!count) throw notFound('That bookmark');
  }

  // ----

  private async find(tx: Tx, me: Principal, id: string): Promise<Row> {
    const n = await tx.note.findFirst({ where: { id, OR: [{ ownerId: me.userId }, { deletedAt: null, shares: { some: { userId: me.userId } } }] }, include });
    if (!n) throw notFound('That note');
    return n;
  }
  private async own(tx: Tx, me: Principal, id: string): Promise<Row> {
    const n = await this.find(tx, me, id);
    if (n.ownerId !== me.userId) throw forbidden('Only the owner of a note can do this.');
    return n;
  }

  /** A note can be linked only to what its owner can open. */
  private async checkPlaces(me: Principal, { notebookId, projectId, eventId }: { notebookId?: string | null; projectId?: string | null; eventId?: string | null }) {
    if (notebookId && !(await this.prisma.notebook.count({ where: { id: notebookId, ownerId: me.userId } }))) throw notFound('That notebook');
    if (projectId && !(await this.prisma.project.count({ where: { AND: [{ id: projectId }, visibleProjects(me)] } }))) throw notFound('That project');
    if (eventId) await this.events.get(me, eventId);
  }
}

const toSummary = (me: Principal, n: Row, term?: string): NoteSummaryDto => {
  const mine = n.ownerId === me.userId;
  return {
    id: n.id,
    title: n.title,
    kind: n.kind,
    excerpt: excerpt(n.text, term),
    pinned: mine && n.pinned,
    owner: toPersonRef(n.owner),
    notebookId: mine ? n.notebookId : null,
    remindAt: mine && !n.remindedAt ? n.remindAt : null,
    sharedWith: n.shares.length,
    updatedAt: n.updatedAt,
  };
};

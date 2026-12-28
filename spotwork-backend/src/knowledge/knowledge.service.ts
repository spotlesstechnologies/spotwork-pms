import { Injectable } from '@nestjs/common';
import type { Principal } from '../access/decorators.js';
import { AuditService } from '../audit/audit.service.js';
import { staff } from '../chat/channel-access.js';
import { badRequest, conflict, forbidden, notFound } from '../common/errors.js';
import type { PageQuery } from '../common/pagination.dto.js';
import { personRefSelect, toPersonRef } from '../common/person.dto.js';
import { cleanRichText, EMPTY_TEXT, excerpt, type RichNode } from '../common/rich-text.js';
import { fileInclude, toFile } from '../files/files.dto.js';
import { FilesService } from '../files/files.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { NotifierService } from '../notifications/notifier.service.js';
import { ScopeService } from '../organisation/scope.service.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';
import { visibleProjects } from '../projects/project-access.js';
import { findPage, findSpace, lockPage, readableSpaces, spaceInclude, type SpaceRights, type SpaceRow, spaceRights } from './knowledge-access.js';
import type {
  CreateWikiPageDto,
  CreateWikiSpaceDto,
  DeclineWikiPageDto,
  MoveWikiPageDto,
  PageTemplateListDto,
  PublishWikiPageDto,
  SaveWikiPageDto,
  UpdateWikiSpaceDto,
  WikiCommentPageDto,
  WikiHitDto,
  WikiHitPageDto,
  WikiPageDto,
  WikiSearchQuery,
  WikiSpaceDetailDto,
  WikiSpaceDto,
  WikiSpacePageDto,
  WikiSpaceQuery,
  WikiTreeItemDto,
  WikiVersionDetailDto,
  WikiVersionListDto,
  WikiWaitingDto,
} from './knowledge.dto.js';
import { PAGE_TEMPLATES } from './page-templates.js';

const MOST_PAGES = 2_000;
const DEEPEST = 8;
const MOST_FILES = 100;

const asJson = (content: RichNode) => content as unknown as Prisma.InputJsonObject;
const link = (p: { id: string }) => `/knowledge/${p.id}`;
type Leaf = Prisma.WikiPageGetPayload<{ select: typeof leaf }>;
const leaf = { id: true, title: true, publishedTitle: true, parentId: true, position: true, kind: true, state: true, publishedAt: true, archivedAt: true } satisfies Prisma.WikiPageSelect;
const live = { archivedAt: null, publishedAt: { not: null } } satisfies Prisma.WikiPageWhereInput;

/**
 * Spaces hold pages, and pages hold pages. What is being written is seen only
 * by writers; everyone else reads what was last published.
 */
@Injectable()
export class KnowledgeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly scope: ScopeService,
    private readonly files: FilesService,
    private readonly notifier: NotifierService,
  ) {}

  // ---- spaces

  async spaces(me: Principal, { search, organisationId, projectId, page, pageSize }: WikiSpaceQuery): Promise<WikiSpacePageDto> {
    const where: Prisma.WikiSpaceWhereInput = {
      AND: [
        await readableSpaces(this.prisma, me),
        { archivedAt: null },
        organisationId ? { organisation: { path: { contains: `/${organisationId}/` } } } : {},
        projectId ? { projectId } : {},
        search ? { name: { contains: search, mode: 'insensitive' } } : {},
      ],
    };
    const [rows, total] = await Promise.all([
      this.prisma.wikiSpace.findMany({ where, include: { ...spaceInclude(me), _count: { select: { pages: { where: live } } } }, orderBy: [{ organisation: { path: 'asc' } }, { name: 'asc' }], skip: (page - 1) * pageSize, take: pageSize }),
      this.prisma.wikiSpace.count({ where }),
    ]);
    return { items: rows.map((s) => toSpace(s, spaceRights(me, s), s._count.pages)), total, page, pageSize };
  }

  async space(me: Principal, id: string): Promise<WikiSpaceDetailDto> {
    const { space, rights } = await findSpace(this.prisma, me, id);
    const [pages, writers] = await Promise.all([
      this.prisma.wikiPage.findMany({ where: { spaceId: id }, select: leaf, orderBy: [{ position: 'asc' }, { id: 'asc' }] }),
      this.prisma.wikiWriter.findMany({ where: { spaceId: id }, include: { user: personRefSelect } }),
    ]);
    const shown = pages.filter((p) => !p.archivedAt && (rights.seesDrafts || p.publishedAt));
    return {
      ...toSpace(space, rights, pages.filter((p) => !p.archivedAt && p.publishedAt).length),
      writers: writers.flatMap((w) => toPersonRef(w.user) ?? []),
      tree: inOrder(shown, pages).map((p) => toLeaf(p, rights)),
      bin: rights.seesDrafts ? pages.filter((p) => p.archivedAt).map((p) => toLeaf(p, rights)) : [],
    };
  }

  async createSpace(me: Principal, { projectId, organisationId, departmentId, ...dto }: CreateWikiSpaceDto): Promise<WikiSpaceDetailDto> {
    const id = await this.prisma.$transaction(async (tx) => {
      const place = await this.placeFor(tx, me, { projectId, organisationId, departmentId });
      const space = await tx.wikiSpace.create({ data: { ...dto, ...place } });
      await this.record(tx, me, space, 'knowledge.space_created', space.name, 'wiki_space');
      return space.id;
    });
    return this.space(me, id);
  }

  private async placeFor(tx: Tx, me: Principal, dto: { projectId?: string | null; organisationId?: string; departmentId?: string | null }) {
    if (dto.projectId) {
      const project = await tx.project.findFirst({ where: { AND: [{ id: dto.projectId, archivedAt: null }, visibleProjects(me)] }, include: { organisation: true, members: { where: { userId: me.userId } } } });
      if (!project) throw notFound('That project');
      const manages = project.members[0]?.role === 'MANAGER' || me.access.can('project.manage', { organisationId: project.organisationId, organisationPath: project.organisation.path, departmentId: project.departmentId });
      if (!manages) throw forbidden();
      return { projectId: project.id, organisationId: project.organisationId, departmentId: null };
    }
    if (!dto.organisationId) throw badRequest('INVALID_PLACE', 'Choose a company, a department or a project.');
    const place = await this.scope.resolve(tx, { organisationId: dto.organisationId, departmentId: dto.departmentId });
    if (!me.access.can('knowledge.manage', place)) throw forbidden();
    return { organisationId: place.organisationId, departmentId: place.departmentId, projectId: null };
  }

  async updateSpace(me: Principal, id: string, { writerIds, archived, ...dto }: UpdateWikiSpaceDto): Promise<WikiSpaceDetailDto> {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "WikiSpace" WHERE "id" = ${id}::uuid FOR UPDATE`;
      const { space, rights } = await findSpace(tx, me, id);
      if (!rights.canManage) throw forbidden();
      if (writerIds) {
        const before = (await tx.wikiWriter.findMany({ where: { spaceId: id } })).map((w) => w.userId);
        const added = writerIds.filter((w) => !before.includes(w));
        const known = await tx.user.count({ where: { AND: [{ id: { in: added }, status: 'ACTIVE' }, { OR: [me.access.userWhere('employee.read'), ...(space.projectId ? [{ projectMembers: { some: { projectId: space.projectId } } }] : [])] }] } });
        if (known !== added.length) throw badRequest('PERSON_UNAVAILABLE', 'One of those people has no active account.');
        await tx.wikiWriter.deleteMany({ where: { spaceId: id, userId: { notIn: writerIds } } });
        await tx.wikiWriter.createMany({ data: added.map((userId) => ({ spaceId: id, userId })) });
        await this.notifier.tell(tx, added, { topic: 'KNOWLEDGE', by: me.userId, title: (who) => `${who} made you a writer of ${space.name}`, link: `/knowledge/spaces/${id}` });
      }
      const changed = await tx.wikiSpace.update({ where: { id }, data: { ...dto, ...(archived === undefined ? {} : { archivedAt: archived ? (space.archivedAt ?? new Date()) : null }) } });
      await this.record(tx, me, changed, 'knowledge.space_updated', changed.name, 'wiki_space');
    });
    return this.space(me, id);
  }

  // ---- pages

  templates(): PageTemplateListDto {
    return { items: PAGE_TEMPLATES.map(({ key, name, about }) => ({ key, name, about })), total: PAGE_TEMPLATES.length };
  }

  async page(me: Principal, id: string, draft: boolean): Promise<WikiPageDto> {
    const { page: p, rights } = await findPage(this.prisma, me, id);
    if (draft && !rights.seesDrafts) throw forbidden();
    // Writers see a page that was never published as it is being written.
    const writing = draft || !p.publishedAt;
    const [people, files, above] = await Promise.all([
      this.prisma.user.findMany({ where: { id: { in: [p.publishedById, p.updatedById].filter((x) => x !== null) } }, select: personRefSelect.select }),
      this.prisma.storedFile.findMany({ where: { pageId: id }, include: fileInclude, orderBy: { id: 'asc' } }),
      this.above(p.parentId, p.spaceId, rights),
    ]);
    const person = (userId: string | null) => toPersonRef(people.find((u) => u.id === userId) ?? null);
    const hasChanges = !p.publishedAt || p.title !== p.publishedTitle || JSON.stringify(p.content) !== JSON.stringify(p.publishedContent);
    return {
      id,
      spaceId: p.spaceId,
      spaceName: p.space.name,
      title: writing ? p.title : p.publishedTitle,
      kind: p.kind,
      state: rights.seesDrafts ? p.state : 'PUBLISHED',
      content: (writing ? p.content : p.publishedContent) as object,
      version: p.version,
      publishedAt: p.publishedAt,
      publishedBy: person(p.publishedById),
      hasChanges: rights.seesDrafts && hasChanges,
      updatedAt: rights.seesDrafts ? p.updatedAt : p.publishedAt!,
      updatedBy: person(rights.seesDrafts ? p.updatedById : p.publishedById),
      above,
      // Of a draft's pictures and files, readers learn only once it is published.
      files: (rights.seesDrafts ? files : files.filter((f) => !f.onlyDraft)).map(toFile),
      reviewNote: rights.seesDrafts ? p.reviewNote : '',
      archived: p.archivedAt !== null,
      canWrite: rights.canWrite && !p.archivedAt,
      canPublish: rights.canPublish && !p.archivedAt,
    };
  }

  private async above(parentId: string | null, spaceId: string, rights: SpaceRights) {
    if (!parentId) return [];
    const pages = new Map((await this.prisma.wikiPage.findMany({ where: { spaceId }, select: leaf })).map((p) => [p.id, p]));
    const crumbs: { id: string; title: string }[] = [];
    for (let p = pages.get(parentId), step = 0; p && step < DEEPEST; p = p.parentId ? pages.get(p.parentId) : undefined, step++) {
      if (!p.archivedAt && (rights.seesDrafts || p.publishedAt)) crumbs.unshift({ id: p.id, title: rights.seesDrafts ? p.title : p.publishedTitle });
    }
    return crumbs;
  }

  async createPage(me: Principal, spaceId: string, { title, kind, parentId, template }: CreateWikiPageDto): Promise<WikiPageDto> {
    const from = template ? PAGE_TEMPLATES.find((t) => t.key === template) : undefined;
    if (template && !from) throw badRequest('INVALID_TEMPLATE', 'That template was not found.');
    const id = await this.prisma.$transaction(async (tx) => {
      const { space, rights } = await this.lockSpace(tx, me, spaceId);
      if (!rights.canWrite) throw forbidden();
      if ((await tx.wikiPage.count({ where: { spaceId } })) >= MOST_PAGES) throw conflict('SPACE_FULL', `A space holds ${MOST_PAGES} pages. Begin another one.`);
      if (parentId) await this.checkParent(tx, spaceId, parentId);
      const { _max } = await tx.wikiPage.aggregate({ where: { spaceId, parentId: parentId ?? null }, _max: { position: true } });
      const clean = cleanRichText(from?.content ?? EMPTY_TEXT);
      const page = await tx.wikiPage.create({ data: { spaceId, parentId, title, kind, position: (_max.position ?? 0) + 1, content: asJson(clean.content), createdById: me.userId, updatedById: me.userId } });
      await this.record(tx, me, space, 'knowledge.page_created', title, 'wiki_page', page.id);
      return page.id;
    });
    return this.page(me, id, true);
  }

  /** Saves the draft. Nobody's words are overwritten unseen: each change says which version it began from. */
  async save(me: Principal, id: string, { version, content, title, kind }: SaveWikiPageDto): Promise<WikiPageDto> {
    const clean = content ? cleanRichText(content) : null;
    await this.prisma.$transaction(async (tx) => {
      const { page } = await lockPage(tx, me, id);
      if (page.archivedAt) throw conflict('IN_BIN', 'This page was put aside. Bring it back to change it.');
      if (page.version !== version) throw conflict('CHANGED_MEANWHILE', 'Someone else has changed this page meanwhile. Copy what you wrote, then load it again.');
      if (clean) await this.useFiles(tx, me, id, clean.pictures);
      await tx.wikiPage.update({
        where: { id },
        // Whoever was asked to publish it should not find other words than those sent.
        data: { title, kind, ...(clean ? { content: asJson(clean.content) } : {}), version: { increment: 1 }, updatedById: me.userId, state: 'DRAFT' },
      });
    });
    return this.page(me, id, true);
  }

  async submit(me: Principal, id: string): Promise<WikiPageDto> {
    await this.prisma.$transaction(async (tx) => {
      const { page } = await lockPage(tx, me, id);
      if (page.archivedAt || page.state !== 'DRAFT') throw conflict('NOT_A_DRAFT', 'There is nothing new to send.');
      await tx.wikiPage.update({ where: { id }, data: { state: 'IN_REVIEW', submittedById: me.userId, reviewNote: '' } });
      await this.notifier.tell(tx, await this.publishers(tx, page.space), { topic: 'KNOWLEDGE', by: me.userId, title: (who) => `${who} asks you to publish a page: ${page.title}`, link: `${link(page)}?draft=true` });
    });
    return this.page(me, id, true);
  }

  async publish(me: Principal, id: string, { version, note }: PublishWikiPageDto): Promise<WikiPageDto> {
    await this.prisma.$transaction(async (tx) => {
      const { page, rights } = await lockPage(tx, me, id);
      if (!rights.canPublish) throw forbidden();
      if (page.archivedAt) throw conflict('IN_BIN', 'This page was put aside. Bring it back to publish it.');
      if (page.version !== version) throw conflict('CHANGED_MEANWHILE', 'This page has changed since you read it. Read it again before you publish it.');
      const { text } = cleanRichText(page.content);
      const { _max } = await tx.wikiVersion.aggregate({ where: { pageId: id }, _max: { number: true } });
      await tx.wikiVersion.create({ data: { pageId: id, number: (_max.number ?? 0) + 1, title: page.title, content: page.content as Prisma.InputJsonObject, note: note ?? '', publishedById: me.userId } });
      await tx.wikiPage.update({
        where: { id },
        data: { state: 'PUBLISHED', publishedTitle: page.title, publishedContent: page.content as Prisma.InputJsonObject, publishedText: text, publishedAt: new Date(), publishedById: me.userId, reviewNote: '', submittedById: null },
      });
      await tx.storedFile.updateMany({ where: { pageId: id, onlyDraft: true }, data: { onlyDraft: false } });
      await this.record(tx, me, page.space, 'knowledge.page_published', page.title, 'wiki_page', id);
      await this.notifier.tell(tx, [page.submittedById], { topic: 'KNOWLEDGE', by: me.userId, title: (who) => `${who} published your page: ${page.title}`, link: link(page) });
    });
    return this.page(me, id, false);
  }

  async decline(me: Principal, id: string, { note }: DeclineWikiPageDto): Promise<WikiPageDto> {
    await this.prisma.$transaction(async (tx) => {
      const { page, rights } = await lockPage(tx, me, id);
      if (!rights.canPublish) throw forbidden();
      if (page.state !== 'IN_REVIEW') throw conflict('NOT_IN_REVIEW', 'This page is not waiting to be published.');
      await tx.wikiPage.update({ where: { id }, data: { state: 'DRAFT', reviewNote: note, submittedById: null } });
      await this.notifier.tell(tx, [page.submittedById], { topic: 'KNOWLEDGE', by: me.userId, title: (who) => `${who} sent back your page: ${page.title}`, link: `${link(page)}?draft=true` });
    });
    return this.page(me, id, true);
  }

  async move(me: Principal, id: string, { parentId = null, beforeId }: MoveWikiPageDto): Promise<WikiSpaceDetailDto> {
    const spaceId = await this.prisma.$transaction(async (tx) => {
      const { page } = await findPage(tx, me, id);
      // Pages of one space move one at a time, so that no circle can form.
      const { rights } = await this.lockSpace(tx, me, page.spaceId);
      if (!rights.canWrite) throw forbidden();
      if (parentId) await this.checkParent(tx, page.spaceId, parentId, id);
      const others = await tx.wikiPage.findMany({ where: { spaceId: page.spaceId, parentId, id: { not: id } }, select: { id: true }, orderBy: [{ position: 'asc' }, { id: 'asc' }] });
      const at = beforeId ? others.findIndex((o) => o.id === beforeId) : others.length;
      if (at < 0) throw badRequest('INVALID_PLACE', 'The page to put it before is no longer there.');
      const ids = others.map((o) => o.id);
      ids.splice(at, 0, id);
      await tx.wikiPage.update({ where: { id }, data: { parentId } });
      for (const [i, pageId] of ids.entries()) await tx.wikiPage.updateMany({ where: { id: pageId, position: { not: i + 1 } }, data: { position: i + 1 } });
      return page.spaceId;
    });
    return this.space(me, spaceId);
  }

  /** Puts a page aside with every page beneath it. Nothing is lost. */
  async archive(me: Principal, id: string): Promise<WikiSpaceDetailDto> {
    return this.putAside(me, id, new Date());
  }
  async restore(me: Principal, id: string): Promise<WikiSpaceDetailDto> {
    return this.putAside(me, id, null);
  }
  private async putAside(me: Principal, id: string, archivedAt: Date | null): Promise<WikiSpaceDetailDto> {
    const spaceId = await this.prisma.$transaction(async (tx) => {
      const { page } = await findPage(tx, me, id);
      const { space, rights } = await this.lockSpace(tx, me, page.spaceId);
      if (!rights.canWrite) throw forbidden();
      // Taking away what others read is as much as publishing it.
      if (page.publishedAt && !rights.canPublish) throw forbidden('Only someone who publishes here can put aside a published page.');
      const pages = await tx.wikiPage.findMany({ where: { spaceId: space.id }, select: leaf });
      const ids = beneath(pages, id);
      if (archivedAt && !rights.canPublish && pages.some((p) => ids.includes(p.id) && p.publishedAt)) throw forbidden('Published pages lie beneath it. Move them first.');
      await tx.wikiPage.updateMany({ where: { id: { in: ids } }, data: { archivedAt } });
      // Back at the top when the page above it is still put aside.
      if (!archivedAt && pages.find((p) => p.id === page.parentId)?.archivedAt) await tx.wikiPage.update({ where: { id }, data: { parentId: null } });
      await this.record(tx, me, space, archivedAt ? 'knowledge.page_archived' : 'knowledge.page_restored', page.title, 'wiki_page', id);
      return space.id;
    });
    return this.space(me, spaceId);
  }

  // ---- versions

  async versions(me: Principal, id: string): Promise<WikiVersionListDto> {
    await findPage(this.prisma, me, id);
    const [rows, total] = await Promise.all([
      this.prisma.wikiVersion.findMany({ where: { pageId: id }, select: { number: true, title: true, note: true, publishedAt: true, publishedBy: personRefSelect }, orderBy: { number: 'desc' }, take: 100 }),
      this.prisma.wikiVersion.count({ where: { pageId: id } }),
    ]);
    return { items: rows.map((v) => ({ ...v, publishedBy: toPersonRef(v.publishedBy) })), total };
  }

  async version(me: Principal, id: string, number: number): Promise<WikiVersionDetailDto> {
    await findPage(this.prisma, me, id);
    const v = await this.prisma.wikiVersion.findUnique({ where: { pageId_number: { pageId: id, number } }, include: { publishedBy: personRefSelect } });
    if (!v) throw notFound('That version');
    return { number, title: v.title, note: v.note, publishedAt: v.publishedAt, publishedBy: toPersonRef(v.publishedBy), content: v.content as object };
  }

  /** Makes an earlier version the draft. Readers see it once it is published again. */
  async bringBack(me: Principal, id: string, number: number): Promise<WikiPageDto> {
    await this.prisma.$transaction(async (tx) => {
      const { page } = await lockPage(tx, me, id);
      if (page.archivedAt) throw conflict('IN_BIN', 'This page was put aside. Bring it back first.');
      const v = await tx.wikiVersion.findUnique({ where: { pageId_number: { pageId: id, number } } });
      if (!v) throw notFound('That version');
      await tx.wikiPage.update({ where: { id }, data: { title: v.title, content: v.content as Prisma.InputJsonObject, version: { increment: 1 }, state: 'DRAFT', updatedById: me.userId } });
    });
    return this.page(me, id, true);
  }

  // ---- comments and files

  async comments(me: Principal, id: string, { page, pageSize }: PageQuery): Promise<WikiCommentPageDto> {
    const { rights } = await findPage(this.prisma, me, id);
    const where = { pageId: id };
    const [rows, total] = await Promise.all([
      this.prisma.wikiComment.findMany({ where, include: { author: personRefSelect }, orderBy: { id: 'desc' }, skip: (page - 1) * pageSize, take: pageSize }),
      this.prisma.wikiComment.count({ where }),
    ]);
    return { items: rows.map((c) => ({ id: c.id, body: c.body, author: toPersonRef(c.author), createdAt: c.createdAt, canDelete: c.authorId === me.userId || rights.canManage })), total, page, pageSize };
  }

  async comment(me: Principal, id: string, body: string): Promise<WikiCommentPageDto> {
    await this.prisma.$transaction(async (tx) => {
      const { page } = await findPage(tx, me, id);
      if (page.archivedAt || page.space.archivedAt) throw conflict('IN_BIN', 'This page was put aside.');
      await tx.wikiComment.create({ data: { pageId: id, authorId: me.userId, body } });
      const others = await tx.wikiComment.findMany({ where: { pageId: id, authorId: { not: null } }, distinct: ['authorId'], select: { authorId: true } });
      const near = await this.stillReading(tx, page, [page.updatedById, ...others.map((o) => o.authorId)]);
      await this.notifier.tell(tx, near, { topic: 'KNOWLEDGE', by: me.userId, title: (who) => `${who} commented on ${page.publishedAt ? page.publishedTitle : page.title}`, link: link(page) });
    });
    return this.comments(me, id, { page: 1, pageSize: 25 });
  }

  async removeComment(me: Principal, id: string, commentId: string): Promise<void> {
    const { rights } = await findPage(this.prisma, me, id);
    const c = await this.prisma.wikiComment.findFirst({ where: { id: commentId, pageId: id } });
    if (!c) throw notFound('That comment');
    if (c.authorId !== me.userId && !rights.canManage) throw forbidden();
    await this.prisma.wikiComment.delete({ where: { id: commentId } });
  }

  async addFiles(me: Principal, id: string, fileIds: string[]): Promise<WikiPageDto> {
    await this.prisma.$transaction(async (tx) => {
      await lockPage(tx, me, id);
      await this.useFiles(tx, me, id, fileIds);
    });
    return this.page(me, id, true);
  }

  async removeFile(me: Principal, id: string, fileId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const { page, rights } = await lockPage(tx, me, id);
      const file = await tx.storedFile.findFirst({ where: { id: fileId, pageId: id } });
      if (!file) throw notFound('That file');
      if (!file.onlyDraft && !rights.canPublish) throw forbidden('Readers can see this file already. Ask someone who publishes here.');
      const used = [page.content, page.publishedContent].some((c) => JSON.stringify(c).includes(fileId));
      if (used) throw conflict('IN_USE', 'It is shown in the page. Take it out there first.');
      await this.files.release(tx, { id: fileId });
    });
  }

  /** Takes in what the caller has just uploaded. Those of this page already are left alone. */
  private async useFiles(tx: Tx, me: Principal, pageId: string, ids: string[]) {
    const here = new Set((await tx.storedFile.findMany({ where: { pageId }, select: { id: true } })).map((f) => f.id));
    const added = ids.filter((f) => !here.has(f));
    if (!added.length) return;
    if (here.size + added.length > MOST_FILES) throw conflict('TOO_MANY_FILES', `A page holds ${MOST_FILES} files.`);
    await this.files.attach(tx, me, added, { pageId });
    await tx.storedFile.updateMany({ where: { id: { in: added } }, data: { onlyDraft: true } });
  }

  // ---- finding

  /** What was published. With nothing to look for, the latest. */
  async search(me: Principal, { search, spaceId, kind, page, pageSize }: WikiSearchQuery): Promise<WikiHitPageDto> {
    const term = search?.trim();
    const found = term ? { contains: term, mode: 'insensitive' as const } : undefined;
    const where: Prisma.WikiPageWhereInput = {
      ...live,
      kind,
      spaceId,
      space: { AND: [{ archivedAt: null }, await readableSpaces(this.prisma, me)] },
      ...(found ? { OR: [{ publishedTitle: found }, { publishedText: found }] } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.wikiPage.findMany({ where, include: { space: { select: { name: true } } }, orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }], skip: (page - 1) * pageSize, take: pageSize }),
      this.prisma.wikiPage.count({ where }),
    ]);
    return { items: rows.map((p) => ({ ...hit(p), title: p.publishedTitle, excerpt: excerpt(p.publishedText, term), publishedAt: p.publishedAt! })), total, page, pageSize };
  }

  /** Pages waiting for the caller. */
  async waiting(me: Principal): Promise<WikiWaitingDto> {
    const rows = await this.prisma.wikiPage.findMany({ where: { state: 'IN_REVIEW', archivedAt: null, space: { AND: [{ archivedAt: null }, await readableSpaces(this.prisma, me)] } }, include: { space: { include: spaceInclude(me) } }, orderBy: { updatedAt: 'asc' }, take: 100 });
    const mine = rows.filter((p) => spaceRights(me, p.space).canPublish);
    return { items: mine.map((p) => ({ ...hit(p), title: p.title, excerpt: excerpt(cleanRichText(p.content).text), publishedAt: p.updatedAt })), total: mine.length };
  }

  // ----

  private async lockSpace(tx: Tx, me: Principal, id: string) {
    await tx.$queryRaw`SELECT 1 FROM "WikiSpace" WHERE "id" = ${id}::uuid FOR UPDATE`;
    return findSpace(tx, me, id);
  }

  private async checkParent(tx: Tx, spaceId: string, parentId: string, movedId?: string) {
    const pages = new Map((await tx.wikiPage.findMany({ where: { spaceId }, select: leaf })).map((p) => [p.id, p]));
    const parent = pages.get(parentId);
    if (!parent || parent.archivedAt) throw badRequest('INVALID_PLACE', 'The page above it is no longer there.');
    let depth = 1;
    for (let p: Leaf | undefined = parent; p; p = p.parentId ? pages.get(p.parentId) : undefined, depth++) {
      if (p.id === movedId) throw badRequest('INVALID_PLACE', 'A page cannot lie beneath itself.');
    }
    const below = movedId ? heightOf([...pages.values()], movedId) : 1;
    if (depth - 1 + below > DEEPEST) throw badRequest('TOO_DEEP', `Pages can lie ${DEEPEST} deep at most.`);
  }

  /** Whom to ask: those who look after the place. */
  /** Those of the people given who can open the page today. Someone who has left its place is not told even its title. */
  private async stillReading(tx: Tx, page: { publishedAt: Date | null; space: SpaceRow }, people: (string | null)[]): Promise<string[]> {
    const { id: spaceId, projectId, departmentId, organisationId } = page.space;
    const writes: Prisma.UserWhereInput[] = [{ id: { in: await this.publishers(tx, page.space) } }, { wikiWriter: { some: { spaceId } } }];
    if (projectId) writes.push({ projectMembers: { some: { projectId, ...(page.publishedAt ? {} : { role: { in: ['MANAGER', 'MEMBER'] } }) } } });
    // A page that was never published is known to its writers only.
    else if (page.publishedAt) writes.push({ ...staff(), memberships: { some: departmentId ? { departmentId } : { organisation: { path: { contains: `/${organisationId}/` } } } } });
    const rows = await tx.user.findMany({ where: { id: { in: people.filter((p) => p !== null) }, OR: writes }, select: { id: true } });
    return rows.map((u) => u.id);
  }

  private async publishers(tx: Tx, s: SpaceRow): Promise<string[]> {
    if (s.projectId) return (await tx.projectMember.findMany({ where: { projectId: s.projectId, role: 'MANAGER' }, select: { userId: true } })).map((m) => m.userId);
    const above = s.organisation.path.split('/').filter(Boolean);
    const rows = await tx.roleAssignment.findMany({
      where: {
        role: { permissions: { some: { permissionKey: 'knowledge.manage' } } },
        AND: [{ OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] }, { OR: [{ departmentId: null, teamId: null, organisationId: s.organisationId }, { departmentId: null, teamId: null, includeDescendants: true, organisationId: { in: above } }, ...(s.departmentId ? [{ departmentId: s.departmentId, teamId: null }] : [])] }],
      },
      select: { userId: true, departmentId: true },
    });
    // The head of the department before the whole of management.
    const nearest = rows.filter((r) => r.departmentId);
    return (nearest.length ? nearest : rows).map((r) => r.userId);
  }

  private async record(tx: Tx, _me: Principal, s: { id: string; organisationId: string }, action: string, title: string, resourceType: string, resourceId = s.id) {
    await this.audit.record(tx, { action, resourceType, resourceId, organisationId: s.organisationId, metadata: { title } });
  }
}

const toSpace = (s: SpaceRow, rights: SpaceRights, pages: number): WikiSpaceDto => ({
  id: s.id,
  name: s.name,
  about: s.about,
  placeName: s.project?.name ?? (s.department ? `${s.department.name}, ${s.organisation.name}` : s.organisation.name),
  organisationId: s.organisationId,
  departmentId: s.departmentId,
  projectId: s.projectId,
  reviewed: s.reviewed,
  archived: s.archivedAt !== null,
  pages,
  canWrite: rights.canWrite,
  canManage: rights.canManage,
});

const toLeaf = (p: Leaf, rights: SpaceRights): WikiTreeItemDto => ({
  id: p.id,
  title: rights.seesDrafts ? p.title : p.publishedTitle,
  parentId: p.parentId,
  kind: p.kind,
  state: rights.seesDrafts ? p.state : 'PUBLISHED',
  published: p.publishedAt !== null,
});

const hit = (p: { id: string; kind: WikiHitDto['kind']; spaceId: string; space: { name: string } }) => ({ id: p.id, kind: p.kind, spaceId: p.spaceId, spaceName: p.space.name });

/** Each page after the one above it. One whose parent is not shown hangs from the nearest that is. */
export function inOrder(shown: Leaf[], all: Leaf[]): Leaf[] {
  const byId = new Map(all.map((p) => [p.id, p]));
  const visible = new Set(shown.map((p) => p.id));
  const nearest = (p: Leaf): string | null => {
    for (let id = p.parentId, step = 0; id && step <= DEEPEST + 1; id = byId.get(id)?.parentId ?? null, step++) if (visible.has(id)) return id;
    return null;
  };
  const children = new Map<string | null, Leaf[]>();
  for (const p of shown.map((s) => ({ ...s, parentId: nearest(s) }))) children.set(p.parentId, [...(children.get(p.parentId) ?? []), p]);
  const list = (parentId: string | null): Leaf[] => (children.get(parentId) ?? []).flatMap((p) => [p, ...list(p.id)]);
  return list(null);
}

function beneath(pages: Leaf[], id: string): string[] {
  return [id, ...pages.filter((p) => p.parentId === id).flatMap((p) => beneath(pages, p.id))];
}
function heightOf(pages: Leaf[], id: string): number {
  return 1 + Math.max(0, ...pages.filter((p) => p.parentId === id).map((p) => heightOf(pages, p.id)));
}

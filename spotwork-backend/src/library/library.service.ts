import { Inject, Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import type { Principal } from '../access/decorators.js';
import { AuditService } from '../audit/audit.service.js';
import { addDays } from '../common/company-day.js';
import { badRequest, conflict, forbidden, notFound } from '../common/errors.js';
import { personRefSelect, toPersonRef } from '../common/person.dto.js';
import { ENV, type Env } from '../config/env.js';
import { fileInclude, toFile } from '../files/files.dto.js';
import { FilesService } from '../files/files.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';
import { visibleProjects } from '../projects/project-access.js';
import { findPlace, type Place, placeOf, readableDocuments, readablePlaces } from './library-access.js';
import type {
  AddDocumentsDto,
  AddedDocumentsDto,
  AddVersionDto,
  CreateFolderDto,
  FolderListDto,
  FolderRefDto,
  LibraryBinDto,
  LibraryContentsDto,
  LibraryContentsQuery,
  LibraryDocumentDetailDto,
  LibraryDocumentDto,
  LibraryPlaceListDto,
  LibraryPlaceQuery,
  UpdateDocumentDto,
  UpdateFolderDto,
} from './library.dto.js';

const MOST_DOCUMENTS = 5_000;
const MOST_FOLDERS = 500;
const MOST_VERSIONS = 100;
const DEEPEST = 8;
const MOST_PROJECTS = 200;
/** Days that something stays in the bin. */
const KEPT = 30;
const EMPTY_EVERY = 3_600_000;

const include = { file: { include: fileInclude }, folder: { select: { id: true, name: true } } } satisfies Prisma.DocumentInclude;
type Row = Prisma.DocumentGetPayload<{ include: typeof include }>;
type FolderRow = { id: string; name: string; parentId: string | null };

/**
 * Folders and documents of one's own, of companies, departments and projects.
 * The place decides who may open them. A document keeps every version of its file.
 */
@Injectable()
export class LibraryService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger('Library');
  private timer?: NodeJS.Timeout;

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly prisma: PrismaService,
    private readonly files: FilesService,
    private readonly audit: AuditService,
  ) {}

  onApplicationBootstrap() {
    // Tests call `emptyBin` themselves.
    if (this.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => void this.emptyBin().catch((e: unknown) => this.logger.error(e)), EMPTY_EVERY).unref();
  }
  onModuleDestroy() {
    clearInterval(this.timer);
  }

  // ---- reading

  async places(me: Principal): Promise<LibraryPlaceListDto> {
    const readable = await readablePlaces(this.prisma, me);
    const select = { id: true, name: true, _count: { select: { documents: { where: { deletedAt: null } } } } } as const;
    const [own, companies, departments, projects] = await Promise.all([
      this.prisma.document.count({ where: { ownerId: me.userId, deletedAt: null } }),
      this.prisma.organisation.findMany({ where: { AND: [readable.organisations, { archivedAt: null }] }, select, orderBy: { path: 'asc' } }),
      this.prisma.department.findMany({ where: { AND: [readable.departments, { archivedAt: null, organisation: { archivedAt: null } }] }, select: { ...select, organisation: { select: { name: true } } }, orderBy: [{ organisation: { path: 'asc' } }, { name: 'asc' }] }),
      this.prisma.project.findMany({ where: { AND: [visibleProjects(me), { archivedAt: null }] }, select, orderBy: { name: 'asc' }, take: MOST_PROJECTS }),
    ]);
    const items = [
      { kind: 'PERSONAL' as const, id: me.userId, name: 'My files', documents: own },
      ...companies.map((p) => ({ kind: 'COMPANY' as const, id: p.id, name: p.name, documents: p._count.documents })),
      ...departments.map((p) => ({ kind: 'DEPARTMENT' as const, id: p.id, name: `${p.name}, ${p.organisation.name}`, documents: p._count.documents })),
      ...projects.map((p) => ({ kind: 'PROJECT' as const, id: p.id, name: p.name, documents: p._count.documents })),
    ];
    return { items, total: items.length };
  }

  async contents(me: Principal, { kind, placeId, folderId, search, page, pageSize }: LibraryContentsQuery): Promise<LibraryContentsDto> {
    const place = await findPlace(this.prisma, me, kind, placeId);
    const all = await this.foldersOf(this.prisma, place);
    if (folderId && !all.some((f) => f.id === folderId)) throw notFound('That folder');
    const where: Prisma.DocumentWhereInput = { ...place.key, deletedAt: null, ...(search ? { name: { contains: search, mode: 'insensitive' } } : { folderId: folderId ?? null }) };
    const inside = all.filter((f) => f.parentId === (folderId ?? null) && !search);
    const [rows, total, held] = await Promise.all([
      this.prisma.document.findMany({ where, include, orderBy: [{ name: 'asc' }, { id: 'asc' }], skip: (page - 1) * pageSize, take: pageSize }),
      this.prisma.document.count({ where }),
      this.prisma.document.groupBy({ by: ['folderId'], where: { folderId: { in: inside.map((f) => f.id) }, deletedAt: null }, _count: true }),
    ]);
    return {
      place: toPlace(place),
      path: search ? [] : pathTo(all, folderId ?? null),
      folders: inside.map((f) => ({ id: f.id, name: f.name, holds: all.filter((c) => c.parentId === f.id).length + (held.find((h) => h.folderId === f.id)?._count ?? 0) })),
      items: rows.map((d) => toDocument(me, place, d)),
      total,
      page,
      pageSize,
    };
  }

  async folders(me: Principal, { kind, placeId }: LibraryPlaceQuery): Promise<FolderListDto> {
    const all = await this.foldersOf(this.prisma, await findPlace(this.prisma, me, kind, placeId));
    const under = (parentId: string | null, depth: number): FolderListDto['items'] => all.filter((f) => f.parentId === parentId).flatMap((f) => [{ ...f, depth }, ...under(f.id, depth + 1)]);
    return { items: under(null, 0), total: all.length };
  }

  /** What the caller may bring back. */
  async bin(me: Principal, { kind, placeId }: LibraryPlaceQuery): Promise<LibraryBinDto> {
    const place = await findPlace(this.prisma, me, kind, placeId);
    const rows = await this.prisma.document.findMany({ where: { ...place.key, deletedAt: { not: null }, ...(place.canManage ? {} : { createdById: me.userId }) }, include, orderBy: { deletedAt: 'desc' }, take: 200 });
    return { items: rows.map((d) => toDocument(me, place, d)), total: rows.length };
  }

  async document(me: Principal, id: string): Promise<LibraryDocumentDetailDto> {
    const row = await this.prisma.document.findFirst({
      where: { AND: [{ id }, await readableDocuments(this.prisma, me)] },
      include: { ...include, createdBy: personRefSelect, versions: { include: { file: { include: fileInclude }, createdBy: personRefSelect }, orderBy: { number: 'desc' } } },
    });
    if (!row) throw notFound('That document');
    const place = await placeOf(this.prisma, me, row);
    return {
      ...toDocument(me, place, row),
      place: toPlace(place),
      path: pathTo(await this.foldersOf(this.prisma, place), row.folderId),
      createdBy: toPersonRef(row.createdBy),
      createdAt: row.createdAt,
      versions: row.versions.map((v) => ({ number: v.number, file: toFile(v.file), note: v.note, restores: v.restores, by: toPersonRef(v.createdBy), createdAt: v.createdAt })),
    };
  }

  // ---- folders

  async createFolder(me: Principal, { kind, placeId, parentId, name }: CreateFolderDto): Promise<FolderRefDto> {
    return this.prisma.$transaction(async (tx) => {
      const place = await this.hold(tx, me, await findPlace(tx, me, kind, placeId));
      const all = await this.foldersOf(tx, place);
      if (all.length >= MOST_FOLDERS) throw conflict('PLACE_FULL', `There can be ${MOST_FOLDERS} folders in one place.`);
      assertFits(all, { id: null, parentId: parentId ?? null, name });
      return tx.folder.create({ data: { ...place.key, parentId, name }, select: { id: true, name: true } });
    });
  }

  async updateFolder(me: Principal, id: string, { name, parentId }: UpdateFolderDto): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const { place } = await this.holdFolder(tx, me, id);
      const all = await this.foldersOf(tx, place);
      const row = all.find((f) => f.id === id);
      if (!row) throw notFound('That folder');
      const next = { id, name: name ?? row.name, parentId: parentId === undefined ? row.parentId : parentId };
      assertFits(all, next);
      await tx.folder.update({ where: { id }, data: { name: next.name, parentId: next.parentId } });
    });
  }

  /** Only an empty one, so that nothing disappears with it unseen. */
  async removeFolder(me: Principal, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await this.holdFolder(tx, me, id);
      const [folders, documents] = [await tx.folder.count({ where: { parentId: id } }), await tx.document.count({ where: { folderId: id, deletedAt: null } })];
      if (folders + documents) throw conflict('FOLDER_NOT_EMPTY', 'Move or delete what is in this folder first.');
      await tx.folder.delete({ where: { id } });
    });
  }

  // ---- documents

  async add(me: Principal, { kind, placeId, folderId, fileIds }: AddDocumentsDto): Promise<AddedDocumentsDto> {
    return this.prisma.$transaction(async (tx) => {
      const place = await this.hold(tx, me, await findPlace(tx, me, kind, placeId));
      if (folderId && !(await this.foldersOf(tx, place)).some((f) => f.id === folderId)) throw notFound('That folder');
      if ((await tx.document.count({ where: place.key })) + fileIds.length > MOST_DOCUMENTS) throw conflict('PLACE_FULL', `There can be ${MOST_DOCUMENTS} documents in one place, with those in the bin.`);
      const names = new Map((await tx.storedFile.findMany({ where: { id: { in: fileIds }, uploadedById: me.userId, seconds: null }, select: { id: true, name: true } })).map((f) => [f.id, f.name]));
      const ids: string[] = [];
      for (const fileId of fileIds) {
        const name = names.get(fileId);
        if (!name) throw badRequest('INVALID_FILE', 'One of the files is no longer there. Add it again.');
        const { id } = await tx.document.create({ data: { ...place.key, folderId, name, fileId, createdById: me.userId, versions: { create: { number: 1, fileId, createdById: me.userId } } } });
        // Refuses a file that is used elsewhere, and with it all of this.
        await this.files.attach(tx, me, [fileId], { documentId: id });
        await this.record(tx, place, 'document.added', id, { name });
        ids.push(id);
      }
      return { ids };
    });
  }

  async update(me: Principal, id: string, { name, folderId }: UpdateDocumentDto): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const { place, row } = await this.holdDocument(tx, me, id);
      if (folderId && !(await this.foldersOf(tx, place)).some((f) => f.id === folderId)) throw notFound('That folder');
      await tx.document.update({ where: { id }, data: { name, folderId } });
      if (name && name !== row.name) await this.record(tx, place, 'document.renamed', id, { from: row.name, to: name });
    });
  }

  /** The earlier versions stay as they are. */
  async addVersion(me: Principal, id: string, { fileId, note }: AddVersionDto): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const { place, row } = await this.holdDocument(tx, me, id);
      if (!(await tx.storedFile.count({ where: { id: fileId, uploadedById: me.userId, seconds: null } }))) throw badRequest('INVALID_FILE', 'That file is no longer there. Add it again.');
      await this.files.attach(tx, me, [fileId], { documentId: id });
      await this.append(tx, me, place, row, { fileId, note });
    });
  }

  /** Makes an earlier version the current one again, as a new version, so that none is lost. */
  async bringBack(me: Principal, id: string, number: number): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const { place, row } = await this.holdDocument(tx, me, id);
      const version = await tx.documentVersion.findUnique({ where: { documentId_number: { documentId: id, number } } });
      if (!version) throw notFound('That version');
      if (version.fileId === row.fileId) throw conflict('CURRENT_VERSION', 'That is the current version already.');
      await this.append(tx, me, place, row, { fileId: version.fileId, restores: number });
    });
  }

  private async append(tx: Tx, me: Principal, place: Place, row: Row, version: { fileId: string; note?: string; restores?: number }) {
    if (row.version >= MOST_VERSIONS) throw conflict('TOO_MANY_VERSIONS', `A document keeps ${MOST_VERSIONS} versions. Add this one as a new document.`);
    const number = row.version + 1;
    await tx.documentVersion.create({ data: { ...version, documentId: row.id, number, createdById: me.userId } });
    await tx.document.update({ where: { id: row.id }, data: { version: number, fileId: version.fileId, updatedAt: new Date() } });
    await this.record(tx, place, 'document.version_added', row.id, { name: row.name, version: number, restores: version.restores ?? null });
  }

  /** Into the bin, or out of it. */
  async putAway(me: Principal, id: string, away: boolean): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const { place, row } = await this.holdDocument(tx, me, id, { bin: !away });
      if (!mayDelete(me, place, row)) throw forbidden('Only whoever added it, or whoever looks after this place, can delete it.');
      await tx.document.update({ where: { id }, data: away ? { deletedAt: new Date(), deletedById: me.userId } : { deletedAt: null, deletedById: null } });
      await this.record(tx, place, away ? 'document.binned' : 'document.restored', id, { name: row.name });
    });
  }

  async removeForever(me: Principal, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const { place, row } = await this.holdDocument(tx, me, id, { bin: true });
      if (!place.canManage) throw forbidden('Whoever looks after this place can delete it for good. Otherwise it goes by itself after 30 days.');
      await this.erase(tx, id);
      await this.record(tx, place, 'document.deleted', id, { name: row.name, versions: row.version });
    });
  }

  /** Deletes for good what has been in the bin for 30 days. */
  async emptyBin(now = new Date()): Promise<number> {
    const old = { deletedAt: { lt: addDays(now, -KEPT) } };
    let gone = 0;
    for (const { id } of await this.prisma.document.findMany({ where: old, select: { id: true }, take: 500 })) {
      await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT 1 FROM "Document" WHERE "id" = ${id}::uuid FOR UPDATE`;
        // Brought back at the last moment.
        if (!(await tx.document.count({ where: { id, ...old } }))) return;
        await this.erase(tx, id);
        gone++;
      });
    }
    return gone;
  }

  private async erase(tx: Tx, id: string) {
    const files = await tx.storedFile.findMany({ where: { documentId: id }, select: { id: true } });
    await tx.document.delete({ where: { id } });
    await this.files.release(tx, { id: { in: files.map((f) => f.id) } });
  }

  // ---- shared

  /** Changes to the folders and documents of one place take turns. */
  private async hold(tx: Tx, me: Principal, place: Place): Promise<Place> {
    await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${`library:${place.id}`}, 0))`;
    const now = await findPlace(tx, me, place.kind, place.id);
    if (!now.canWrite) throw forbidden(now.kind === 'PROJECT' ? 'You can read the files of this project, but not change them.' : undefined);
    return now;
  }

  private async holdFolder(tx: Tx, me: Principal, id: string) {
    const row = await tx.folder.findUnique({ where: { id } });
    if (!row) throw notFound('That folder');
    return { place: await this.hold(tx, me, await placeOf(tx, me, row)) };
  }

  private async holdDocument(tx: Tx, me: Principal, id: string, { bin = false } = {}) {
    const found = await tx.document.findUnique({ where: { id } });
    if (!found) throw notFound('That document');
    const seen = await placeOf(tx, me, found);
    const missing = () => notFound('That document');
    await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${`library:${seen.id}`}, 0))`;
    await tx.$queryRaw`SELECT 1 FROM "Document" WHERE "id" = ${id}::uuid FOR UPDATE`;
    const row = await tx.document.findUnique({ where: { id }, include });
    if (!row || (row.deletedAt !== null) !== bin) throw missing();
    const place = await findPlace(tx, me, seen.kind, seen.id);
    // What is in the bin is known only to those who may bring it back.
    if (bin && !mayDelete(me, place, row)) throw missing();
    if (!place.canWrite) throw forbidden(place.kind === 'PROJECT' ? 'You can read the files of this project, but not change them.' : undefined);
    return { place, row };
  }

  private foldersOf(tx: Tx, place: Place): Promise<FolderRow[]> {
    return tx.folder.findMany({ where: place.key, select: { id: true, name: true, parentId: true }, orderBy: [{ name: 'asc' }, { id: 'asc' }] });
  }

  /** Private files are not in the audit log: others read it. */
  private async record(tx: Tx, place: Place, action: string, id: string, metadata: Prisma.InputJsonObject) {
    if (place.kind === 'PERSONAL') return;
    await this.audit.record(tx, { action, resourceType: 'document', resourceId: id, organisationId: place.organisationId, metadata: { ...metadata, place: place.name } });
  }
}

const mayDelete = (me: Principal, place: Place, d: { createdById: string | null }) => place.canManage || (place.canWrite && d.createdById === me.userId);

const toPlace = ({ kind, id, name, canWrite, canManage }: Place) => ({ kind, id, name, canWrite, canManage });
const toDocument = (me: Principal, place: Place, d: Row): LibraryDocumentDto => ({
  id: d.id,
  name: d.name,
  version: d.version,
  file: toFile(d.file),
  folder: d.folder,
  updatedAt: d.updatedAt,
  deletedAt: d.deletedAt,
  canDelete: mayDelete(me, place, d),
});

function pathTo(all: FolderRow[], id: string | null): FolderRefDto[] {
  const path: FolderRefDto[] = [];
  for (let f = all.find((x) => x.id === id); f && path.length < DEEPEST; f = all.find((x) => x.id === f.parentId)) path.unshift({ id: f.id, name: f.name });
  return path;
}

/** The name is free there, the folder is not put into itself, and nothing gets too deep. */
function assertFits(all: FolderRow[], next: { id: string | null; name: string; parentId: string | null }) {
  if (next.parentId && !all.some((f) => f.id === next.parentId)) throw notFound('That folder');
  const above = pathTo(all, next.parentId);
  if (next.id && above.some((f) => f.id === next.id)) throw badRequest('INVALID_FOLDER', 'A folder cannot be moved into itself.');
  const height = (id: string | null): number => (id ? 1 + Math.max(0, ...all.filter((f) => f.parentId === id).map((f) => height(f.id))) : 1);
  if (above.length + height(next.id) > DEEPEST) throw conflict('TOO_DEEP', `Folders can be ${DEEPEST} deep.`);
  if (all.some((f) => f.id !== next.id && f.parentId === next.parentId && f.name.toLowerCase() === next.name.toLowerCase())) throw conflict('FOLDER_EXISTS', 'There is a folder with that name already.');
}

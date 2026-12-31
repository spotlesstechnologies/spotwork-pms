import { HttpStatus, Inject, Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdtemp, open, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { AccessService } from '../access/access.service.js';
import type { Principal } from '../access/decorators.js';
import { chatLink, placesOf, readable } from '../chat/channel-access.js';
import { personRefSelect } from '../common/person.dto.js';
import { AppError, badRequest, conflict, notFound } from '../common/errors.js';
import { ENV, type Env } from '../config/env.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';
import { pageFiles } from '../knowledge/knowledge-access.js';
import { caseFiles } from '../hr-cases/hr-case-access.js';
import { currentFiles, readableDocuments } from '../library/library-access.js';
import { visibleProjects } from '../projects/project-access.js';
import { overseen } from '../reports/report-access.js';
import { standingInFor, visibleRequests } from '../requests/approval-route.js';
import { cleanName, kindOf, mayBeKept } from './file-kinds.js';
import { type DocumentPageDto, type DocumentQuery, type FileDto, fileInclude, toFile, type UploadQuery } from './files.dto.js';
import { ScannerService } from './scanner.service.js';
import { STORAGE, type Storage } from './storage.js';

/** Where a file is used. Until then only whoever uploaded it can see it. */
type Place = { taskId: string } | { reportId: string } | { messageId: string } | { requestId: string } | { pageId: string } | { hrEntryId: string } | { documentId: string };
const UNUSED = { taskId: null, reportId: null, messageId: null, requestId: null, pageId: null, hrEntryId: null, documentId: null };

/** Uploads nobody used are deleted after this long. */
const WAIT = 24 * 3_600_000;
const MAX_WAITING = 50;
const TIDY_EVERY = 3_600_000;

@Injectable()
export class FilesService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger('Files');
  private timer?: NodeJS.Timeout;
  readonly maxBytes: number;

  constructor(
    @Inject(ENV) private readonly env: Env,
    @Inject(STORAGE) private readonly storage: Storage,
    private readonly prisma: PrismaService,
    private readonly scanner: ScannerService,
    private readonly access: AccessService,
  ) {
    this.maxBytes = env.MAX_FILE_MB * 1024 * 1024;
  }

  onApplicationBootstrap() {
    // Tests call `tidy` themselves.
    if (this.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => void this.tidy().catch((e: unknown) => this.logger.error(e)), TIDY_EVERY).unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  /** Nothing is stored, and nobody else can learn of it, until it has been checked. */
  async upload(me: Principal, { name, seconds }: UploadQuery, body: Readable, announced: number): Promise<FileDto> {
    const clean = cleanName(name);
    if (!mayBeKept(clean)) throw badRequest('FILE_TYPE_BLOCKED', 'Programs and scripts cannot be shared here, because opening one by mistake can harm a computer.');
    const max = this.maxBytes;
    const tooLarge = () => new AppError(HttpStatus.PAYLOAD_TOO_LARGE, 'FILE_TOO_LARGE', `Files can be up to ${this.env.MAX_FILE_MB} MB.`);
    if (announced > max) throw tooLarge();
    if ((await this.prisma.storedFile.count({ where: { uploadedById: me.userId, ...UNUSED } })) >= MAX_WAITING) {
      throw conflict('TOO_MANY_UPLOADS', 'You have many files uploaded and not used yet. Use them, or try again tomorrow.');
    }
    const folder = await mkdtemp(join(tmpdir(), 'spotwork-upload-'));
    try {
      const path = join(folder, 'file');
      const hash = createHash('sha256');
      let size = 0;
      const measure = new Transform({
        transform(piece: Buffer, _encoding, next) {
          size += piece.length;
          hash.update(piece);
          if (size > max) next(tooLarge());
          else next(null, piece);
        },
      });
      await pipeline(body, measure, createWriteStream(path));
      if (!size) throw badRequest('EMPTY_FILE', 'That file is empty.');
      const scanned = await this.scanner.check(path);
      const mime = kindOf(await startOf(path), seconds !== undefined);
      if (seconds !== undefined && !mime.startsWith('audio/')) throw badRequest('NOT_A_RECORDING', 'That is not a voice recording.');
      const id = randomUUID();
      await this.storage.put(id, path);
      try {
        const row = await this.prisma.storedFile.create({
          data: { id, name: clean, size, mime, sha256: hash.digest('hex'), seconds, scannedAt: scanned ? new Date() : null, uploadedById: me.userId },
          include: fileInclude,
        });
        return toFile(row);
      } catch (error) {
        await this.storage.remove(id);
        throw error;
      }
    } finally {
      await rm(folder, { recursive: true, force: true, maxRetries: 5 }).catch((e: unknown) => this.logger.warn(e));
    }
  }

  /** Where a file is used, for those who can see that place. An organisation narrows it to what belongs there. */
  private async places(me: Principal, organisationId?: string): Promise<Prisma.StoredFileWhereInput[]> {
    return [
      { task: { project: { AND: [visibleProjects(me), { organisationId }] } } },
      { report: { OR: [{ userId: me.userId }, { user: overseen(me) }], ...(organisationId ? { user: { memberships: { some: { organisationId } } } } : {}) } },
      { message: { deletedAt: null, channel: { AND: [readable(me.userId, await placesOf(this.prisma, me.userId)), { organisationId }] } } },
      { AND: [await pageFiles(this.prisma, me), organisationId ? { page: { space: { organisationId } } } : {}] },
      { document: { AND: [await readableDocuments(this.prisma, me), organisationId ? { OR: [{ ownerId: me.userId }, { organisationId }, { department: { organisationId } }, { project: { organisationId } }] } : {}] } },
      { request: { AND: [visibleRequests(me, await standingInFor(this.prisma, me.userId)), organisationId ? { requester: { memberships: { some: { organisationId } } } } : {}] } },
    ];
  }

  async list(me: Principal, { page, pageSize, search, organisationId, projectId }: DocumentQuery): Promise<DocumentPageDto> {
    const where: Prisma.StoredFileWhereInput = {
      seconds: null,
      ...(search ? { OR: [{ name: { contains: search, mode: 'insensitive' } }, { document: { name: { contains: search, mode: 'insensitive' } } }] } : {}),
      AND: [currentFiles, { OR: await this.places(me, organisationId) }, projectId ? { OR: [{ task: { projectId } }, { message: { channel: { projectId } } }, { page: { space: { projectId } } }, { document: { projectId } }] } : {}],
    };
    const [rows, total] = await Promise.all([
      this.prisma.storedFile.findMany({
        where,
        include: {
          ...fileInclude,
          task: { select: { number: true, title: true, project: { select: { key: true } } } },
          report: { select: { id: true, user: personRefSelect } },
          request: { select: { id: true, number: true } },
          document: { select: { id: true, name: true, ownerId: true, organisation: { select: { name: true } }, department: { select: { name: true } }, project: { select: { name: true } } } },
          page: { select: { id: true, title: true, publishedTitle: true } },
          message: { select: { channel: { select: { id: true, name: true, members: { where: { userId: { not: me.userId } }, select: { user: personRefSelect }, take: 4 } } } } },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.storedFile.count({ where }),
    ]);
    const nameOf = (u: { profile: { firstName: string; lastName: string } | null }) => (u.profile ? `${u.profile.firstName} ${u.profile.lastName}` : 'a former colleague');
    return {
      items: rows.map((f) => {
        const channel = f.message?.channel;
        const ref = f.task && `${f.task.project.key}-${f.task.number}`;
        const place = f.task
          ? { place: `${ref}, ${f.task.title}`, link: `/tasks/${ref}` }
          : f.report
            ? { place: `Daily report, ${nameOf(f.report.user)}`, link: `/reports/${f.report.id}` }
            : f.request
              ? { place: `Request #${f.request.number}`, link: `/requests/${f.request.id}` }
              : f.page
                ? { place: `Knowledge base, ${f.page.publishedTitle || f.page.title}`, link: `/knowledge/${f.page.id}` }
              : f.document
                ? { name: f.document.name, place: f.document.ownerId ? 'My files' : `Files of ${(f.document.project ?? f.document.department ?? f.document.organisation)!.name}`, link: `/documents/${f.document.id}` }
              : { place: channel!.name || channel!.members.map((m) => nameOf(m.user)).join(', ') || 'A conversation', link: chatLink(channel!.id) };
        return { ...toFile(f), ...place };
      }),
      total,
      page,
      pageSize,
    };
  }

  /** Whoever can see the task, report or message can open its files, checked anew each time. */
  async open(me: Principal, id: string) {
    const file = await this.prisma.storedFile.findFirst({
      where: {
        id,
        OR: [{ uploadedById: me.userId, ...UNUSED }, ...(await this.places(me)), await caseFiles(this.prisma, this.access, me)],
      },
    });
    if (!file) throw notFound('That file');
    return { file, body: await this.storage.get(id) };
  }

  /** Uses files the caller has just uploaded. */
  async attach(tx: Tx, me: Principal, fileIds: string[] | undefined, place: Place): Promise<string[]> {
    if (!fileIds?.length) return [];
    const files = await tx.storedFile.findMany({ where: { id: { in: fileIds }, uploadedById: me.userId, ...UNUSED }, select: { id: true, name: true } });
    const { count } = await tx.storedFile.updateMany({ where: { id: { in: files.map((f) => f.id) }, ...UNUSED }, data: place });
    if (count !== fileIds.length) throw badRequest('INVALID_FILE', 'One of the files is no longer there. Add it again.');
    return files.map((f) => f.name);
  }

  /** From now on nobody can open them. Their contents go with the next `tidy`. */
  async release(tx: Tx, where: Prisma.StoredFileWhereInput): Promise<void> {
    await tx.storedFile.updateMany({ where, data: { ...UNUSED, uploadedById: null } });
  }

  /** Deletes what nobody uses. */
  async tidy(): Promise<number> {
    const unused = { ...UNUSED, OR: [{ uploadedById: null }, { createdAt: { lt: new Date(Date.now() - WAIT) } }] };
    const rows = await this.prisma.storedFile.findMany({ where: unused, select: { id: true }, take: 1000 });
    let gone = 0;
    for (const { id } of rows) {
      // The contents first: should that fail, the row is still here to try again.
      const claimed = await this.prisma.storedFile.updateMany({ where: { id, ...unused }, data: { uploadedById: null } });
      if (!claimed.count) continue;
      await this.storage.remove(id);
      await this.prisma.storedFile.deleteMany({ where: { id } });
      gone++;
    }
    return gone;
  }
}

async function startOf(path: string): Promise<Buffer> {
  const file = await open(path);
  try {
    const { buffer, bytesRead } = await file.read(Buffer.alloc(64), 0, 64, 0);
    return buffer.subarray(0, bytesRead);
  } finally {
    await file.close();
  }
}

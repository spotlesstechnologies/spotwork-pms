import { HttpStatus, Inject, Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdtemp, open, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { Principal } from '../access/decorators.js';
import { placesOf, readable } from '../chat/channel-access.js';
import { AppError, badRequest, conflict, notFound } from '../common/errors.js';
import { ENV, type Env } from '../config/env.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';
import { visibleProjects } from '../projects/project-access.js';
import { overseen } from '../reports/report-access.js';
import { cleanName, kindOf, mayBeKept } from './file-kinds.js';
import { type FileDto, fileInclude, toFile, type UploadQuery } from './files.dto.js';
import { ScannerService } from './scanner.service.js';
import { STORAGE, type Storage } from './storage.js';

/** Where a file is used. Until then only whoever uploaded it can see it. */
type Place = { taskId: string } | { reportId: string } | { messageId: string };
const UNUSED = { taskId: null, reportId: null, messageId: null };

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

  /** Whoever can see the task, report or message can open its files, checked anew each time. */
  async open(me: Principal, id: string) {
    const file = await this.prisma.storedFile.findFirst({
      where: {
        id,
        OR: [
          { uploadedById: me.userId, ...UNUSED },
          { task: { project: visibleProjects(me) } },
          { report: { OR: [{ userId: me.userId }, { user: overseen(me) }] } },
          { message: { deletedAt: null, channel: readable(me.userId, await placesOf(this.prisma, me.userId)) } },
        ],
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

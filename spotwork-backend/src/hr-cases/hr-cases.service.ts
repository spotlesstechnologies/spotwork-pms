import { Injectable } from '@nestjs/common';
import { AccessService } from '../access/access.service.js';
import type { Principal } from '../access/decorators.js';
import { AuditService } from '../audit/audit.service.js';
import { today } from '../common/company-day.js';
import { badRequest, conflict, notFound } from '../common/errors.js';
import { personRefSelect, toPersonRef } from '../common/person.dto.js';
import { filesInclude, toFile } from '../files/files.dto.js';
import { FilesService } from '../files/files.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { NotifierService } from '../notifications/notifier.service.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';
import { entriesFor, handledCases, hiddenSince, linkTo, ownCases, readersFor, withoutReader } from './hr-case-access.js';
import type {
  AddHrEntryDto,
  ChooseReaderDto,
  CloseHrCaseDto,
  CreateHrCaseDto,
  HrCaseCreatedDto,
  HrCaseDto,
  HrCaseEntryDto,
  HrCasePageDto,
  HrCaseQuery,
  HrCaseState,
  HrCaseSummaryDto,
  HrReadersDto,
  MyHrCaseDto,
  MyHrCasesDto,
  MyHrCaseSummaryDto,
  RaiseHrCaseDto,
  ReplyHrCaseDto,
  UpdateHrCaseDto,
} from './hr-cases.dto.js';

const last = { orderBy: { id: 'desc' }, take: 1, select: { createdAt: true } } satisfies Prisma.HrCase$entriesArgs;
const include = { about: personRefSelect, handlers: { include: { user: personRefSelect }, orderBy: { userId: 'asc' } } } satisfies Prisma.HrCaseInclude;
type Row = Prisma.HrCaseGetPayload<{ include: typeof include & { entries: typeof last } }>;
const entryInclude = { author: personRefSelect, files: filesInclude } satisfies Prisma.HrCaseEntryInclude;

const HOUR = 3_600_000;
/** What a phone or an inbox shows gives away neither whom nor what it is about. */

/**
 * Confidential records of HR about a person. The audit log keeps that a case was opened, read or changed
 * by HR, with its number and never a name or a word of it. What people do in their own case is not logged there.
 */
@Injectable()
export class HrCasesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifier: NotifierService,
    private readonly files: FilesService,
    private readonly access: AccessService,
  ) {}

  async list(me: Principal, { state, organisationId, search, page, pageSize }: HrCaseQuery): Promise<HrCasePageDto> {
    const match = search ? { contains: search, mode: 'insensitive' as const } : undefined;
    const number = Number(search?.replace(/^#/, ''));
    const where: Prisma.HrCaseWhereInput = {
      AND: [
        await handledCases(this.prisma, this.access, me),
        { organisationId },
        state === 'OPEN' ? { closedAt: null } : state === 'CLOSED' ? { closedAt: { not: null }, keepUntil: { gte: today() } } : state ? { keepUntil: { lt: today() } } : {},
        match ? { OR: [{ title: match }, ...(Number.isSafeInteger(number) && number < 2 ** 31 ? [{ number }] : []), { about: { profile: { OR: [{ firstName: match }, { lastName: match }] } } }] } : {},
      ],
    };
    const [total, rows] = await Promise.all([
      this.prisma.hrCase.count({ where }),
      this.prisma.hrCase.findMany({ where, include: { ...include, entries: last }, orderBy: [{ closedAt: { sort: 'desc', nulls: 'first' } }, { number: 'desc' }], skip: (page - 1) * pageSize, take: pageSize }),
    ]);
    return { items: rows.map(toSummary), total, page, pageSize };
  }

  async get(me: Principal, id: string): Promise<HrCaseDto> {
    const row = await this.prisma.hrCase.findFirst({ where: { AND: [{ id }, await handledCases(this.prisma, this.access, me)] }, include: { ...include, entries: last } });
    if (!row) throw missing();
    const [entries, possible, read] = await Promise.all([
      this.prisma.hrCaseEntry.findMany({ where: { caseId: id }, include: entryInclude, orderBy: { id: 'asc' } }),
      readersFor(this.prisma, this.access, row.aboutId),
      this.prisma.auditLog.count({ where: { action: 'hr_case.read', resourceId: id, actorId: me.userId, createdAt: { gt: new Date(Date.now() - HOUR) } } }),
    ]);
    // Once an hour, however often the page asks again.
    if (!read) await this.record(this.prisma, row, 'hr_case.read');
    return { ...toSummary(row), outcome: row.outcome, closedAt: row.closedAt, keepUntil: row.keepUntil, entries: entries.map(toEntry), possibleHandlers: possible };
  }

  async create(me: Principal, { userId, kind, title, text, onlyNamed = false, fileIds }: CreateHrCaseDto): Promise<HrCaseCreatedDto> {
    return this.prisma.$transaction(async (tx) => {
      const about = await tx.user.findFirst({ where: { AND: [{ id: { equals: userId, not: me.userId } }, me.access.userWhere('hr_case.manage', { primary: true })] }, select: { memberships: { where: { isPrimary: true } } } });
      if (!about?.memberships[0]) throw badRequest('INVALID_PERSON', 'Choose someone whom you look after in HR, other than yourself.');
      const row = await tx.hrCase.create({ data: { aboutId: userId, organisationId: about.memberships[0].organisationId, kind, title, onlyNamed, handlers: { create: { userId: me.userId } } } });
      await this.write(tx, me, row.id, text, false, fileIds);
      await this.record(tx, row, 'hr_case.created');
      return { id: row.id };
    });
  }

  async update(me: Principal, id: string, { handlerIds, ...data }: UpdateHrCaseDto): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const row = await this.lock(tx, me, id);
      const before = (await tx.hrCaseHandler.findMany({ where: { caseId: id } })).map((h) => h.userId);
      const after = handlerIds ?? before;
      if ((data.onlyNamed ?? row.onlyNamed) && !after.length) throw badRequest('HANDLER_NEEDED', 'Name at least one person who can open it.');
      const added = after.filter((u) => !before.includes(u));
      if (added.length) {
        const possible = await readersFor(tx, this.access, row.aboutId);
        if (added.some((u) => !possible.some((p) => p.id === u))) throw badRequest('INVALID_PERSON', 'Only people in HR who look after this person can handle the case.');
      }
      await tx.hrCase.update({ where: { id }, data });
      if (handlerIds) {
        await tx.hrCaseHandler.deleteMany({ where: { caseId: id, userId: { notIn: after } } });
        await tx.hrCaseHandler.createMany({ data: added.map((userId) => ({ caseId: id, userId })) });
        await this.notifier.tell(tx, added, { topic: 'APPROVALS', by: me.userId, title: `HR case #${row.number} was given to you`, link: linkTo(id) });
      }
      await this.record(tx, row, 'hr_case.updated', { fields: Object.entries({ ...data, handlerIds }).flatMap(([k, v]) => (v === undefined ? [] : k)) });
    });
  }

  async addEntry(me: Principal, id: string, { text, shared, fileIds }: AddHrEntryDto): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const row = await this.lock(tx, me, id);
      assertOpen(row);
      await this.write(tx, me, id, text, shared, fileIds);
      if (shared) await this.notifier.tell(tx, [row.aboutId], { topic: 'APPROVALS', by: me.userId, title: 'HR wrote to you', link: linkTo(id) });
      await this.record(tx, row, shared ? 'hr_case.shared' : 'hr_case.noted');
    });
  }

  async close(me: Principal, id: string, { outcome, keepUntil }: CloseHrCaseDto): Promise<void> {
    const day = new Date(keepUntil);
    if (day < today()) throw badRequest('INVALID_DAY', 'Choose today or a later day.');
    await this.prisma.$transaction(async (tx) => {
      const row = await this.lock(tx, me, id);
      assertOpen(row);
      await tx.hrCase.update({ where: { id }, data: { outcome, keepUntil: day, closedAt: new Date() } });
      await this.record(tx, row, 'hr_case.closed', { keepUntil });
    });
  }

  async reopen(me: Principal, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const row = await this.lock(tx, me, id);
      if (!row.closedAt) return;
      await tx.hrCase.update({ where: { id }, data: { closedAt: null, keepUntil: null } });
      await this.record(tx, row, 'hr_case.reopened');
    });
  }

  /** Only once the day until which it is kept went by. */
  async remove(me: Principal, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const row = await this.lock(tx, me, id);
      if (!row.keepUntil || row.keepUntil >= today()) throw conflict('STILL_KEPT', 'Only a closed case can be deleted, after the day until which it is kept.');
      await this.files.release(tx, { hrEntry: { caseId: id } });
      await tx.notification.deleteMany({ where: { link: linkTo(id) } });
      await tx.hrCase.delete({ where: { id } });
      await this.record(tx, row, 'hr_case.deleted');
    });
  }

  /** Those in HR who could read something the caller raises. */
  async readers(me: Principal): Promise<HrReadersDto> {
    const items = await readersFor(this.prisma, this.access, me.userId);
    return { items, total: items.length };
  }

  async mine(me: Principal): Promise<MyHrCasesDto> {
    const rows = await this.prisma.hrCase.findMany({ where: await ownCases(this.prisma, me.userId), include: { entries: { ...last, where: entriesFor(me.userId) } }, orderBy: { number: 'desc' } });
    return { items: rows.map((r) => toMine(r)), total: rows.length, hiddenSince: await hiddenSince(this.prisma, me.userId) };
  }

  async myCase(me: Principal, id: string): Promise<MyHrCaseDto> {
    const row = await this.prisma.hrCase.findFirst({ where: { AND: [{ id }, await ownCases(this.prisma, me.userId)] }, include: { entries: { where: entriesFor(me.userId), include: entryInclude, orderBy: { id: 'desc' } } } });
    if (!row) throw missing();
    return { ...toMine(row), needsReader: await this.needsReader(this.prisma, id), entries: row.entries.map(toEntry).reverse() };
  }

  async raise(me: Principal, { title, text, readerId, fileIds }: RaiseHrCaseDto): Promise<HrCaseCreatedDto> {
    return this.prisma.$transaction(async (tx) => {
      const readers = await readersFor(tx, this.access, me.userId);
      const seat = await tx.membership.findFirst({ where: { userId: me.userId, isPrimary: true } });
      if (!readers.length || !seat) throw noReader();
      if (readerId && !readers.some((r) => r.id === readerId)) throw invalidReader();
      const row = await tx.hrCase.create({ data: { aboutId: me.userId, raisedByThem: true, organisationId: seat.organisationId, kind: 'CONCERN', title, onlyNamed: Boolean(readerId), handlers: readerId ? { create: { userId: readerId } } : undefined } });
      await this.write(tx, me, row.id, text, false, fileIds);
      await this.notifier.tell(tx, readerId ? [readerId] : readers.map((r) => r.id), { topic: 'APPROVALS', by: me.userId, title: `HR case #${row.number} was raised`, link: linkTo(row.id) });
      return { id: row.id };
    });
  }

  async reply(me: Principal, id: string, { text, fileIds }: ReplyHrCaseDto): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "HrCase" WHERE "id" = ${id}::uuid FOR UPDATE`;
      const row = await tx.hrCase.findFirst({ where: { AND: [{ id }, await ownCases(tx, me.userId)] }, include: { handlers: true } });
      if (!row) throw missing();
      assertOpen(row);
      if (await this.needsReader(tx, id)) throw conflict('READER_GONE', 'Nobody can read this any more. Choose first who should.');
      await this.write(tx, me, id, text, false, fileIds);
      const possible = (await readersFor(tx, this.access, me.userId)).map((p) => p.id);
      const named = row.handlers.map((h) => h.userId).filter((u) => possible.includes(u));
      await this.notifier.tell(tx, named.length ? named : possible, { topic: 'APPROVALS', by: me.userId, title: `HR case #${row.number} has a reply`, link: linkTo(id) });
    });
  }

  /** For what someone raised with one reader who cannot open it any more. */
  async chooseReader(me: Principal, id: string, { readerId }: ChooseReaderDto): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "HrCase" WHERE "id" = ${id}::uuid FOR UPDATE`;
      const row = await tx.hrCase.findFirst({ where: { AND: [{ id }, await ownCases(tx, me.userId)] } });
      if (!row) throw missing();
      if (!(await this.needsReader(tx, id))) throw conflict('HAS_READER', 'Someone in HR reads this already.');
      const readers = await readersFor(tx, this.access, me.userId);
      if (!readers.length) throw noReader();
      if (readerId && !readers.some((r) => r.id === readerId)) throw invalidReader();
      await tx.hrCaseHandler.deleteMany({ where: { caseId: id } });
      if (readerId) await tx.hrCaseHandler.create({ data: { caseId: id, userId: readerId } });
      else await tx.hrCase.update({ where: { id }, data: { onlyNamed: false } });
      await this.notifier.tell(tx, readerId ? [readerId] : readers.map((r) => r.id), { topic: 'APPROVALS', by: me.userId, title: `HR case #${row.number} was given to you`, link: linkTo(id) });
    });
  }

  private async needsReader(tx: Tx, id: string) {
    return (await withoutReader(tx, this.access, { id, raisedByThem: true })).length > 0;
  }

  private async write(tx: Tx, me: Principal, caseId: string, text: string, shared: boolean, fileIds?: string[]) {
    const { id } = await tx.hrCaseEntry.create({ data: { caseId, authorId: me.userId, text, shared } });
    await this.files.attach(tx, me, fileIds, { hrEntryId: id });
  }

  private async lock(tx: Tx, me: Principal, id: string) {
    await tx.$queryRaw`SELECT 1 FROM "HrCase" WHERE "id" = ${id}::uuid FOR UPDATE`;
    const row = await tx.hrCase.findFirst({ where: { AND: [{ id }, await handledCases(tx, this.access, me)] } });
    if (!row) throw missing();
    return row;
  }

  private record(tx: Tx, c: { id: string; number: number; organisationId: string }, action: string, metadata: Prisma.InputJsonObject = {}) {
    return this.audit.record(tx, { action, resourceType: 'hr_case', resourceId: c.id, organisationId: c.organisationId, metadata: { number: c.number, ...metadata } });
  }
}

const missing = () => notFound('That case');
const noReader = () => conflict('NO_READER', 'Nobody in HR is set up to read this yet. Speak to your manager, or to an administrator.');
const invalidReader = () => badRequest('INVALID_PERSON', 'That person cannot read it. Choose someone else.');
function assertOpen(c: { closedAt: Date | null }) {
  if (c.closedAt) throw conflict('CASE_CLOSED', 'This case is closed.');
}
const stateOf = (c: { closedAt: Date | null; keepUntil: Date | null }): HrCaseState => (!c.closedAt ? 'OPEN' : c.keepUntil && c.keepUntil < today() ? 'EXPIRED' : 'CLOSED');

const toSummary = (r: Row): HrCaseSummaryDto => ({
  id: r.id,
  number: r.number,
  title: r.title,
  kind: r.kind,
  state: stateOf(r),
  about: toPersonRef(r.about),
  raisedByThem: r.raisedByThem,
  onlyNamed: r.onlyNamed,
  handlers: r.handlers.flatMap((h) => toPersonRef(h.user) ?? []),
  createdAt: r.createdAt,
  lastEntryAt: r.entries[0]?.createdAt ?? null,
});
const toEntry = (e: Prisma.HrCaseEntryGetPayload<{ include: typeof entryInclude }>): HrCaseEntryDto => ({ id: e.id, author: toPersonRef(e.author), text: e.text, shared: e.shared, createdAt: e.createdAt, files: e.files.map(toFile) });
const toMine = (r: { id: string; number: number; title: string; raisedByThem: boolean; closedAt: Date | null; createdAt: Date; entries: { createdAt: Date }[] }): MyHrCaseSummaryDto => ({
  id: r.id,
  number: r.number,
  title: r.raisedByThem ? r.title : '',
  open: !r.closedAt,
  createdAt: r.createdAt,
  lastEntryAt: r.entries[0]?.createdAt ?? null,
});

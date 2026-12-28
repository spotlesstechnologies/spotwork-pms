import { Injectable } from '@nestjs/common';
import type { Principal } from '../access/decorators.js';
import { AuditService } from '../audit/audit.service.js';
import { today } from '../common/company-day.js';
import { badRequest, conflict, forbidden, notFound } from '../common/errors.js';
import { personRefSelect, toPersonRef } from '../common/person.dto.js';
import type { Prisma } from '../generated/prisma/client.js';
import { NotifierService } from '../notifications/notifier.service.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';
import type {
  CreateEquipmentDto,
  EquipmentDto,
  EquipmentLoanDto,
  EquipmentPageDto,
  EquipmentQuery,
  EquipmentSummaryDto,
  GiveEquipmentDto,
  MyEquipmentDto,
  RetireEquipmentDto,
  ReturnEquipmentDto,
  UpdateEquipmentDto,
} from './equipment.dto.js';

const loanInclude = { user: personRefSelect, givenBy: personRefSelect, returnedTo: personRefSelect } as const;
const newest = [{ givenOn: 'desc' }, { id: 'desc' }] satisfies Prisma.EquipmentLoanOrderByWithRelationInput[];
const current = { include: loanInclude, where: { returnedOn: null } } satisfies Prisma.EquipmentLoanFindManyArgs;
const include = { organisation: true, loans: current } satisfies Prisma.EquipmentInclude;
type Row = Prisma.EquipmentGetPayload<{ include: typeof include }>;
type LoanRow = Row['loans'][number];

const LINK = '/equipment';

/** What belongs to a company and who has it. Nothing is deleted: the history says who had what, and when. */
@Injectable()
export class EquipmentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifier: NotifierService,
  ) {}

  async list(me: Principal, q: EquipmentQuery): Promise<EquipmentPageDto> {
    const match = q.search ? { contains: q.search, mode: 'insensitive' as const } : undefined;
    const state: Record<NonNullable<EquipmentQuery['state']>, Prisma.EquipmentWhereInput> = {
      FREE: { retiredAt: null, loans: { none: { returnedOn: null } } },
      GIVEN: { loans: { some: { returnedOn: null } } },
      RETIRED: { retiredAt: { not: null } },
    };
    const where: Prisma.EquipmentWhereInput = {
      AND: [
        keptBy(me),
        { organisationId: q.organisationId },
        q.state ? state[q.state] : {},
        q.userId ? { loans: { some: { returnedOn: null, userId: q.userId } } } : {},
        match
          ? { OR: [{ tag: match }, { name: match }, { serial: match }, { loans: { some: { returnedOn: null, user: { profile: { OR: [{ firstName: match }, { lastName: match }] } } } } }] }
          : {},
      ],
    };
    const [total, rows] = await Promise.all([
      this.prisma.equipment.count({ where }),
      this.prisma.equipment.findMany({ where, include, orderBy: [{ tag: 'asc' }, { id: 'asc' }], skip: (q.page - 1) * q.pageSize, take: q.pageSize }),
    ]);
    return { items: rows.map(toSummary), total, page: q.page, pageSize: q.pageSize };
  }

  async mine(me: Principal): Promise<MyEquipmentDto> {
    const rows = await this.prisma.equipmentLoan.findMany({ where: { userId: me.userId, returnedOn: null }, include: { equipment: true }, orderBy: newest });
    return {
      items: rows.map(({ id, equipment: e, givenOn, givenNote, confirmedAt }) => ({ loanId: id, tag: e.tag, name: e.name, kind: e.kind, serial: e.serial, givenOn, givenNote, confirmedAt })),
      total: rows.length,
    };
  }

  async get(me: Principal, id: string): Promise<EquipmentDto> {
    const row = await this.prisma.equipment.findFirst({ where: { AND: [{ id }, keptBy(me)] }, include });
    if (!row) throw missing();
    const history = await this.prisma.equipmentLoan.findMany({ where: { equipmentId: id }, include: loanInclude, orderBy: newest });
    return { ...toSummary(row), note: row.note, boughtOn: row.boughtOn, retiredAt: row.retiredAt, retiredReason: row.retiredReason, history: history.map(toLoan) };
  }

  async create(me: Principal, { boughtOn, ...data }: CreateEquipmentDto): Promise<EquipmentDto> {
    const id = await this.prisma.$transaction(async (tx) => {
      const org = await tx.organisation.findFirst({ where: { AND: [{ id: data.organisationId }, me.access.organisationWhere('organisation.read')] } });
      if (!org) throw badRequest('INVALID_PLACE', 'That company was not found.');
      if (!me.access.can('equipment.manage', { organisationId: org.id, organisationPath: org.path, departmentId: null, teamId: null })) throw forbidden();
      await this.assertTag(tx, org.id, data.tag);
      const made = await tx.equipment.create({ data: { ...data, boughtOn: boughtOn ? new Date(boughtOn) : null } });
      await this.record(tx, made, 'equipment.created', { name: made.name });
      return made.id;
    });
    return this.get(me, id);
  }

  async update(me: Principal, id: string, { boughtOn, ...data }: UpdateEquipmentDto): Promise<EquipmentDto> {
    await this.prisma.$transaction(async (tx) => {
      const row = await this.lock(tx, me, id);
      if (data.tag !== undefined && data.tag !== row.tag) await this.assertTag(tx, row.organisationId, data.tag, id);
      await tx.equipment.update({ where: { id }, data: { ...data, ...(boughtOn === undefined ? {} : { boughtOn: boughtOn && new Date(boughtOn) }) } });
      await this.record(tx, row, 'equipment.updated', { fields: Object.keys(data) });
    });
    return this.get(me, id);
  }

  async retire(me: Principal, id: string, { retired, reason = '' }: RetireEquipmentDto): Promise<EquipmentDto> {
    await this.prisma.$transaction(async (tx) => {
      const row = await this.lock(tx, me, id);
      if (retired && row.loans.length) throw conflict('STILL_GIVEN', 'Someone still has it. Take it back first, also when it was lost.');
      await tx.equipment.update({ where: { id }, data: { retiredAt: retired ? (row.retiredAt ?? new Date()) : null, retiredReason: retired ? reason : '' } });
      await this.record(tx, row, retired ? 'equipment.retired' : 'equipment.restored', { reason });
    });
    return this.get(me, id);
  }

  async give(me: Principal, id: string, { userId, note = '' }: GiveEquipmentDto): Promise<EquipmentDto> {
    await this.prisma.$transaction(async (tx) => {
      const row = await this.lock(tx, me, id);
      if (row.retiredAt) throw conflict('RETIRED', 'It is no longer in use.');
      if (row.loans.length) throw conflict('STILL_GIVEN', 'Someone still has it. Take it back first.');
      // Someone who has yet to start may get a laptop before they sign in.
      const known = userId === me.userId || (await tx.user.count({ where: { AND: [{ id: userId, status: { in: ['ACTIVE', 'INVITED'] } }, { OR: [me.access.userWhere('employee.read_details'), { AND: [me.access.userWhere('employee.read'), { status: 'ACTIVE' }] }] }] } })) > 0;
      if (!known) throw badRequest('INVALID_PERSON', 'That person was not found.');
      await tx.equipmentLoan.create({ data: { equipmentId: id, userId, givenOn: today(), givenById: me.userId, givenNote: note } });
      await this.notifier.tell(tx, [userId], { topic: 'TASKS', by: me.userId, title: `Do you have ${row.name}? Please confirm it`, detail: `Number ${row.tag}`, link: LINK });
      await this.record(tx, row, 'equipment.given', { userId });
    });
    return this.get(me, id);
  }

  async takeBack(me: Principal, id: string, { note = '' }: ReturnEquipmentDto): Promise<EquipmentDto> {
    await this.prisma.$transaction(async (tx) => {
      const row = await this.lock(tx, me, id);
      const loan = row.loans[0];
      if (!loan) throw conflict('NOT_GIVEN', 'Nobody has it.');
      await tx.equipmentLoan.update({ where: { id: loan.id }, data: { returnedOn: today(), returnedToId: me.userId, returnNote: note } });
      await this.notifier.tell(tx, [loan.userId], { topic: 'TASKS', by: me.userId, title: `${row.name} was taken back`, detail: `Number ${row.tag}`, link: LINK });
      await this.record(tx, row, 'equipment.returned', { userId: loan.userId });
    });
    return this.get(me, id);
  }

  async confirm(me: Principal, loanId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const loan = await tx.equipmentLoan.findFirst({ where: { id: loanId, userId: me.userId, returnedOn: null }, include: { equipment: true } });
      if (!loan) throw missing();
      const { count } = await tx.equipmentLoan.updateMany({ where: { id: loanId, confirmedAt: null }, data: { confirmedAt: new Date() } });
      if (count) await this.record(tx, loan.equipment, 'equipment.confirmed', { userId: me.userId });
    });
  }

  private async lock(tx: Tx, me: Principal, id: string): Promise<Row> {
    await tx.$queryRaw`SELECT 1 FROM "Equipment" WHERE "id" = ${id}::uuid FOR UPDATE`;
    const row = await tx.equipment.findFirst({ where: { AND: [{ id }, keptBy(me)] }, include });
    if (!row) throw missing();
    return row;
  }

  private async assertTag(tx: Tx, organisationId: string, tag: string, exceptId?: string) {
    if (await tx.equipment.count({ where: { organisationId, tag: { equals: tag, mode: 'insensitive' }, id: { not: exceptId } } })) throw conflict('ALREADY_EXISTS', 'Something else has that number.');
  }

  private record(tx: Tx, e: { id: string; tag: string; organisationId: string }, action: string, metadata: Prisma.InputJsonObject) {
    return this.audit.record(tx, { action, resourceType: 'equipment', resourceId: e.id, organisationId: e.organisationId, metadata: { tag: e.tag, ...metadata } });
  }
}

const keptBy = (me: Principal): Prisma.EquipmentWhereInput => ({ organisation: me.access.organisationWhere('equipment.manage') });
const missing = () => notFound('That equipment');

const toLoan = (l: LoanRow): EquipmentLoanDto => ({
  id: l.id,
  person: toPersonRef(l.user),
  givenOn: l.givenOn,
  givenBy: toPersonRef(l.givenBy),
  givenNote: l.givenNote,
  confirmedAt: l.confirmedAt,
  returnedOn: l.returnedOn,
  returnedTo: toPersonRef(l.returnedTo),
  returnNote: l.returnNote,
});
const toSummary = (e: Row): EquipmentSummaryDto => ({
  id: e.id,
  tag: e.tag,
  name: e.name,
  kind: e.kind,
  serial: e.serial,
  organisation: { id: e.organisation.id, name: e.organisation.name, colour: e.organisation.colour },
  state: e.retiredAt ? 'RETIRED' : e.loans.length ? 'GIVEN' : 'FREE',
  loan: e.loans[0] ? toLoan(e.loans[0]) : null,
});

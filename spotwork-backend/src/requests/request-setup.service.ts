import { Injectable } from '@nestjs/common';
import type { Principal } from '../access/decorators.js';
import { AuditService } from '../audit/audit.service.js';
import { addDays, today } from '../common/company-day.js';
import { badRequest, conflict, forbidden, notFound } from '../common/errors.js';
import { personRefSelect, toPersonRef } from '../common/person.dto.js';
import type { Prisma } from '../generated/prisma/client.js';
import { NotifierService } from '../notifications/notifier.service.js';
import { ScopeService } from '../organisation/scope.service.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';
import type { CreateDelegationDto, CreateRequestTypeDto, DelegationsDto, RequestTypeDto, RequestTypeListDto, StageInputDto, UpdateRequestTypeDto } from './requests.dto.js';
import { workplaces } from './requests.service.js';

const include = { organisation: true, stages: { orderBy: { position: 'asc' }, include: { approver: personRefSelect } } } satisfies Prisma.RequestTypeInclude;
const MOST_DAYS = 180;

/** The kinds of request people can send, and who stands in for whom. */
@Injectable()
export class RequestSetupService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly scope: ScopeService,
    private readonly notifier: NotifierService,
  ) {}

  /** What the caller can ask for. */
  async available(me: Principal): Promise<RequestTypeListDto> {
    return this.find({ purpose: 'GENERAL', archivedAt: null, organisationId: { in: await workplaces(this.prisma, me.userId) } });
  }

  managed(me: Principal): Promise<RequestTypeListDto> {
    return this.find({ organisation: me.access.organisationWhere('request.manage') });
  }

  async create(me: Principal, { organisationId, stages, ...dto }: CreateRequestTypeDto): Promise<RequestTypeDto> {
    const id = await this.prisma.$transaction(async (tx) => {
      const place = await this.scope.resolve(tx, { organisationId });
      if (!me.access.can('request.manage', place)) throw forbidden();
      const type = await tx.requestType.create({ data: { ...dto, organisationId, stages: { create: await this.stages(tx, me, stages) } } });
      await this.record(tx, type, 'request_type.created');
      return type.id;
    });
    return this.one(id);
  }

  async update(me: Principal, id: string, { stages, archived, ...dto }: UpdateRequestTypeDto): Promise<RequestTypeDto> {
    await this.prisma.$transaction(async (tx) => {
      const found = await tx.requestType.findFirst({ where: { id, organisation: me.access.organisationWhere('request.manage') } });
      if (!found) throw notFound('That kind of request');
      if (stages) await tx.requestStage.deleteMany({ where: { typeId: id } });
      const type = await tx.requestType.update({
        where: { id },
        data: {
          ...dto,
          ...(archived === undefined ? {} : { archivedAt: archived ? (found.archivedAt ?? new Date()) : null }),
          ...(stages ? { stages: { create: await this.stages(tx, me, stages) } } : {}),
        },
      });
      await this.record(tx, type, 'request_type.updated');
    });
    return this.one(id);
  }

  async delegations(me: Principal): Promise<DelegationsDto> {
    const day = today();
    const [mine, others, near] = await Promise.all([
      this.prisma.delegation.findMany({ where: { userId: me.userId, endDate: { gte: day } }, include: { delegate: personRefSelect }, orderBy: { startDate: 'asc' } }),
      this.prisma.delegation.findMany({ where: { delegateId: me.userId, startDate: { lte: day }, endDate: { gte: day } }, include: { user: personRefSelect } }),
      this.prisma.user.findMany({ where: await this.near(me), ...personRefSelect, orderBy: [{ profile: { firstName: 'asc' } }, { id: 'asc' }], take: 200 }),
    ]);
    return {
      mine: mine.map((d) => ({ id: d.id, person: toPersonRef(d.delegate), startDate: d.startDate, endDate: d.endDate })),
      standingInFor: others.flatMap((d) => toPersonRef(d.user) ?? []),
      candidates: near.flatMap((u) => toPersonRef(u) ?? []),
    };
  }

  async delegate(me: Principal, { personId, startDate, endDate }: CreateDelegationDto): Promise<DelegationsDto> {
    const [start, end] = [new Date(startDate), new Date(endDate)];
    if (start < today() || end < start || end > addDays(start, MOST_DAYS)) throw badRequest('INVALID_DATES', `Choose dates from today on, for at most ${MOST_DAYS} days.`);
    await this.prisma.$transaction(async (tx) => {
      // Two requests at once must not both find the days free.
      await tx.$queryRaw`SELECT 1 FROM "User" WHERE "id" = ${me.userId}::uuid FOR UPDATE`;
      const person = await tx.user.findFirst({ where: { AND: [{ id: personId }, await this.near(me)] } });
      if (!person) throw badRequest('PERSON_UNAVAILABLE', 'Choose your manager, someone who reports to one of you, or a colleague of your department, with an active account.');
      if (await tx.delegation.count({ where: { userId: me.userId, startDate: { lte: end }, endDate: { gte: start } } })) throw conflict('DATES_TAKEN', 'Someone already stands in for you on some of those days.');
      const { id } = await tx.delegation.create({ data: { userId: me.userId, delegateId: personId, startDate: start, endDate: end } });
      await this.audit.record(tx, { action: 'delegation.created', resourceType: 'delegation', resourceId: id, metadata: { personId, startDate, endDate } });
      await this.notifier.tell(tx, [personId], { topic: 'APPROVALS', by: me.userId, title: (who) => `${who} asked you to decide requests in their place`, detail: `${format(start)} to ${format(end)}`, link: '/requests' });
    });
    return this.delegations(me);
  }

  async endDelegation(me: Principal, id: string): Promise<DelegationsDto> {
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.delegation.deleteMany({ where: { id, userId: me.userId } });
      if (!count) throw notFound('That arrangement');
      await this.audit.record(tx, { action: 'delegation.ended', resourceType: 'delegation', resourceId: id });
    });
    return this.delegations(me);
  }

  /** Works without any role: a line manager may hold none. */
  private async near(me: Principal): Promise<Prisma.UserWhereInput> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: me.userId }, select: { profile: { select: { managerId: true } }, memberships: { select: { departmentId: true } } } });
    const managerId = user.profile?.managerId;
    return {
      status: 'ACTIVE',
      id: { not: me.userId },
      OR: [
        { profile: { managerId: me.userId } },
        ...(managerId ? [{ id: managerId }, { profile: { managerId } }] : []),
        { memberships: { some: { departmentId: { in: user.memberships.flatMap((m) => m.departmentId ?? []) } } } },
      ],
    };
  }

  private async stages(tx: Tx, me: Principal, stages: StageInputDto[]) {
    for (const { approver, personId } of stages) {
      if ((approver === 'PERSON') !== Boolean(personId)) throw badRequest('INVALID_STAGE', 'Name a person where one person decides, and nowhere else.');
      if (personId && !(await tx.user.count({ where: { AND: [{ id: personId, status: 'ACTIVE' }, me.access.userWhere('employee.read')] } }))) {
        throw badRequest('PERSON_UNAVAILABLE', 'One of the approvers has no active account.');
      }
    }
    return stages.map((s, position) => ({ position, name: s.name, rule: s.approver, approverId: s.personId ?? null }));
  }

  private async find(where: Prisma.RequestTypeWhereInput): Promise<RequestTypeListDto> {
    const rows = await this.prisma.requestType.findMany({ where, include, orderBy: [{ name: 'asc' }, { id: 'asc' }] });
    return { items: rows.map(toType), total: rows.length };
  }

  private async one(id: string) {
    return toType(await this.prisma.requestType.findUniqueOrThrow({ where: { id }, include }));
  }

  private async record(tx: Tx, t: { id: string; name: string; organisationId: string }, action: string) {
    await this.audit.record(tx, { action, resourceType: 'request_type', resourceId: t.id, organisationId: t.organisationId, metadata: { name: t.name } });
  }
}

const format = (day: Date) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(day);
const toType = (t: Prisma.RequestTypeGetPayload<{ include: typeof include }>): RequestTypeDto => ({
  id: t.id,
  name: t.name,
  description: t.description,
  organisationId: t.organisationId,
  organisationName: t.organisation.name,
  purpose: t.purpose,
  needsAmount: t.needsAmount,
  confidential: t.confidential,
  archived: t.archivedAt !== null,
  stages: t.stages.map((s) => ({ name: s.name, approver: s.rule, person: toPersonRef(s.approver) })),
});

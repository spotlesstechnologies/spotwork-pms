import { Injectable } from '@nestjs/common';
import type { Principal } from '../access/decorators.js';
import { AuditService } from '../audit/audit.service.js';
import { addDays, dayOf, today } from '../common/company-day.js';
import { badRequest, conflict, forbidden, notFound } from '../common/errors.js';
import { personRefSelect, toPersonRef } from '../common/person.dto.js';
import { filesInclude, toFile } from '../files/files.dto.js';
import { FilesService } from '../files/files.service.js';
import type { Currency, Prisma, RequestAction, RequestPurpose, RequestStatus } from '../generated/prisma/client.js';
import { NotifierService } from '../notifications/notifier.service.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';
import { visibleProjects } from '../projects/project-access.js';
import { firstAbove, LINE_MANAGER, managedRequests, routeFor, standingInFor, standInOf, visibleRequests, waitingFor } from './approval-route.js';
import type { CreateRequestDto, DecideRequestDto, EscalateRequestDto, ReassignRequestDto, RequestCountsDto, RequestDto, RequestPageDto, RequestQuery, RequestSummaryDto, ResubmitRequestDto } from './requests.dto.js';

/** Days without an answer before whoever asked may pass it up themselves. */
export const PATIENCE = 3;

const summaryInclude = { type: { select: { name: true, confidential: true } }, requester: personRefSelect, approver: personRefSelect } satisfies Prisma.WorkRequestInclude;
const include = {
  ...summaryInclude,
  task: { select: { number: true, title: true, project: { select: { key: true } } } },
  steps: { orderBy: { position: 'asc' }, include: { approver: personRefSelect, decidedBy: personRefSelect } },
  events: { orderBy: { id: 'asc' }, include: { actor: personRefSelect, other: personRefSelect } },
  files: filesInclude,
} satisfies Prisma.WorkRequestInclude;

const PURPOSES: Record<RequestPurpose, string> = { GENERAL: 'Request', LEAVE: 'Leave', ATTENDANCE: 'Attendance correction', TIMESHEET: 'Timesheet', FORM: 'Form' };
const OUTCOME = { APPROVE: ['APPROVED', 'approved'], REJECT: ['REJECTED', 'did not approve'], CHANGES: ['CHANGES', 'asked for changes to'] } as const;
const OPEN: RequestStatus[] = ['PENDING', 'CHANGES'];

export interface NewRequest {
  purpose: RequestPurpose;
  title: string;
  details?: string;
  typeId?: string;
  amount?: number | null;
  currency?: Currency;
  neededBy?: string | null;
  taskId?: string;
  fileIds?: string[];
}
type Ended = (tx: Tx, request: { id: string; requesterId: string; status: RequestStatus }) => Promise<void>;

/** Asks people to decide, one after another. Leave, timesheets and forms use it too. */
@Injectable()
export class RequestsService {
  private readonly afterwards = new Map<RequestPurpose, Ended>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifier: NotifierService,
    private readonly files: FilesService,
  ) {}

  /** Runs inside the decision itself, so an approved request cannot be without its effect. */
  whenEnded(purpose: RequestPurpose, work: Ended) {
    this.afterwards.set(purpose, work);
  }

  async list(me: Principal, { view, status, typeId, search, page, pageSize }: RequestQuery): Promise<RequestPageDto> {
    const others = await standingInFor(this.prisma, me.userId);
    const views: Record<RequestQuery['view'], Prisma.WorkRequestWhereInput> = {
      waiting: waitingFor(me, others),
      mine: { requesterId: me.userId },
      decided: { steps: { some: { decidedById: me.userId } } },
      all: visibleRequests(me, others),
    };
    const number = search && /^#?\d{1,9}$/.test(search) ? Number(search.replace('#', '')) : null;
    const where: Prisma.WorkRequestWhereInput = {
      AND: [views[view], { status, typeId }, search ? { OR: [{ title: { contains: search, mode: 'insensitive' } }, ...(number ? [{ number }] : [])] } : {}],
    };
    const [rows, total] = await Promise.all([
      this.prisma.workRequest.findMany({
        where,
        include: summaryInclude,
        // The longest waiting first where there is something to do.
        orderBy: view === 'waiting' ? [{ submittedAt: 'asc' }, { id: 'asc' }] : { id: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.workRequest.count({ where }),
    ]);
    return { items: rows.map(toSummary), total, page, pageSize };
  }

  async counts(me: Principal): Promise<RequestCountsDto> {
    const others = await standingInFor(this.prisma, me.userId);
    const [waiting, mine, changes] = await Promise.all([
      this.prisma.workRequest.count({ where: waitingFor(me, others) }),
      this.prisma.workRequest.count({ where: { requesterId: me.userId, status: 'PENDING' } }),
      this.prisma.workRequest.count({ where: { requesterId: me.userId, status: 'CHANGES' } }),
    ]);
    return { waiting, mine, changes };
  }

  async get(me: Principal, id: string): Promise<RequestDto> {
    const others = await standingInFor(this.prisma, me.userId);
    const [r, managed] = await Promise.all([
      this.prisma.workRequest.findFirst({ where: { AND: [{ id }, visibleRequests(me, others)] }, include }),
      this.prisma.workRequest.count({ where: { AND: [{ id }, managedRequests(me)] } }),
    ]);
    if (!r) throw notFound('That request');
    const pending = r.status === 'PENDING';
    const mine = r.requesterId === me.userId;
    const canDecide = pending && !mine && (r.approverId === me.userId || others.includes(r.approverId!));
    return {
      ...toSummary(r),
      details: r.details,
      typeId: r.typeId,
      task: r.task && { ref: `${r.task.project.key}-${r.task.number}`, title: r.task.title },
      confidential: r.type?.confidential ?? true,
      version: r.version,
      steps: r.steps.map((s) => ({ name: s.name, approver: toPersonRef(s.approver), state: s.state, decidedBy: toPersonRef(s.decidedBy), decidedAt: s.decidedAt })),
      files: r.files.map(toFile),
      history: r.events.map((e) => ({ id: e.id, actor: toPersonRef(e.actor), action: e.action, other: toPersonRef(e.other), note: e.note, createdAt: e.createdAt })),
      canDecide,
      standingInFor: canDecide && r.approverId !== me.userId ? toPersonRef(r.approver) : null,
      canEscalate: canDecide || (pending && mine && overdue(r.waitingSince)),
      canReassign: pending && !mine && managed > 0,
      // The others are changed where they were made.
      canResubmit: mine && r.status === 'CHANGES' && r.purpose === 'GENERAL',
      canWithdraw: mine && OPEN.includes(r.status),
    };
  }

  async create(me: Principal, dto: CreateRequestDto): Promise<RequestDto> {
    const id = await this.prisma.$transaction(async (tx) => {
      const type = await tx.requestType.findFirst({ where: { id: dto.typeId, purpose: 'GENERAL', archivedAt: null, organisationId: { in: await workplaces(tx, me.userId) } } });
      if (!type) throw badRequest('INVALID_TYPE', 'That kind of request is not available to you.');
      if (type.needsAmount && !dto.amount) throw badRequest('AMOUNT_NEEDED', 'Say how much money this is about.');
      let taskId: string | undefined;
      if (dto.taskRef) {
        const [, key, number] = /^([A-Z][A-Z0-9]*)-(\d{1,9})$/i.exec(dto.taskRef) ?? [];
        const task = key ? await tx.task.findFirst({ where: { number: Number(number), project: { AND: [{ key: key.toUpperCase() }, visibleProjects(me)] } }, select: { id: true } }) : null;
        if (!task) throw badRequest('INVALID_TASK', 'That task was not found.');
        taskId = task.id;
      }
      return this.open(tx, me, { ...dto, purpose: 'GENERAL', taskId });
    });
    return this.get(me, id);
  }

  /** Sends a request to its first approver, as part of whatever change needs it. */
  async open(tx: Tx, me: Principal, { purpose, title, details = '', typeId, amount, currency, neededBy, taskId, fileIds }: NewRequest): Promise<string> {
    const type = await this.typeFor(tx, me.userId, purpose, typeId);
    const steps = await routeFor(tx, me.userId, type ? type.stages.map((s) => ({ ...s, personId: s.approverId, approver: s.rule })) : LINE_MANAGER);
    const request = await tx.workRequest.create({
      data: {
        purpose,
        title,
        details,
        typeId: type?.id,
        amount,
        currency: amount ? (currency ?? 'NGN') : null,
        neededBy: neededBy ? new Date(neededBy) : null,
        taskId,
        requesterId: me.userId,
        approverId: steps[0]!.approverId,
        steps: { create: steps.map((s, position) => ({ ...s, position })) },
        events: { create: { actorId: me.userId, action: 'SUBMITTED' } },
      },
    });
    await this.files.attach(tx, me, fileIds, { requestId: request.id });
    await this.record(tx, request, 'request.submitted');
    await this.ask(tx, me, request);
    return request.id;
  }

  async resubmit(me: Principal, id: string, dto: ResubmitRequestDto): Promise<RequestDto> {
    await this.prisma.$transaction(async (tx) => {
      const r = await this.lock(tx, me, id);
      if (r.requesterId !== me.userId) throw forbidden();
      if (r.status !== 'CHANGES' || r.purpose !== 'GENERAL') throw conflict('NOT_SENT_BACK', 'Only a request sent back for changes can be sent again.');
      const type = await tx.requestType.findUnique({ where: { id: r.typeId! } });
      if (type?.needsAmount && !dto.amount) throw badRequest('AMOUNT_NEEDED', 'Say how much money this is about.');
      await this.files.attach(tx, me, dto.fileIds, { requestId: id });
      await this.reopen(tx, me, id, {
        title: dto.title,
        details: dto.details ?? '',
        amount: dto.amount ?? null,
        currency: dto.amount ? (dto.currency ?? r.currency ?? 'NGN') : null,
        neededBy: dto.neededBy ? new Date(dto.neededBy) : null,
      });
    });
    return this.get(me, id);
  }

  /** Every stage again, with whoever holds each post now. The request must be locked. */
  async reopen(tx: Tx, me: Principal, id: string, data: Prisma.WorkRequestUncheckedUpdateInput): Promise<void> {
    const { purpose, typeId } = await tx.workRequest.findUniqueOrThrow({ where: { id } });
    const type = await this.typeFor(tx, me.userId, purpose, typeId);
    const steps = await routeFor(tx, me.userId, type ? type.stages.map((s) => ({ ...s, personId: s.approverId, approver: s.rule })) : LINE_MANAGER);
    await tx.requestStep.deleteMany({ where: { requestId: id } });
    const now = new Date();
    const request = await tx.workRequest.update({
      where: { id },
      data: {
        ...data,
        status: 'PENDING',
        approverId: steps[0]!.approverId,
        version: { increment: 1 },
        submittedAt: now,
        waitingSince: now,
        decidedAt: null,
        steps: { create: steps.map((s, position) => ({ ...s, position })) },
        events: { create: { actorId: me.userId, action: 'RESUBMITTED' } },
      },
    });
    await this.record(tx, request, 'request.resubmitted');
    await this.ask(tx, me, request);
  }

  async decide(me: Principal, id: string, { decision, note = '', version }: DecideRequestDto): Promise<RequestDto> {
    if (decision !== 'APPROVE' && note.length < 3) throw badRequest('REASON_NEEDED', 'Say why, so that they know what to do next.');
    await this.prisma.$transaction(async (tx) => {
      const r = await this.lock(tx, me, id, version);
      const approverId = await this.mayDecide(tx, me, r);
      const [state, words] = OUTCOME[decision];
      const now = new Date();
      const step = await tx.requestStep.findFirstOrThrow({ where: { requestId: id, state: 'WAITING' }, orderBy: { position: 'asc' } });
      await tx.requestStep.update({ where: { id: step.id }, data: { state, decidedById: me.userId, decidedAt: now } });
      await this.event(tx, me, id, state, note, approverId === me.userId ? undefined : approverId);
      const next = decision === 'APPROVE' ? await tx.requestStep.findFirst({ where: { requestId: id, state: 'WAITING' }, orderBy: { position: 'asc' } }) : null;
      if (next) {
        // Whoever holds the next stage may have left since it was sent.
        const nextId = (await firstAbove(tx, next.approverId, r.requesterId)) ?? next.approverId;
        if (nextId !== next.approverId) await tx.requestStep.update({ where: { id: next.id }, data: { approverId: nextId } });
        const request = await tx.workRequest.update({ where: { id }, data: { approverId: nextId, waitingSince: now, version: { increment: 1 } } });
        await this.record(tx, request, 'request.stage_approved', { stage: step.name });
        await this.ask(tx, me, request);
        return;
      }
      const request = await tx.workRequest.update({
        where: { id },
        data: { status: state, approverId: null, version: { increment: 1 }, decidedAt: decision === 'CHANGES' ? null : now },
      });
      await this.record(tx, request, `request.${state === 'CHANGES' ? 'changes_requested' : state.toLowerCase()}`, { stage: step.name });
      await this.afterwards.get(r.purpose)?.(tx, request);
      await this.notifier.seen(tx, me.userId, link(id));
      await this.notifier.tell(tx, [r.requesterId], { topic: 'APPROVALS', by: me.userId, title: (who) => `${who} ${words} your request #${r.number}`, detail: await this.about(tx, request), link: link(id) });
    });
    return this.get(me, id);
  }

  /** To the manager of whoever is asked now. */
  async escalate(me: Principal, id: string, { note, version }: EscalateRequestDto): Promise<RequestDto> {
    await this.prisma.$transaction(async (tx) => {
      const r = await this.lock(tx, me, id, version);
      if (r.requesterId === me.userId) {
        if (r.status !== 'PENDING') throw conflict('NOT_WAITING', 'This request is not waiting for anyone.');
        if (!overdue(r.waitingSince)) throw conflict('TOO_SOON', `You can pass it up once it has waited ${PATIENCE} days.`);
      } else await this.mayDecide(tx, me, r);
      const holder = await tx.employeeProfile.findUnique({ where: { userId: r.approverId! }, select: { managerId: true } });
      const above = await firstAbove(tx, holder?.managerId, r.requesterId);
      if (!above || above === r.approverId) throw conflict('NOBODY_ABOVE', 'There is nobody above this approver to pass it to.');
      await this.hand(tx, me, r.id, above, 'ESCALATED', note);
    });
    return this.get(me, id);
  }

  /** For when an approver is away or has left. */
  async reassign(me: Principal, id: string, { personId, note, version }: ReassignRequestDto): Promise<RequestDto> {
    await this.prisma.$transaction(async (tx) => {
      const r = await this.lock(tx, me, id, version);
      // Nobody steers their own request.
      if (r.requesterId === me.userId || !(await tx.workRequest.count({ where: { AND: [{ id }, managedRequests(me)] } }))) throw forbidden();
      if (r.status !== 'PENDING') throw conflict('NOT_WAITING', 'This request is not waiting for anyone.');
      const person = await tx.user.findFirst({ where: { AND: [{ id: personId, status: 'ACTIVE' }, me.access.userWhere('employee.read')] } });
      if (!person || personId === r.requesterId || personId === r.approverId) throw badRequest('PERSON_UNAVAILABLE', 'That person cannot decide this request.');
      await this.hand(tx, me, id, personId, 'REASSIGNED', note);
    });
    return this.get(me, id);
  }

  async note(me: Principal, id: string, note: string): Promise<RequestDto> {
    await this.prisma.$transaction(async (tx) => {
      const r = await this.lock(tx, me, id);
      await this.event(tx, me, id, 'COMMENTED', note);
      await this.notifier.tell(tx, [r.requesterId, r.approverId], { topic: 'APPROVALS', by: me.userId, title: (who) => `${who} wrote on request #${r.number}`, detail: await this.about(tx, r), link: link(id) });
    });
    return this.get(me, id);
  }

  async withdraw(me: Principal, id: string): Promise<RequestDto> {
    await this.prisma.$transaction(async (tx) => {
      const r = await this.lock(tx, me, id);
      if (r.requesterId !== me.userId) throw forbidden();
      if (!OPEN.includes(r.status)) throw conflict('ALREADY_DECIDED', 'This request has already been decided.');
      await this.event(tx, me, id, 'WITHDRAWN', '');
      const request = await tx.workRequest.update({ where: { id }, data: { status: 'WITHDRAWN', approverId: null, version: { increment: 1 }, decidedAt: new Date() } });
      await this.record(tx, request, 'request.withdrawn');
      await this.afterwards.get(r.purpose)?.(tx, request);
      await this.notifier.tell(tx, [r.approverId], { topic: 'APPROVALS', by: me.userId, title: (who) => `${who} withdrew request #${r.number}`, detail: await this.about(tx, r), link: link(id) });
    });
    return this.get(me, id);
  }

  /** The kind named, or the nearest one an administrator made for this purpose. */
  private async typeFor(tx: Tx, userId: string, purpose: RequestPurpose, typeId?: string | null) {
    const args = { stages: { orderBy: { position: 'asc' } } } satisfies Prisma.RequestTypeInclude;
    if (typeId) return tx.requestType.findUniqueOrThrow({ where: { id: typeId }, include: args });
    const places = await workplaces(tx, userId, true);
    const types = await tx.requestType.findMany({ where: { purpose, archivedAt: null, organisationId: { in: places } }, include: args });
    return types.sort((a, b) => places.indexOf(b.organisationId) - places.indexOf(a.organisationId))[0] ?? null;
  }

  /** Changes to one request take turns, and nobody acts on what they have not read. */
  private async lock(tx: Tx, me: Principal, id: string, version?: number) {
    await tx.$queryRaw`SELECT 1 FROM "WorkRequest" WHERE "id" = ${id}::uuid FOR UPDATE`;
    const r = await tx.workRequest.findFirst({ where: { AND: [{ id }, visibleRequests(me, await standingInFor(tx, me.userId))] } });
    if (!r) throw notFound('That request');
    if (version !== undefined && version !== r.version) throw conflict('REQUEST_CHANGED', 'This request has changed since you opened it. Read it again first.');
    return r;
  }

  /** Whose decision it is: the caller's, or a colleague's they stand in for. */
  private async mayDecide(tx: Tx, me: Principal, r: { status: RequestStatus; requesterId: string; approverId: string | null }): Promise<string> {
    if (r.requesterId === me.userId) throw forbidden('Nobody decides on their own request.', 'OWN_REQUEST');
    if (r.status !== 'PENDING') throw conflict('NOT_WAITING', 'This request is not waiting for anyone.');
    if (r.approverId !== me.userId && !(await standingInFor(tx, me.userId)).includes(r.approverId!)) throw forbidden();
    return r.approverId!;
  }

  private async hand(tx: Tx, me: Principal, id: string, to: string, action: 'ESCALATED' | 'REASSIGNED', note: string) {
    const step = await tx.requestStep.findFirstOrThrow({ where: { requestId: id, state: 'WAITING' }, orderBy: { position: 'asc' } });
    await tx.requestStep.update({ where: { id: step.id }, data: { approverId: to } });
    await this.event(tx, me, id, action, note, to);
    const request = await tx.workRequest.update({ where: { id }, data: { approverId: to, waitingSince: new Date(), version: { increment: 1 } } });
    await this.record(tx, request, `request.${action.toLowerCase()}`, { to });
    await this.ask(tx, me, request);
  }

  private async ask(tx: Tx, me: Principal, r: Prisma.WorkRequestGetPayload<object>) {
    const requester = toPersonRef(await tx.user.findUnique({ where: { id: r.requesterId }, ...personRefSelect }));
    await this.notifier.tell(tx, [r.approverId, await standInOf(tx, r.approverId!)].filter((id) => id !== r.requesterId), {
      topic: 'APPROVALS',
      by: me.userId,
      title: `${requester ? `${requester.firstName} ${requester.lastName}` : 'A colleague'} needs your decision on request #${r.number}`,
      detail: await this.about(tx, r),
      link: link(r.id),
    });
  }

  /** Its kind only: emails and phones show this outside SpotWork, and the title may be private. */
  private async about(tx: Tx, r: { typeId: string | null; purpose: RequestPurpose }) {
    return (r.typeId && (await tx.requestType.findUnique({ where: { id: r.typeId } }))?.name) || PURPOSES[r.purpose];
  }

  private async event(tx: Tx, me: Principal, requestId: string, action: RequestAction, note: string, otherId?: string) {
    await tx.requestEvent.create({ data: { requestId, actorId: me.userId, action, note, otherId } });
  }

  private async record(tx: Tx, r: { id: string; number: number; purpose: RequestPurpose }, action: string, metadata: Prisma.InputJsonObject = {}) {
    await this.audit.record(tx, { action, resourceType: 'request', resourceId: r.id, metadata: { number: r.number, purpose: r.purpose, ...metadata } });
  }
}

/** Every organisation someone works in, with those above it. With `primary`, only their main one, from the top down. */
export async function workplaces(tx: Tx, userId: string, primary = false): Promise<string[]> {
  const rows = await tx.membership.findMany({ where: { userId, ...(primary ? { isPrimary: true } : {}) }, select: { organisation: { select: { path: true } } } });
  return [...new Set(rows.flatMap((r) => r.organisation.path.split('/').filter(Boolean)))];
}

const link = (id: string) => `/requests/${id}`;
const overdue = (since: Date) => dayOf(since) <= addDays(today(), -PATIENCE);

const toSummary = (r: Prisma.WorkRequestGetPayload<{ include: typeof summaryInclude }>): RequestSummaryDto => ({
  id: r.id,
  number: r.number,
  title: r.title,
  typeName: r.type?.name ?? PURPOSES[r.purpose],
  purpose: r.purpose,
  requester: toPersonRef(r.requester),
  status: r.status,
  amount: r.amount?.toNumber() ?? null,
  currency: r.currency,
  neededBy: r.neededBy,
  waitingFor: toPersonRef(r.approver),
  submittedAt: r.submittedAt,
  decidedAt: r.decidedAt,
});

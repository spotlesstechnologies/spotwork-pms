import { Injectable } from '@nestjs/common';
import type { Principal } from '../access/decorators.js';
import { AuditService } from '../audit/audit.service.js';
import { addDays, DAY, today } from '../common/company-day.js';
import { badRequest, conflict, forbidden, notFound } from '../common/errors.js';
import { personRefSelect, toPersonRef } from '../common/person.dto.js';
import type { Prisma, StaffChecklistKind } from '../generated/prisma/client.js';
import { NotifierService } from '../notifications/notifier.service.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';
import { DEFAULT_STEPS } from './default-steps.js';
import type {
  AddStaffStepDto,
  MyStaffStepsDto,
  SaveStaffTemplateDto,
  StaffChecklistDto,
  StaffChecklistPageDto,
  StaffChecklistQuery,
  StaffChecklistSummaryDto,
  StaffStepDto,
  StaffTemplateDto,
  StaffTemplateQuery,
  StartStaffChecklistDto,
  UpdateStaffChecklistDto,
  UpdateStaffStepDto,
} from './staff-checklists.dto.js';

const MAX_STEPS = 60;
const steps = { include: { assignee: personRefSelect, doneBy: personRefSelect }, orderBy: [{ dueDate: 'asc' }, { id: 'asc' }] } satisfies Prisma.StaffStepFindManyArgs;
const include = { user: personRefSelect, owner: personRefSelect, steps } satisfies Prisma.StaffChecklistInclude;
type Row = Prisma.StaffChecklistGetPayload<{ include: typeof include }>;
type StepRow = Row['steps'][number];

const LINK = '/checklists';

/** Whose checklists the caller looks after: people whose records they manage, never their own. */
export const looksAfter = (me: Principal): Prisma.StaffChecklistWhereInput => ({
  userId: { not: me.userId },
  user: me.access.userWhere('employee.manage', { primary: true }),
});

/** What has to happen when someone joins or leaves, who does it and by when. It never changes an account by itself. */
@Injectable()
export class StaffChecklistsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifier: NotifierService,
  ) {}

  async list(me: Principal, q: StaffChecklistQuery): Promise<StaffChecklistPageDto> {
    const closed = q.closed === 'true';
    const where: Prisma.StaffChecklistWhereInput = {
      AND: [
        looksAfter(me),
        { closedAt: closed ? { not: null } : null, userId: q.userId },
        q.organisationId ? { user: { memberships: { some: { isPrimary: true, organisationId: q.organisationId } } } } : {},
      ],
    };
    const [total, rows] = await Promise.all([
      this.prisma.staffChecklist.count({ where }),
      this.prisma.staffChecklist.findMany({ where, include, orderBy: closed ? { closedAt: 'desc' } : [{ day: 'asc' }, { id: 'asc' }], skip: (q.page - 1) * q.pageSize, take: q.pageSize }),
    ]);
    return { items: rows.map(toSummary), total, page: q.page, pageSize: q.pageSize };
  }

  /** Someone's own steps, and nothing else of the checklists they belong to. */
  async mine(me: Principal): Promise<MyStaffStepsDto> {
    const [rows, leaving] = await Promise.all([
      this.prisma.staffStep.findMany({
        where: { assigneeId: me.userId, checklist: { closedAt: null } },
        include: { ...steps.include, checklist: { include: { user: personRefSelect } } },
        orderBy: steps.orderBy,
      }),
      this.prisma.staffChecklist.findMany({
        where: { kind: 'LEAVING', closedAt: null, user: { profile: { managerId: me.userId } } },
        include: { user: personRefSelect },
        orderBy: { day: 'asc' },
      }),
    ]);
    return {
      items: rows.map(({ checklist: c, ...s }) => ({ ...toStep(s), kind: c.kind, day: c.day, about: c.userId === me.userId ? null : toPersonRef(c.user) })),
      total: rows.length,
      leaving: leaving.map((c) => ({ checklistId: c.id, person: toPersonRef(c.user), day: c.day })),
    };
  }

  async get(me: Principal, id: string): Promise<StaffChecklistDto> {
    return toDto(await this.load(this.prisma, me, id));
  }

  async start(me: Principal, dto: StartStaffChecklistDto): Promise<StaffChecklistDto> {
    const day = new Date(dto.day);
    if (Math.abs(day.getTime() - today().getTime()) > 366 * DAY) throw badRequest('INVALID_DAY', 'Choose a day within a year from now.');
    const id = await this.prisma.$transaction(async (tx) => {
      // Two at once take turns.
      await tx.$queryRaw`SELECT 1 FROM "User" WHERE "id" = ${dto.userId}::uuid FOR UPDATE`;
      const person = await tx.user.findFirst({
        where: { AND: [{ id: dto.userId, status: { not: 'DEACTIVATED' } }, { id: { not: me.userId } }, me.access.userWhere('employee.manage', { primary: true })] },
        include: { profile: { include: { manager: { select: { status: true } } } }, memberships: { where: { isPrimary: true }, include: { organisation: true } } },
      });
      const primary = person?.memberships[0];
      if (!person?.profile || !primary) throw notFound('That person');
      if (await tx.staffChecklist.count({ where: { userId: person.id, closedAt: null } })) {
        throw conflict('CHECKLIST_RUNNING', 'They already have a checklist. Finish that one first.');
      }
      const template = await this.template(tx, primary.organisation.path, dto.kind);
      const known = new Set((await tx.user.findMany({ where: { id: { in: template.steps.flatMap((s) => s.someoneId ?? []) }, status: 'ACTIVE' }, select: { id: true } })).map((u) => u.id));
      const manager = person.profile.manager?.status === 'ACTIVE' ? person.profile.managerId! : me.userId;
      const assignee = { HR: me.userId, MANAGER: manager, PERSON: person.id };
      const checklist = await tx.staffChecklist.create({
        data: {
          userId: person.id,
          kind: dto.kind,
          day,
          ownerId: me.userId,
          steps: {
            create: template.steps.map((s) => ({
              title: s.title,
              detail: s.detail,
              // A colleague who is gone, or the person leaving, cannot do it.
              assigneeId: s.who === 'SOMEONE' ? (s.someoneId && known.has(s.someoneId) && s.someoneId !== person.id ? s.someoneId : me.userId) : assignee[s.who],
              dueDate: notPast(addDays(day, s.days)),
            })),
          },
        },
        include,
      });
      await this.record(tx, checklist, primary.organisationId, 'staff_checklist.started', { kind: dto.kind, day: dto.day });
      await this.tellNew(tx, me, checklist, checklist.steps);
      return checklist.id;
    });
    return this.get(me, id);
  }

  async update(me: Principal, id: string, { day, closed }: UpdateStaffChecklistDto): Promise<StaffChecklistDto> {
    await this.prisma.$transaction(async (tx) => {
      const row = await this.lock(tx, me, id);
      if (day !== undefined) {
        if (row.closedAt) throw closedError();
        const by = Math.round((new Date(day).getTime() - row.day.getTime()) / DAY);
        for (const s of row.steps.filter((x) => !x.doneAt)) await tx.staffStep.update({ where: { id: s.id }, data: { dueDate: notPast(addDays(s.dueDate, by)) } });
        await tx.staffChecklist.update({ where: { id }, data: { day: new Date(day) } });
      }
      if (closed !== undefined && closed !== (row.closedAt !== null)) {
        if (!closed && (await tx.staffChecklist.count({ where: { userId: row.userId, closedAt: null } }))) throw conflict('CHECKLIST_RUNNING', 'They already have another checklist. Finish that one first.');
        await tx.staffChecklist.update({ where: { id }, data: { closedAt: closed ? new Date() : null } });
      }
      await this.record(tx, row, null, 'staff_checklist.updated', { ...(day === undefined ? {} : { day }), ...(closed === undefined ? {} : { closed, open: row.steps.filter((s) => !s.doneAt).length }) });
    });
    return this.get(me, id);
  }

  async addStep(me: Principal, id: string, { dueDate, assigneeId, title, detail = '' }: AddStaffStepDto): Promise<StaffChecklistDto> {
    await this.prisma.$transaction(async (tx) => {
      const row = await this.lock(tx, me, id);
      if (row.closedAt) throw closedError();
      if (row.steps.length >= MAX_STEPS) throw badRequest('CHECKLIST_FULL', `A checklist has at most ${MAX_STEPS} steps.`);
      await this.assertPerson(tx, me, row.userId, assigneeId);
      const step = await tx.staffStep.create({ data: { checklistId: id, title, detail, assigneeId, dueDate: new Date(dueDate) } });
      await this.tellNew(tx, me, row, [step]);
      await this.record(tx, row, null, 'staff_checklist.step_added', { title });
    });
    return this.get(me, id);
  }

  async removeStep(me: Principal, stepId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const { row, step } = await this.lockStep(tx, me, stepId);
      if (!(await this.manages(tx, me, row.id))) throw forbidden();
      await tx.staffStep.delete({ where: { id: stepId } });
      await this.record(tx, row, null, 'staff_checklist.step_removed', { title: step.title });
    });
  }

  /** The person a step was given to says that it is done. Who does it and when is up to those who look after the checklist. */
  async updateStep(me: Principal, stepId: string, { done, note, assigneeId, dueDate }: UpdateStaffStepDto): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const { row, step } = await this.lockStep(tx, me, stepId);
      const manages = await this.manages(tx, me, row.id);
      if (!manages && (assigneeId !== undefined || dueDate !== undefined)) throw forbidden();
      if (assigneeId !== undefined && assigneeId !== step.assigneeId) await this.assertPerson(tx, me, row.userId, assigneeId);
      const changed = done !== undefined && done !== (step.doneAt !== null);
      await tx.staffStep.update({
        where: { id: stepId },
        data: { note, assigneeId, dueDate: dueDate && new Date(dueDate), ...(changed ? { doneAt: done ? new Date() : null, doneById: done ? me.userId : null } : {}) },
      });
      if (assigneeId !== undefined && assigneeId !== step.assigneeId && !step.doneAt) await this.tellNew(tx, me, row, [{ assigneeId }]);
      if (changed) await this.record(tx, row, null, done ? 'staff_checklist.step_done' : 'staff_checklist.step_reopened', { title: step.title });
      if (changed && done && !(await tx.staffStep.count({ where: { checklistId: row.id, doneAt: null } }))) {
        await this.notifier.tell(tx, [row.ownerId], { topic: 'TASKS', by: me.userId, title: `Every step for ${nameOf(row)} is done`, link: `${LINK}/${row.id}` });
      }
    });
  }

  async getTemplate(me: Principal, q: StaffTemplateQuery): Promise<StaffTemplateDto> {
    const { path, canChange } = await this.company(this.prisma, me, q.organisationId);
    const { steps: found, from } = await this.template(this.prisma, path, q.kind);
    return { steps: found, from, canChange };
  }

  /** An empty list goes back to the one of the company above. Checklists that were started stay as they are. */
  async saveTemplate(me: Principal, { organisationId, kind, steps: list }: SaveStaffTemplateDto): Promise<StaffTemplateDto> {
    await this.prisma.$transaction(async (tx) => {
      const { canChange } = await this.company(tx, me, organisationId);
      if (!canChange) throw forbidden();
      for (const s of list) {
        if ((s.who === 'SOMEONE') !== Boolean(s.someoneId)) throw badRequest('INVALID_PERSON', `Choose a colleague for “${s.title}”.`);
      }
      const people = [...new Set(list.flatMap((s) => s.someoneId ?? []))];
      if ((await tx.user.count({ where: { AND: [{ id: { in: people }, status: 'ACTIVE' }, me.access.userWhere('employee.read')] } })) !== people.length) {
        throw badRequest('INVALID_PERSON', 'One of the colleagues was not found.');
      }
      await tx.staffTemplateStep.deleteMany({ where: { organisationId, kind } });
      await tx.staffTemplateStep.createMany({ data: list.map(({ someoneId = null, ...s }, position) => ({ ...s, someoneId, position, organisationId, kind })) });
      await this.audit.record(tx, { action: 'staff_checklist.template_saved', resourceType: 'organisation', resourceId: organisationId, organisationId, metadata: { kind, steps: list.length } });
    });
    return this.getTemplate(me, { organisationId, kind });
  }

  private async company(tx: Tx, me: Principal, id: string) {
    const org = await tx.organisation.findFirst({ where: { AND: [{ id }, me.access.organisationWhere('organisation.read')] }, select: { path: true } });
    if (!org) throw notFound('That company');
    return { path: org.path, canChange: me.access.can('employee.manage', { organisationId: id, organisationPath: org.path, departmentId: null, teamId: null }) };
  }

  /** Of the company itself, else of the nearest one above it. */
  private async template(tx: Tx, path: string, kind: StaffChecklistKind) {
    const above = path.split('/').filter(Boolean).reverse();
    const rows = await tx.staffTemplateStep.findMany({ where: { organisationId: { in: above }, kind }, orderBy: { position: 'asc' }, include: { organisation: { select: { name: true } } } });
    const nearest = above.find((id) => rows.some((r) => r.organisationId === id));
    const own = rows.filter((r) => r.organisationId === nearest);
    return {
      from: own[0]?.organisation.name ?? null,
      steps: own.length ? own.map(({ title, detail, who, someoneId, days }) => ({ title, detail, who, someoneId, days })) : DEFAULT_STEPS[kind].map((s) => ({ ...s, someoneId: null })),
    };
  }

  private async load(tx: Tx, me: Principal, id: string): Promise<Row> {
    const row = await tx.staffChecklist.findFirst({ where: { AND: [{ id }, looksAfter(me)] }, include });
    if (!row) throw notFound('That checklist');
    return row;
  }

  private async lock(tx: Tx, me: Principal, id: string): Promise<Row> {
    await tx.$queryRaw`SELECT 1 FROM "StaffChecklist" WHERE "id" = ${id}::uuid FOR UPDATE`;
    return this.load(tx, me, id);
  }

  private async lockStep(tx: Tx, me: Principal, stepId: string) {
    await tx.$queryRaw`SELECT 1 FROM "StaffChecklist" WHERE "id" = (SELECT "checklistId" FROM "StaffStep" WHERE "id" = ${stepId}::uuid) FOR UPDATE`;
    const row = await tx.staffChecklist.findFirst({
      where: { steps: { some: { id: stepId } }, OR: [looksAfter(me), { steps: { some: { id: stepId, assigneeId: me.userId } } }] },
      include,
    });
    const step = row?.steps.find((s) => s.id === stepId);
    if (!row || !step) throw notFound('That step');
    if (row.closedAt) throw closedError();
    return { row, step };
  }

  private async manages(tx: Tx, me: Principal, id: string) {
    return (await tx.staffChecklist.count({ where: { AND: [{ id }, looksAfter(me)] } })) > 0;
  }

  private async assertPerson(tx: Tx, me: Principal, aboutId: string, id: string) {
    if (id === aboutId || id === me.userId) return;
    if (!(await tx.user.count({ where: { AND: [{ id, status: 'ACTIVE' }, me.access.userWhere('employee.read')] } }))) throw badRequest('INVALID_PERSON', 'That person was not found.');
  }

  private async tellNew(tx: Tx, me: Principal, c: { id: string; kind: StaffChecklistKind; userId: string; user: Row['user'] }, list: { assigneeId: string }[]) {
    const joining = c.kind === 'JOINING';
    const [own, others] = [list.filter((s) => s.assigneeId === c.userId), list.filter((s) => s.assigneeId !== c.userId)];
    if (own.length) await this.notifier.tell(tx, [c.userId], { topic: 'TASKS', by: me.userId, title: joining ? 'Steps to settle in are waiting for you' : 'Steps before your last day are waiting for you', link: LINK });
    if (others.length) await this.notifier.tell(tx, others.map((s) => s.assigneeId), { topic: 'TASKS', by: me.userId, title: `${nameOf(c)} is ${joining ? 'joining' : 'leaving'}, and you have something to do`, link: LINK });
  }

  private async record(tx: Tx, c: { id: string; userId: string }, organisationId: string | null, action: string, metadata: Prisma.InputJsonObject) {
    const at = organisationId ?? (await tx.membership.findFirst({ where: { userId: c.userId, isPrimary: true }, select: { organisationId: true } }))?.organisationId;
    await this.audit.record(tx, { action, resourceType: 'user', resourceId: c.userId, organisationId: at, metadata: { ...metadata, checklistId: c.id } });
  }
}

const closedError = () => conflict('CHECKLIST_CLOSED', 'This checklist is finished. Open it again to change it.');
const notPast = (date: Date) => (date < today() ? today() : date);
const nameOf = (c: { user: Row['user'] }) => (c.user.profile ? `${c.user.profile.firstName} ${c.user.profile.lastName}` : 'Someone');

const toStep = (s: StepRow): StaffStepDto => ({
  id: s.id,
  title: s.title,
  detail: s.detail,
  assignee: toPersonRef(s.assignee),
  dueDate: s.dueDate,
  doneAt: s.doneAt,
  doneBy: toPersonRef(s.doneBy),
  note: s.note,
});
const toSummary = (c: Row): StaffChecklistSummaryDto => ({
  id: c.id,
  kind: c.kind,
  person: toPersonRef(c.user),
  day: c.day,
  owner: toPersonRef(c.owner),
  closedAt: c.closedAt,
  total: c.steps.length,
  done: c.steps.filter((s) => s.doneAt).length,
  overdue: c.closedAt ? 0 : c.steps.filter((s) => !s.doneAt && s.dueDate < today()).length,
});
const toDto = (c: Row): StaffChecklistDto => ({ ...toSummary(c), steps: c.steps.map(toStep) });

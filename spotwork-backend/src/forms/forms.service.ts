import { Injectable } from '@nestjs/common';
import type { Principal } from '../access/decorators.js';
import { AuditService } from '../audit/audit.service.js';
import { today } from '../common/company-day.js';
import { csv } from '../common/csv.js';
import { badRequest, conflict, forbidden, notFound } from '../common/errors.js';
import { personRefSelect, toPersonRef } from '../common/person.dto.js';
import type { PageQuery } from '../common/pagination.dto.js';
import type { Prisma } from '../generated/prisma/client.js';
import { NotifierService } from '../notifications/notifier.service.js';
import { ScopeService } from '../organisation/scope.service.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';
import { RequestsService, workplaces } from '../requests/requests.service.js';
import { FORM_TEMPLATES } from './form-templates.js';
import type { AnswerFormDto, AnsweredDto, ChangeFormStateDto, CreateFormDto, FormDto, FormPageDto, FormQuery, FormResponsePageDto, FormResultsDto, FormSummaryDto, FormTemplateListDto, UpdateFormDto } from './forms.dto.js';
import { type Answers, checkAnswers, checkQuestions, type Question, tally, written } from './questions.js';

/** Fewer answers than this could be traced to a person. */
export const ANONYMOUS_FROM = 5;
const LATEST = 100;
const MOST_RESPONSES = 20_000;

const include = {
  organisation: true,
  department: { select: { name: true } },
  owner: personRefSelect,
  readers: { include: { user: personRefSelect } },
  requestType: { select: { id: true, name: true } },
  _count: { select: { responses: true } },
} satisfies Prisma.FormInclude;
type Row = Prisma.FormGetPayload<{ include: typeof include }> & { receipts: unknown[] };

const questionsOf = (f: { questions: Prisma.JsonValue }) => f.questions as unknown as Question[];
const isOpen = (f: { state: string; closesOn: Date | null }) => f.state === 'OPEN' && (!f.closesOn || f.closesOn >= today());

@Injectable()
export class FormsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly scope: ScopeService,
    private readonly notifier: NotifierService,
    private readonly requests: RequestsService,
  ) {}

  async list(me: Principal, { view, search, page, pageSize }: FormQuery): Promise<FormPageDto> {
    const open: Prisma.FormWhereInput = { state: 'OPEN', OR: [{ closesOn: null }, { closesOn: { gte: today() } }] };
    const answers = this.readable(me);
    const views: Record<FormQuery['view'], Prisma.FormWhereInput> = {
      to_answer: { AND: [open, await this.audience(me)], receipts: { none: { userId: me.userId } } },
      managed: { OR: [answers, this.managed(me)] },
      all: { OR: [answers, this.managed(me), { AND: [open, await this.audience(me)] }] },
    };
    const where: Prisma.FormWhereInput = { AND: [views[view], search ? { title: { contains: search, mode: 'insensitive' } } : {}] };
    const [rows, total] = await Promise.all([
      this.prisma.form.findMany({ where, include: { ...include, receipts: { where: { userId: me.userId } } }, orderBy: { id: 'desc' }, skip: (page - 1) * pageSize, take: pageSize }),
      this.prisma.form.count({ where }),
    ]);
    const places = await workplaces(this.prisma, me.userId);
    const departments = await this.departments(me);
    return { items: rows.map((f) => this.toSummary(me, f, places, departments)), total, page, pageSize };
  }

  async templates(me: Principal): Promise<FormTemplateListDto> {
    const types = await this.prisma.requestType.findMany({
      where: { purpose: 'GENERAL', archivedAt: null, needsAmount: false, organisation: { OR: [me.access.organisationWhere('form.manage'), { id: { in: await workplaces(this.prisma, me.userId) } }] } },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    });
    return {
      items: FORM_TEMPLATES.map(({ key, title, intro, kind, questions }) => ({ key, title, intro, kind, questionCount: questions.length })),
      total: FORM_TEMPLATES.length,
      requestTypes: types,
    };
  }

  async get(me: Principal, id: string): Promise<FormDto> {
    const f = await this.find(this.prisma, me, id);
    const summary = this.toSummary(me, f, await workplaces(this.prisma, me.userId), await this.departments(me));
    const canEdit = this.mayManage(me, f);
    return {
      ...summary,
      intro: f.intro,
      organisationId: f.organisationId,
      departmentId: f.departmentId,
      owner: toPersonRef(f.owner),
      readers: f.readers.flatMap((r) => toPersonRef(r.user) ?? []),
      oncePerPerson: f.oncePerPerson,
      showResults: f.showResults,
      requestType: f.requestType,
      questions: questionsOf(f),
      canEdit,
      isOwner: f.ownerId === me.userId,
      canEditQuestions: canEdit && f._count.responses === 0,
      canSeeResults: summary.canSeeAnswers || (f.showResults && f.receipts.length > 0),
    };
  }

  async create(me: Principal, { template, ...dto }: CreateFormDto): Promise<FormDto> {
    const from = template ? FORM_TEMPLATES.find((t) => t.key === template) : undefined;
    if (template && !from) throw badRequest('INVALID_TEMPLATE', 'That template was not found.');
    const id = await this.prisma.$transaction(async (tx) => {
      const place = await this.scope.resolve(tx, dto);
      if (!me.access.can('form.manage', place)) throw forbidden();
      const form = await tx.form.create({
        data: {
          ...dto,
          ownerId: me.userId,
          intro: from?.intro ?? '',
          anonymous: from?.anonymous ?? false,
          showResults: dto.kind === 'POLL',
          // An incident can happen to the same person twice.
          oncePerPerson: dto.kind === 'SURVEY' || dto.kind === 'POLL',
          questions: (from?.questions ?? []) as unknown as Prisma.InputJsonArray,
        },
      });
      await this.record(tx, form, 'form.created');
      return form.id;
    });
    return this.get(me, id);
  }

  async copy(me: Principal, id: string): Promise<FormDto> {
    const copyId = await this.prisma.$transaction(async (tx) => {
      const f = await this.find(tx, me, id);
      const place = await this.scope.resolve(tx, f);
      if (!me.access.can('form.manage', place)) throw forbidden();
      const form = await tx.form.create({
        data: {
          title: `${f.title} (copy)`.slice(0, 160),
          intro: f.intro,
          kind: f.kind,
          organisationId: f.organisationId,
          departmentId: f.departmentId,
          ownerId: me.userId,
          anonymous: f.anonymous,
          oncePerPerson: f.oncePerPerson,
          showResults: f.showResults,
          requestTypeId: f.requestTypeId,
          questions: f.questions as Prisma.InputJsonArray,
        },
      });
      await this.record(tx, form, 'form.created');
      return form.id;
    });
    return this.get(me, copyId);
  }

  async update(me: Principal, id: string, { questions, closesOn, readerIds, ...dto }: UpdateFormDto): Promise<FormDto> {
    await this.prisma.$transaction(async (tx) => {
      const f = await this.lock(tx, me, id);
      // Whoever runs forms could otherwise let themselves read private answers.
      if (f.ownerId !== me.userId && (readerIds ?? dto.showResults ?? dto.requestTypeId) !== undefined) throw forbidden('Only the owner of a form decides who sees its answers.');
      if (questions) {
        if (f._count.responses) throw conflict('ALREADY_ANSWERED', 'People have answered these questions. Make a copy to ask something else.');
        checkQuestions(questions);
        if (f.state === 'OPEN' && !questions.length) throw badRequest('NO_QUESTIONS', 'An open form needs at least one question.');
      }
      const anonymous = dto.anonymous ?? f.anonymous;
      const requestTypeId = dto.requestTypeId === undefined ? f.requestTypeId : dto.requestTypeId;
      if (dto.anonymous !== undefined && dto.anonymous !== f.anonymous && f.openedAt) throw conflict('ALREADY_OPENED', 'Whether names are kept cannot change once a form has been open. Make a copy instead.');
      if (anonymous && requestTypeId) throw badRequest('NOT_ANONYMOUS', 'A form that becomes a request cannot be anonymous: someone has to be answered.');
      if (dto.requestTypeId && !(await this.templates(me)).requestTypes.some((t) => t.id === dto.requestTypeId)) throw badRequest('INVALID_TYPE', 'That kind of request cannot be used here.');
      if (readerIds) {
        const known = await tx.user.count({ where: { AND: [{ id: { in: readerIds }, status: 'ACTIVE' }, me.access.userWhere('employee.read')] } });
        if (known !== readerIds.length) throw badRequest('PERSON_UNAVAILABLE', 'One of those people has no active account.');
        await tx.formReader.deleteMany({ where: { formId: id } });
        await tx.formReader.createMany({ data: readerIds.map((userId) => ({ formId: id, userId })) });
      }
      const form = await tx.form.update({
        where: { id },
        data: { ...dto, ...(questions ? { questions: questions as unknown as Prisma.InputJsonArray } : {}), ...(closesOn === undefined ? {} : { closesOn: closesOn ? new Date(closesOn) : null }) },
      });
      await this.record(tx, form, 'form.updated', readerIds ? { readers: readerIds } : {});
    });
    return this.get(me, id);
  }

  async changeState(me: Principal, id: string, { state, tell }: ChangeFormStateDto): Promise<FormDto> {
    await this.prisma.$transaction(async (tx) => {
      const f = await this.lock(tx, me, id);
      if (state === 'OPEN') {
        if (!questionsOf(f).length) throw badRequest('NO_QUESTIONS', 'Add a question first.');
        if (f.closesOn && f.closesOn < today()) throw badRequest('INVALID_DATES', 'Its last day has passed. Change that first.');
      }
      if (f.state === state) return;
      const form = await tx.form.update({ where: { id }, data: { state, ...(state === 'OPEN' ? { openedAt: f.openedAt ?? new Date() } : {}) } });
      await this.record(tx, form, state === 'OPEN' ? 'form.opened' : 'form.closed');
      if (state === 'OPEN' && tell) {
        const people = await tx.membership.findMany({
          where: { organisation: { path: { startsWith: f.organisation.path } }, ...(f.departmentId ? { departmentId: f.departmentId } : {}), user: { status: 'ACTIVE' } },
          select: { userId: true },
        });
        await this.notifier.tell(tx, people.map((p) => p.userId), { topic: 'FORMS', by: me.userId, title: (who) => `${who} asks you to answer: ${f.title}`, detail: f.closesOn ? `Until ${format(f.closesOn)}` : '', link: `/forms/${id}` });
      }
    });
    return this.get(me, id);
  }

  /** Only while nobody has answered. After that it is closed, not deleted. */
  async remove(me: Principal, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const f = await this.lock(tx, me, id);
      if (f._count.responses) throw conflict('ALREADY_ANSWERED', 'It has answers. Close it instead.');
      await tx.form.delete({ where: { id } });
      await this.record(tx, f, 'form.deleted');
    });
  }

  /** Takes over a form whose owner has left. Written down, because it opens the answers. */
  async takeOver(me: Principal, id: string): Promise<FormDto> {
    await this.prisma.$transaction(async (tx) => {
      const f = await this.lock(tx, me, id);
      if (f.ownerId === me.userId) return;
      const owner = f.ownerId ? await tx.user.findUnique({ where: { id: f.ownerId }, select: { status: true } }) : null;
      if (owner && owner.status !== 'DEACTIVATED') throw conflict('HAS_OWNER', 'Its owner still works here. Ask them to let you read the answers.');
      await tx.form.update({ where: { id }, data: { ownerId: me.userId } });
      await this.record(tx, f, 'form.taken_over', { from: f.ownerId });
    });
    return this.get(me, id);
  }

  async answer(me: Principal, id: string, dto: AnswerFormDto): Promise<AnsweredDto> {
    return this.prisma.$transaction(async (tx) => {
      // Waits for a change of the questions, and closing waits for it.
      await tx.$queryRaw`SELECT 1 FROM "Form" WHERE "id" = ${id}::uuid FOR SHARE`;
      const f = await tx.form.findFirst({ where: { AND: [{ id }, await this.audience(me)] }, include: { requestType: { select: { id: true, archivedAt: true } } } });
      if (!f || f.state === 'DRAFT') throw notFound('That form');
      if (!isOpen(f)) throw conflict('FORM_CLOSED', 'This form is closed.');
      const questions = questionsOf(f);
      const answers = checkAnswers(questions, dto.answers);
      // Says that someone answered, never when or what.
      const receipt = await tx.formReceipt.createMany({ data: { formId: id, userId: me.userId }, skipDuplicates: true });
      if (f.oncePerPerson && !receipt.count) throw conflict('ALREADY_ANSWERED', 'You have answered this form already.');
      const requestId =
        f.requestType && !f.anonymous
          ? await this.requests.open(tx, me, { purpose: 'GENERAL', typeId: f.requestType.id, title: f.title, details: questions.flatMap((q) => (answers[q.id] === undefined ? [] : [`${q.label}\n${written(answers[q.id])}`])).join('\n\n').slice(0, 10_000) })
          : null;
      await tx.formResponse.create({ data: { formId: id, answers, requestId, ...(f.anonymous ? {} : { userId: me.userId, submittedAt: new Date() }) } });
      if (f.kind === 'INCIDENT') {
        const readers = await tx.formReader.findMany({ where: { formId: id }, select: { userId: true } });
        // Told without a name even when the form keeps it: what was reported is private.
        await this.notifier.tell(tx, [f.ownerId, ...readers.map((r) => r.userId)], { topic: 'FORMS', title: `An incident was reported: ${f.title}`, link: `/forms/${id}?view=answers` });
      }
      return { requestId };
    });
  }

  async results(me: Principal, id: string): Promise<FormResultsDto> {
    const f = await this.find(this.prisma, me, id);
    const reader = this.mayRead(me, f);
    if (!reader && !(f.showResults && f.receipts.length)) throw forbidden(f.showResults ? 'Answer it first to see what others said.' : undefined);
    const responses = f._count.responses;
    if (f.anonymous && responses < ANONYMOUS_FROM) return { responses, shownFrom: ANONYMOUS_FROM, questions: [] };
    const rows = await this.prisma.formResponse.findMany({ where: { formId: id }, select: { id: true, answers: true }, orderBy: f.anonymous ? { id: 'asc' } : { submittedAt: 'desc' }, take: MOST_RESPONSES });
    const all = rows.map((r) => r.answers as Answers);
    return {
      responses,
      shownFrom: null,
      questions: questionsOf(f).map((q) => ({
        questionId: q.id,
        ...tally(q, all),
        texts: reader && (q.type === 'TEXT' || q.type === 'LONG_TEXT' || q.type === 'DATE') ? all.flatMap((a) => (a[q.id] === undefined ? [] : [written(a[q.id])])).slice(0, LATEST) : [],
      })),
    };
  }

  async responses(me: Principal, id: string, { page, pageSize }: PageQuery): Promise<FormResponsePageDto> {
    const f = await this.answers(me, id);
    if (f.anonymous && f._count.responses < ANONYMOUS_FROM) return { items: [], total: 0, page, pageSize };
    const rows = await this.prisma.formResponse.findMany({ where: { formId: id }, include: { user: personRefSelect }, orderBy: f.anonymous ? { id: 'asc' } : [{ submittedAt: 'desc' }, { id: 'asc' }], skip: (page - 1) * pageSize, take: pageSize });
    return {
      items: rows.map((r) => ({ id: r.id, person: toPersonRef(r.user), submittedAt: r.submittedAt, requestId: r.requestId, answers: r.answers as Answers })),
      total: f._count.responses,
      page,
      pageSize,
    };
  }

  async export(me: Principal, id: string): Promise<string> {
    const f = await this.answers(me, id);
    if (f.anonymous && f._count.responses < ANONYMOUS_FROM) throw conflict('TOO_FEW', `An anonymous form can be exported once ${ANONYMOUS_FROM} people have answered.`);
    const questions = questionsOf(f);
    return this.prisma.$transaction(async (tx) => {
      const rows = await tx.formResponse.findMany({ where: { formId: id }, include: { user: personRefSelect }, orderBy: f.anonymous ? { id: 'asc' } : [{ submittedAt: 'asc' }, { id: 'asc' }], take: MOST_RESPONSES });
      await this.record(tx, f, 'form.exported', { rows: rows.length });
      const name = (p: ReturnType<typeof toPersonRef>) => (p ? `${p.firstName} ${p.lastName}` : 'A former colleague');
      return csv(
        [...(f.anonymous ? [] : ['Person', 'Answered at']), ...questions.map((q) => q.label)],
        rows.map((r) => {
          const a = r.answers as Answers;
          return [...(f.anonymous ? [] : [name(toPersonRef(r.user)), r.submittedAt?.toISOString()]), ...questions.map((q) => (typeof a[q.id] === 'number' ? (a[q.id] as number) : written(a[q.id])))];
        }),
      );
    });
  }

  // ---- who may do what

  /** Forms for people who work in the organisation or beneath it, and in the department if one is named. */
  private async audience(me: Principal): Promise<Prisma.FormWhereInput> {
    return { organisationId: { in: await workplaces(this.prisma, me.userId) }, OR: [{ departmentId: null }, { departmentId: { in: await this.departments(me) } }] };
  }
  private async departments(me: Principal): Promise<string[]> {
    const rows = await this.prisma.membership.findMany({ where: { userId: me.userId, departmentId: { not: null } }, select: { departmentId: true } });
    return rows.map((r) => r.departmentId!);
  }
  /** Answers can hold private matters, so no role opens them: only the owner and the readers they named. */
  private readonly readable = (me: Principal): Prisma.FormWhereInput => ({ OR: [{ ownerId: me.userId }, { readers: { some: { userId: me.userId } } }] });
  private readonly managed = (me: Principal): Prisma.FormWhereInput => ({ organisation: me.access.organisationWhere('form.manage') });
  private readonly mayRead = (me: Principal, f: { ownerId: string | null; readers: { userId: string }[] }) => f.ownerId === me.userId || f.readers.some((r) => r.userId === me.userId);
  private mayManage(me: Principal, f: { ownerId: string | null; organisationId: string; departmentId: string | null; organisation: { path: string } }) {
    return f.ownerId === me.userId || me.access.can('form.manage', { organisationId: f.organisationId, organisationPath: f.organisation.path, departmentId: f.departmentId, teamId: null });
  }

  private async find(tx: Tx, me: Principal, id: string): Promise<Row> {
    const f = await tx.form.findFirst({
      where: { AND: [{ id }, { OR: [this.readable(me), this.managed(me), { AND: [{ state: { not: 'DRAFT' } }, await this.audience(me)] }] }] },
      include: { ...include, receipts: { where: { userId: me.userId } } },
    });
    if (!f) throw notFound('That form');
    return f;
  }
  private async lock(tx: Tx, me: Principal, id: string) {
    await tx.$queryRaw`SELECT 1 FROM "Form" WHERE "id" = ${id}::uuid FOR UPDATE`;
    const f = await this.find(tx, me, id);
    if (!this.mayManage(me, f)) throw forbidden();
    return f;
  }
  private async answers(me: Principal, id: string) {
    const f = await this.find(this.prisma, me, id);
    if (!this.mayRead(me, f)) throw forbidden();
    return f;
  }

  private toSummary(me: Principal, f: Row, places: string[], departments: string[]): FormSummaryDto {
    const answered = f.receipts.length > 0;
    const forMe = places.includes(f.organisationId) && (!f.departmentId || departments.includes(f.departmentId));
    const canSeeAnswers = this.mayRead(me, f);
    return {
      id: f.id,
      title: f.title,
      kind: f.kind,
      state: f.state === 'OPEN' && !isOpen(f) ? 'CLOSED' : f.state,
      organisationName: f.organisation.name,
      departmentName: f.department?.name ?? null,
      anonymous: f.anonymous,
      closesOn: f.closesOn,
      answered,
      canAnswer: forMe && isOpen(f) && !(f.oncePerPerson && answered),
      canSeeAnswers,
      responses: canSeeAnswers || this.mayManage(me, f) ? f._count.responses : null,
    };
  }

  private async record(tx: Tx, f: { id: string; title: string; organisationId: string }, action: string, more: Prisma.InputJsonObject = {}) {
    await this.audit.record(tx, { action, resourceType: 'form', resourceId: f.id, organisationId: f.organisationId, metadata: { title: f.title, ...more } });
  }
}

const format = (day: Date) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(day);

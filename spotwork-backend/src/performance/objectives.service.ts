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
import { visibleProjects } from '../projects/project-access.js';
import { checkOwner, type GoalPlace, looksAfter, mayKeep, maySet, placeInclude, placeName, resolvePlace, visibleGoals } from './goal-access.js';
import type { CloseObjectiveDto, CreateCheckInDto, CreateObjectiveDto, GoalPlacesDto, KeyResultDto, KeyResultInputDto, ObjectiveDto, ObjectivePageDto, ObjectiveQuery, ObjectiveSummaryDto, RelatedObjectiveDto, UpdateObjectiveDto } from './objectives.dto.js';
import { elapsed, mean, paceOf, progressOf } from './progress.js';

const LONGEST = 3 * 366;
/** An objective contributes to another at most this many steps up. */
const DEEPEST = 6;

const include = {
  ...placeInclude,
  owner: personRefSelect,
  keyResults: { orderBy: { position: 'asc' }, include: { checkIns: { orderBy: { id: 'desc' }, take: 1, select: { createdAt: true } } } },
} satisfies Prisma.ObjectiveInclude;
type Row = Prisma.ObjectiveGetPayload<{ include: typeof include }>;

@Injectable()
export class ObjectivesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly scope: ScopeService,
    private readonly notifier: NotifierService,
  ) {}

  /** Where the caller may set goals. */
  async places(me: Principal): Promise<GoalPlacesDto> {
    const live = { archivedAt: null };
    const [organisations, departments, teams, people] = await Promise.all([
      this.prisma.organisation.findMany({ where: { AND: [live, me.access.organisationWhere('objective.manage')] }, orderBy: { path: 'asc' } }),
      this.prisma.department.findMany({ where: { AND: [live, { OR: [me.access.departmentWhere('objective.manage'), { headId: me.userId }] }] }, include: { organisation: true }, orderBy: { name: 'asc' } }),
      this.prisma.team.findMany({ where: { AND: [live, { OR: [me.access.teamWhere('objective.manage'), { leadId: me.userId }, { department: { headId: me.userId } }] }] }, include: { organisation: true }, orderBy: { name: 'asc' } }),
      this.prisma.user.findMany({ where: { status: 'ACTIVE', OR: [{ id: me.userId }, { profile: { managerId: me.userId } }] }, ...personRefSelect, orderBy: { profile: { firstName: 'asc' } } }),
    ]);
    const items: GoalPlacesDto['items'] = [
      ...people.flatMap((u) => (u.profile ? [{ level: 'PERSON' as const, personId: u.id, name: u.id === me.userId ? 'Me' : `${u.profile.firstName} ${u.profile.lastName}` }] : [])),
      ...teams.map((t) => ({ level: 'TEAM' as const, organisationId: t.organisationId, departmentId: t.departmentId, teamId: t.id, name: `${t.name}, ${t.organisation.name}` })),
      ...departments.map((d) => ({ level: 'DEPARTMENT' as const, organisationId: d.organisationId, departmentId: d.id, name: `${d.name}, ${d.organisation.name}` })),
      ...organisations.map((o) => ({ level: 'COMPANY' as const, organisationId: o.id, name: o.name })),
    ];
    return { items: [...items.filter((i) => i.name === 'Me'), ...items.filter((i) => i.name !== 'Me')], total: items.length };
  }

  async list(me: Principal, q: ObjectiveQuery): Promise<ObjectivePageDto> {
    const { state, search, organisationId, departmentId, personId, page, pageSize } = q;
    const where: Prisma.ObjectiveWhereInput = {
      AND: [
        await visibleGoals(this.prisma, me),
        viewOf(me, q.view),
        { closedAt: state === 'OPEN' ? null : { not: null } },
        organisationId ? { organisation: { path: { contains: `/${organisationId}/` } } } : {},
        departmentId ? { departmentId } : {},
        personId ? { personId } : {},
        search ? { title: { contains: search, mode: 'insensitive' } } : {},
      ],
    };
    const [rows, total] = await Promise.all([
      this.prisma.objective.findMany({ where, include, orderBy: [{ level: 'asc' }, { endDate: state === 'OPEN' ? 'asc' : 'desc' }, { id: 'asc' }], skip: (page - 1) * pageSize, take: pageSize }),
      this.prisma.objective.count({ where }),
    ]);
    return { items: await this.summaries(me, rows), total, page, pageSize };
  }

  /** Those of one person, for the page about them. The caller has checked that they may see it. */
  async ofPerson(me: Principal, personId: string): Promise<ObjectiveSummaryDto[]> {
    return this.summaries(me, await this.prisma.objective.findMany({ where: { personId, closedAt: null }, include, orderBy: { endDate: 'asc' }, take: 50 }));
  }

  async get(me: Principal, id: string): Promise<ObjectiveDto> {
    const visible = await visibleGoals(this.prisma, me);
    const o = await this.find(this.prisma, me, id);
    const [[summary], related, checkIns] = await Promise.all([
      this.summaries(me, [o]),
      this.prisma.objective.findMany({ where: { AND: [visible, { OR: [{ parentId: id }, ...(o.parentId ? [{ id: o.parentId }] : [])] }] }, include: placeInclude, orderBy: { id: 'asc' }, take: 100 }),
      this.prisma.checkIn.findMany({ where: { keyResult: { objectiveId: id } }, include: { author: personRefSelect }, orderBy: { id: 'desc' }, take: 100 }),
    ]);
    const parent = related.find((r) => r.id === o.parentId);
    return {
      ...summary!,
      why: o.why,
      closingNote: o.closingNote,
      closedAt: o.closedAt,
      parent: parent ? toRelated(parent) : null,
      children: related.filter((r) => r.parentId === id).map(toRelated),
      checkIns: checkIns.map((c) => ({ id: c.id, keyResultId: c.keyResultId, value: c.value.toNumber(), note: c.note, author: toPersonRef(c.author), createdAt: c.createdAt })),
      canEdit: maySet(me, o),
    };
  }

  async create(me: Principal, { keyResults, parentId, startDate, endDate, title, why, ...dto }: CreateObjectiveDto): Promise<ObjectiveDto> {
    const id = await this.prisma.$transaction(async (tx) => {
      const place = await resolvePlace(tx, me, this.scope, dto);
      const ownerId = dto.ownerId ?? (place.level === 'PERSON' ? place.personId! : me.userId);
      await checkOwner(tx, place, ownerId);
      if (parentId) await this.checkParent(tx, me, parentId);
      const o = await tx.objective.create({
        data: { ...place, ownerId, parentId, title, why, ...dates(startDate, endDate), keyResults: { create: await this.keyResults(tx, me, keyResults) } },
      });
      await this.record(tx, o, 'objective.created');
      await this.notifier.tell(tx, [ownerId], { topic: 'GOALS', by: me.userId, title: (who) => `${who} set you a goal: ${title}`, link: link(o.id) });
      return o.id;
    });
    return this.get(me, id);
  }

  async update(me: Principal, id: string, { keyResults, startDate, endDate, parentId, ...dto }: UpdateObjectiveDto): Promise<ObjectiveDto> {
    await this.prisma.$transaction(async (tx) => {
      const o = await this.lock(tx, me, id);
      if (!maySet(me, o)) throw forbidden();
      if (dto.ownerId && dto.ownerId !== o.ownerId) await checkOwner(tx, o, dto.ownerId);
      if (parentId && parentId !== o.parentId) await this.checkParent(tx, me, parentId, id);
      const changed = await tx.objective.update({
        where: { id },
        data: { ...dto, parentId, ...dates(startDate ?? iso(o.startDate), endDate ?? iso(o.endDate)) },
      });
      if (keyResults) await this.replace(tx, me, o, keyResults);
      await this.record(tx, changed, 'objective.updated');
      if (dto.ownerId !== o.ownerId) await this.notifier.tell(tx, [dto.ownerId ?? null], { topic: 'GOALS', by: me.userId, title: (who) => `${who} made you accountable for a goal: ${changed.title}`, link: link(id) });
    });
    return this.get(me, id);
  }

  async checkIn(me: Principal, id: string, { keyResultId, value, note }: CreateCheckInDto): Promise<ObjectiveDto> {
    await this.prisma.$transaction(async (tx) => {
      const o = await this.lock(tx, me, id);
      if (!mayKeep(me, o)) throw forbidden();
      const kr = o.keyResults.find((k) => k.id === keyResultId);
      if (!kr) throw notFound('That key result');
      if (kr.projectId) throw conflict('AUTOMATIC', 'This one follows the tasks of a project by itself.');
      await tx.keyResult.update({ where: { id: keyResultId }, data: { current: value } });
      await tx.checkIn.create({ data: { keyResultId, value, note, authorId: me.userId } });
      // For a personal goal the person and their manager keep each other informed.
      if (o.level === 'PERSON') await this.notifier.tell(tx, [o.personId, o.person?.profile?.managerId ?? null], { topic: 'GOALS', by: me.userId, title: (who) => `${who} updated a goal: ${o.title}`, link: link(id), key: `objective:${id}:${iso(today())}` });
    });
    return this.get(me, id);
  }

  async close(me: Principal, id: string, { outcome, note }: CloseObjectiveDto): Promise<ObjectiveDto> {
    await this.prisma.$transaction(async (tx) => {
      const o = await this.lock(tx, me, id);
      if (!mayKeep(me, o)) throw forbidden();
      // Whatever follows a project is kept as it is on this day.
      const now = await this.shares(tx, o.keyResults);
      for (const k of o.keyResults) if (k.projectId) await tx.keyResult.update({ where: { id: k.id }, data: { current: now.get(k.projectId) ?? 0 } });
      await tx.objective.update({ where: { id }, data: { outcome, closingNote: note ?? '', closedAt: new Date() } });
      await this.record(tx, o, 'objective.closed', { outcome });
    });
    return this.get(me, id);
  }

  async reopen(me: Principal, id: string): Promise<ObjectiveDto> {
    await this.prisma.$transaction(async (tx) => {
      const o = await this.find(tx, me, id);
      if (!maySet(me, o)) throw forbidden();
      await tx.objective.update({ where: { id }, data: { outcome: null, closedAt: null } });
      await this.record(tx, o, 'objective.reopened');
    });
    return this.get(me, id);
  }

  /** Only before anybody said how far it came. After that it is closed, so that the past stays readable. */
  async remove(me: Principal, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const o = await this.lock(tx, me, id);
      if (!maySet(me, o)) throw forbidden();
      if (await tx.checkIn.count({ where: { keyResult: { objectiveId: id } } })) throw conflict('HAS_HISTORY', 'It has updates already. Close it instead.');
      await tx.objective.delete({ where: { id } });
      await this.record(tx, o, 'objective.deleted');
    });
  }

  // ----

  private async find(tx: Tx, me: Principal, id: string): Promise<Row> {
    const o = await tx.objective.findFirst({ where: { AND: [{ id }, await visibleGoals(tx, me)] }, include });
    if (!o) throw notFound('That goal');
    return o;
  }

  private async lock(tx: Tx, me: Principal, id: string): Promise<Row> {
    await tx.$queryRaw`SELECT 1 FROM "Objective" WHERE "id" = ${id}::uuid FOR UPDATE`;
    const o = await this.find(tx, me, id);
    if (o.closedAt) throw conflict('CLOSED', 'This goal is closed. Open it again to change it.');
    return o;
  }

  private async keyResults(tx: Tx, me: Principal, inputs: KeyResultInputDto[]) {
    const wanted = [...new Set(inputs.flatMap((k) => k.projectId ?? []))];
    const known = wanted.length ? await tx.project.count({ where: { AND: [{ id: { in: wanted } }, visibleProjects(me)] } }) : 0;
    if (known !== wanted.length) throw badRequest('INVALID_PROJECT', 'That project was not found.');
    return inputs.map((k, position) => {
      const data = k.projectId ? { name: k.name, unit: '%', start: 0, target: 100, projectId: k.projectId } : { name: k.name, unit: k.unit, start: k.start, target: k.target, projectId: null };
      if (data.start === data.target) throw badRequest('INVALID_TARGET', 'The target must differ from where it starts.');
      return { ...data, position, current: data.start };
    });
  }

  private async replace(tx: Tx, me: Principal, o: Row, inputs: KeyResultInputDto[]) {
    const old = new Map(o.keyResults.map((k) => [k.id, k]));
    if (inputs.some((k) => k.id && !old.has(k.id))) throw notFound('That key result');
    const data = await this.keyResults(tx, me, inputs);
    await tx.keyResult.deleteMany({ where: { objectiveId: o.id, id: { notIn: inputs.flatMap((k) => k.id ?? []) } } });
    for (const [i, { current, ...k }] of data.entries()) {
      const id = inputs[i]!.id;
      const before = id ? old.get(id)! : null;
      // What was reached stays, unless it now counts something else altogether.
      if (before) await tx.keyResult.update({ where: { id: before.id }, data: before.projectId === k.projectId ? k : { ...k, current } });
      else await tx.keyResult.create({ data: { ...k, current, objectiveId: o.id } });
    }
  }

  private async checkParent(tx: Tx, me: Principal, parentId: string, childId?: string) {
    let next: string | null = parentId;
    for (let step = 0; next; step++) {
      if (next === childId || step >= DEEPEST) throw badRequest('INVALID_PARENT', 'Goals cannot contribute to each other in a circle, or in more than six steps.');
      const row: { parentId: string | null } | null = await tx.objective.findFirst({ where: step ? { id: next } : { AND: [{ id: next }, await visibleGoals(tx, me)] }, select: { parentId: true } });
      if (!row) throw badRequest('INVALID_PARENT', 'That goal was not found.');
      next = row.parentId;
    }
  }

  /** The finished share of projects' tasks, in percent. Cancelled ones do not count. */
  private async shares(tx: Tx, keyResults: { projectId: string | null }[]): Promise<Map<string, number>> {
    const ids = [...new Set(keyResults.flatMap((k) => k.projectId ?? []))];
    if (!ids.length) return new Map();
    const count = (where: Prisma.TaskWhereInput) => tx.task.groupBy({ by: ['projectId'], where: { projectId: { in: ids }, ...where }, _count: true });
    const [all, done] = await Promise.all([count({ status: { category: { not: 'CANCELLED' } } }), count({ status: { category: 'DONE' } })]);
    return new Map(all.map((a) => [a.projectId, Math.round(((done.find((d) => d.projectId === a.projectId)?._count ?? 0) / a._count) * 100)]));
  }

  private async summaries(me: Principal, rows: Row[]): Promise<ObjectiveSummaryDto[]> {
    const keyResults = rows.flatMap((o) => o.keyResults);
    const ids = keyResults.flatMap((k) => k.projectId ?? []);
    const [shares, projects] = await Promise.all([
      this.shares(this.prisma, rows.filter((o) => !o.closedAt).flatMap((o) => o.keyResults)),
      ids.length ? this.prisma.project.findMany({ where: { AND: [{ id: { in: ids } }, visibleProjects(me)] }, select: { id: true, name: true } }) : [],
    ]);
    const now = today();
    return rows.map((o) => {
      const results = o.keyResults.map((k): KeyResultDto => {
        const [start, target] = [k.start.toNumber(), k.target.toNumber()];
        const project = projects.find((p) => p.id === k.projectId);
        const current = k.projectId && !o.closedAt ? (shares.get(k.projectId) ?? 0) : k.current.toNumber();
        return {
          id: k.id,
          name: k.name,
          unit: k.unit,
          start,
          target,
          current,
          progress: progressOf(start, target, current),
          automatic: k.projectId !== null,
          projectId: project?.id ?? null,
          projectName: project?.name ?? null,
          lastCheckInAt: k.checkIns[0]?.createdAt ?? null,
        };
      });
      const progress = mean(results.map((r) => r.progress));
      return {
        id: o.id,
        level: o.level,
        placeName: placeName(o),
        title: o.title,
        owner: toPersonRef(o.owner),
        startDate: o.startDate,
        endDate: o.endDate,
        progress,
        pace: paceOf(progress, elapsed(o.startDate, o.endDate, now)),
        keyResults: results,
        outcome: o.outcome,
        canCheckIn: mayKeep(me, o) && !o.closedAt,
      };
    });
  }

  private async record(tx: Tx, o: { id: string; title: string; organisationId: string }, action: string, more: Prisma.InputJsonObject = {}) {
    await this.audit.record(tx, { action, resourceType: 'objective', resourceId: o.id, organisationId: o.organisationId, metadata: { title: o.title, ...more } });
  }
}

export const viewOf = (me: Principal, view: 'MINE' | 'COMPANY' | 'PEOPLE') =>
  ({
    MINE: { OR: [{ personId: me.userId }, { ownerId: me.userId, level: { not: 'PERSON' as const } }] },
    COMPANY: { level: { not: 'PERSON' as const } },
    PEOPLE: { level: 'PERSON' as const, person: looksAfter(me) },
  })[view];

const link = (id: string) => `/goals/${id}`;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const toRelated = (o: Prisma.ObjectiveGetPayload<{ include: typeof placeInclude }>): RelatedObjectiveDto => ({ id: o.id, title: o.title, placeName: placeName(o) });

function dates(start: string, end: string) {
  const [startDate, endDate] = [new Date(start), new Date(end)];
  if (endDate <= startDate || endDate > addDays(startDate, LONGEST)) throw badRequest('INVALID_DATES', 'The last day must come after the first, and at most three years later.');
  return { startDate, endDate };
}

export type { GoalPlace };

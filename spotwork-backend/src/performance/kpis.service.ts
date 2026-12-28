import { Injectable } from '@nestjs/common';
import type { Principal } from '../access/decorators.js';
import { type Coverage, type Figures, MeasureService } from '../analytics/measure.service.js';
import { type KpiMetric, metric } from '../analytics/metrics.js';
import { shiftStep, startOfStep, stepsIn } from '../analytics/periods.js';
import { AuditService } from '../audit/audit.service.js';
import { today } from '../common/company-day.js';
import { badRequest, conflict, forbidden, notFound } from '../common/errors.js';
import { personRefSelect, toPersonRef } from '../common/person.dto.js';
import type { KpiCadence, Prisma } from '../generated/prisma/client.js';
import { ScopeService } from '../organisation/scope.service.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';
import { checkOwner, type GoalPlace, mayKeep, maySet, placeInclude, placeName, resolvePlace, visibleGoals } from './goal-access.js';
import type { CreateKpiDto, KpiDto, KpiPageDto, KpiQuery, RecordKpiDto, UpdateKpiDto } from './objectives.dto.js';
import { viewOf } from './objectives.service.js';

const SHOWN = 12;
const step = (c: KpiCadence) => (c === 'WEEKLY' ? ('WEEK' as const) : ('MONTH' as const));
const firstShown = (c: KpiCadence) => shiftStep(startOfStep(today(), step(c)), step(c), 1 - SHOWN);
const iso = (d: Date) => d.toISOString().slice(0, 10);

const include = { ...placeInclude, owner: personRefSelect, values: { orderBy: { start: 'desc' }, take: SHOWN } } satisfies Prisma.KpiInclude;
type Row = Prisma.KpiGetPayload<{ include: typeof include }>;

@Injectable()
export class KpisService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly scope: ScopeService,
    private readonly measures: MeasureService,
  ) {}

  async list(me: Principal, { view, organisationId, departmentId, personId, search, page, pageSize }: KpiQuery): Promise<KpiPageDto> {
    const where: Prisma.KpiWhereInput = {
      AND: [
        { archivedAt: null },
        await visibleGoals(this.prisma, me),
        viewOf(me, view),
        organisationId ? { organisation: { path: { contains: `/${organisationId}/` } } } : {},
        departmentId ? { departmentId } : {},
        personId ? { personId } : {},
        search ? { name: { contains: search, mode: 'insensitive' } } : {},
      ],
    };
    const [rows, total] = await Promise.all([
      this.prisma.kpi.findMany({ where, include, orderBy: [{ level: 'asc' }, { name: 'asc' }, { id: 'asc' }], skip: (page - 1) * pageSize, take: pageSize }),
      this.prisma.kpi.count({ where }),
    ]);
    return { items: await Promise.all(rows.map((k) => this.toDto(me, k))), total, page, pageSize };
  }

  async create(me: Principal, { name, about, unit, cadence, target, lowerIsBetter, metric: source, ...dto }: CreateKpiDto): Promise<KpiDto> {
    return this.prisma.$transaction(async (tx) => {
      const place = await resolvePlace(tx, me, this.scope, dto);
      const ownerId = dto.ownerId ?? (place.level === 'PERSON' ? place.personId! : me.userId);
      await checkOwner(tx, place, ownerId);
      const k = await tx.kpi.create({ data: { ...place, ownerId, name, about, unit, cadence, target, lowerIsBetter, metric: source }, include });
      await this.record(tx, k, 'kpi.created', { target });
      return this.toDto(me, k);
    });
  }

  async update(me: Principal, id: string, dto: UpdateKpiDto): Promise<KpiDto> {
    return this.prisma.$transaction(async (tx) => {
      const k = await this.find(tx, me, id);
      if (!maySet(me, k)) throw forbidden();
      if (dto.ownerId && dto.ownerId !== k.ownerId) await checkOwner(tx, k, dto.ownerId);
      const changed = await tx.kpi.update({ where: { id }, data: dto, include });
      await this.record(tx, changed, 'kpi.updated', { target: changed.target.toNumber(), targetBefore: k.target.toNumber() });
      return this.toDto(me, changed);
    });
  }

  /** Its figures stay on record. */
  async archive(me: Principal, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const k = await this.find(tx, me, id);
      if (!maySet(me, k)) throw forbidden();
      await tx.kpi.update({ where: { id }, data: { archivedAt: new Date() } });
      await this.record(tx, k, 'kpi.archived');
    });
  }

  async enter(me: Principal, id: string, { day, value, note = '' }: RecordKpiDto): Promise<KpiDto> {
    return this.prisma.$transaction(async (tx) => {
      const k = await this.find(tx, me, id);
      if (!mayKeep(me, k)) throw forbidden();
      if (k.metric) throw conflict('AUTOMATIC', 'SpotWork works this one out by itself.');
      const start = startOfStep(new Date(day), step(k.cadence));
      if (start > today() || start < firstShown(k.cadence)) throw badRequest('INVALID_DATES', 'Figures can be entered for the current period and the eleven before it.');
      const data = { value, note, byId: me.userId };
      await tx.kpiValue.upsert({ where: { kpiId_start: { kpiId: id, start } }, create: { ...data, kpiId: id, start }, update: data });
      return this.toDto(me, await tx.kpi.findUniqueOrThrow({ where: { id }, include }));
    });
  }

  private async find(tx: Tx, me: Principal, id: string): Promise<Row> {
    const k = await tx.kpi.findFirst({ where: { AND: [{ id, archivedAt: null }, await visibleGoals(tx, me)] }, include });
    if (!k) throw notFound('That KPI');
    return k;
  }

  private async toDto(me: Principal, k: Row): Promise<KpiDto> {
    const by = step(k.cadence);
    const from = firstShown(k.cadence);
    const figures: Figures = k.metric
      ? await this.measures.measure(k.metric as KpiMetric, by, await this.coverage(k, metric(k.metric as KpiMetric).needs === null), from, today())
      : new Map(k.values.map((v) => [iso(v.start), v.value.toNumber()]));
    // Nothing finished in a week is a figure. A share or a duration of nothing is not.
    const missing = k.metric === 'TASKS_FINISHED' ? 0 : null;
    const values = stepsIn(by, from, today()).map((start) => ({
      start,
      value: figures.get(iso(start)) ?? missing,
      note: k.values.find((v) => v.start.getTime() === start.getTime())?.note ?? '',
    }));
    const target = k.target.toNumber();
    // The current week or month is not over, so it is not judged yet.
    const last = values.at(-2)!.value;
    return {
      id: k.id,
      level: k.level,
      placeName: placeName(k),
      name: k.name,
      about: k.about,
      unit: k.unit,
      owner: toPersonRef(k.owner),
      cadence: k.cadence,
      target,
      lowerIsBetter: k.lowerIsBetter,
      metric: k.metric as KpiMetric | null,
      values,
      met: last === null ? null : k.lowerIsBetter ? last <= target : last >= target,
      canEdit: maySet(me, k),
      canRecord: !k.metric && mayKeep(me, k),
    };
  }

  /** A KPI shows the figure of its place, to everyone who may see that KPI, whatever else they may open. */
  private async coverage({ level, organisationId, departmentId, teamId, personId }: GoalPlace, aboutTasks: boolean): Promise<Coverage> {
    const { path } = await this.prisma.organisation.findUniqueOrThrow({ where: { id: organisationId }, select: { path: true } });
    const beneath = { path: { startsWith: path } };
    const people = level === 'PERSON' ? { id: personId! } : { memberships: { some: { isPrimary: true, organisation: beneath, departmentId: departmentId ?? undefined, teamId: teamId ?? undefined } } };
    const [projects, users] = await Promise.all([
      // A person or team may do work for any part of the group.
      this.prisma.project.findMany({ where: { archivedAt: null, ...(level === 'COMPANY' || level === 'DEPARTMENT' ? { organisation: beneath, departmentId: departmentId ?? undefined } : {}) }, select: { id: true } }),
      this.prisma.user.findMany({ where: people, select: { id: true } }),
    ]);
    // The tasks of a company or department are those of its projects, whoever does them.
    const everyone = aboutTasks && (level === 'COMPANY' || level === 'DEPARTMENT');
    return { projectIds: projects.map((p) => p.id), userIds: everyone ? null : users.map((u) => u.id) };
  }

  private async record(tx: Tx, k: { id: string; name: string; organisationId: string }, action: string, more: Prisma.InputJsonObject = {}) {
    await this.audit.record(tx, { action, resourceType: 'kpi', resourceId: k.id, organisationId: k.organisationId, metadata: { name: k.name, ...more } });
  }
}

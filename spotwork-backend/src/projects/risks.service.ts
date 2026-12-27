import { Injectable } from '@nestjs/common';
import type { Principal } from '../access/decorators.js';
import { today } from '../common/company-day.js';
import { badRequest, notFound } from '../common/errors.js';
import { personRefSelect, toPersonRef } from '../common/person.dto.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';
import { PlanChange } from './plan-change.js';
import { visibleProjects } from './project-access.js';
import { toDate } from './projects.service.js';
import { riskLevel, riskScore, scoreOf } from './risk-rules.js';
import type { CreateRiskDto, RiskDto, RiskPageDto, RiskQuery, UpdateRiskDto } from './risks.dto.js';

const include = {
  project: { select: { id: true, key: true, name: true, organisation: { select: { colour: true } } } },
  owner: personRefSelect,
  raisedBy: personRefSelect,
} satisfies Prisma.RiskInclude;

/** Anyone working on a project may raise and update its risks. Only managers delete them. */
@Injectable()
export class RisksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly plan: PlanChange,
  ) {}

  async list(me: Principal, q: RiskQuery): Promise<RiskPageDto> {
    const where: Prisma.RiskWhereInput = {
      project: { AND: [visibleProjects(me), q.projectId ? { id: q.projectId } : { archivedAt: null }, { organisationId: q.organisationId }] },
      state: q.state,
      score: q.level && scoreOf(q.level),
      title: q.search?.trim() ? { contains: q.search.trim(), mode: 'insensitive' } : undefined,
    };
    const [total, rows] = await Promise.all([
      this.prisma.risk.count({ where }),
      this.prisma.risk.findMany({
        where,
        include,
        orderBy: [{ state: 'asc' }, { score: 'desc' }, { id: 'desc' }],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
    ]);
    return { items: rows.map(toRisk), total, page: q.page, pageSize: q.pageSize };
  }

  async create(me: Principal, projectId: string, { reviewDate, ...dto }: CreateRiskDto): Promise<RiskDto> {
    let id = '';
    await this.plan.run(me, projectId, 'project.risk_raised', async (tx) => {
      if (dto.ownerId) await this.assertOwner(tx, projectId, dto.ownerId);
      const risk = await tx.risk.create({
        data: { ...dto, projectId, raisedById: me.userId, score: riskScore(dto.likelihood, dto.impact), reviewDate: toDate(reviewDate) },
      });
      id = risk.id;
      return { title: dto.title, level: riskLevel(risk.score) };
    }, 'contribute');
    return this.read(id);
  }

  async update(me: Principal, projectId: string, id: string, { reviewDate, ...dto }: UpdateRiskDto): Promise<RiskDto> {
    await this.plan.run(me, projectId, 'project.risk_updated', async (tx) => {
      const found = await tx.risk.findFirst({ where: { id, projectId } });
      if (!found) throw notFound('That risk');
      if (dto.ownerId && dto.ownerId !== found.ownerId) await this.assertOwner(tx, projectId, dto.ownerId);
      const { state = found.state } = dto;
      await tx.risk.update({
        where: { id },
        data: {
          ...dto,
          score: riskScore(dto.likelihood ?? found.likelihood, dto.impact ?? found.impact),
          reviewDate: reviewDate === undefined ? undefined : toDate(reviewDate),
          closedAt: state === 'OPEN' ? null : (found.closedAt ?? new Date()),
        },
      });
      const { effect, response, ...changes } = dto;
      return {
        title: found.title,
        changes: {
          ...changes,
          ...(reviewDate === undefined ? {} : { reviewDate }),
          ...(effect === undefined || effect === found.effect ? {} : { effect: 'changed' }),
          ...(response === undefined || response === found.response ? {} : { response: 'changed' }),
        },
      };
    }, 'contribute');
    return this.read(id);
  }

  async remove(me: Principal, projectId: string, id: string): Promise<void> {
    await this.plan.run(me, projectId, 'project.risk_deleted', async (tx) => {
      const found = await tx.risk.findFirst({ where: { id, projectId } });
      if (!found) throw notFound('That risk');
      await tx.risk.delete({ where: { id } });
      return { title: found.title };
    });
  }

  /** Only after a change that already checked the caller. */
  private async read(id: string): Promise<RiskDto> {
    return toRisk(await this.prisma.risk.findUniqueOrThrow({ where: { id }, include }));
  }

  private async assertOwner(tx: Tx, projectId: string, userId: string) {
    if (!(await tx.projectMember.count({ where: { projectId, userId, role: { not: 'VIEWER' } } }))) {
      throw badRequest('NOT_A_MEMBER', 'Risks can only be given to managers and members of the project.');
    }
  }
}

function toRisk(r: Prisma.RiskGetPayload<{ include: typeof include }>): RiskDto {
  const { id, key, name, organisation } = r.project;
  return {
    id: r.id,
    project: { id, key, name, colour: organisation.colour },
    title: r.title,
    effect: r.effect,
    response: r.response,
    likelihood: r.likelihood,
    impact: r.impact,
    level: riskLevel(r.score),
    state: r.state,
    owner: toPersonRef(r.owner),
    raisedBy: toPersonRef(r.raisedBy),
    reviewDate: r.reviewDate,
    reviewOverdue: r.state === 'OPEN' && r.reviewDate !== null && r.reviewDate < today(),
    createdAt: r.createdAt,
    closedAt: r.closedAt,
  };
}

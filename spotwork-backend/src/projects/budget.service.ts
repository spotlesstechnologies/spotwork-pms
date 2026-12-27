import { Injectable } from '@nestjs/common';
import type { Principal } from '../access/decorators.js';
import { today } from '../common/company-day.js';
import { badRequest, conflict, forbidden, notFound } from '../common/errors.js';
import type { PageQuery } from '../common/pagination.dto.js';
import { personRefSelect, toPersonRef } from '../common/person.dto.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';
import type { BudgetDto, CostPageDto, CreateCostDto, SetBudgetDto, UpdateCostDto } from './budget.dto.js';
import { PlanChange } from './plan-change.js';
import { rightsInclude, rightsOn, visibleProjects } from './project-access.js';

/** Money is seen, not only changed, by a project's managers alone. */
@Injectable()
export class BudgetService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly plan: PlanChange,
  ) {}

  async get(me: Principal, projectId: string): Promise<BudgetDto> {
    await this.assertManager(me, projectId);
    const [budget, groups] = await Promise.all([
      this.prisma.projectBudget.findUnique({ where: { projectId } }),
      this.prisma.projectCost.groupBy({ by: ['category'], where: { projectId }, _sum: { amount: true }, _count: true, orderBy: { _sum: { amount: 'desc' } } }),
    ]);
    // Added as decimals, so that no kobo is lost to rounding.
    const spent = groups.reduce((sum, g) => sum.plus(g._sum.amount ?? 0), new Prisma.Decimal(0));
    return {
      currency: budget?.currency ?? null,
      amount: budget?.amount.toNumber() ?? null,
      spent: spent.toNumber(),
      remaining: budget?.amount.minus(spent).toNumber() ?? null,
      costCount: groups.reduce((n, g) => n + g._count, 0),
      byCategory: groups.map((g) => ({ category: g.category, amount: g._sum.amount?.toNumber() ?? 0 })),
    };
  }

  async set(me: Principal, projectId: string, dto: SetBudgetDto): Promise<void> {
    await this.plan.run(me, projectId, 'project.budget_set', async (tx) => {
      const found = await tx.projectBudget.findUnique({ where: { projectId }, include: { _count: { select: { costs: true } } } });
      if (found && found.currency !== dto.currency && found._count.costs) {
        throw conflict('CURRENCY_FIXED', `Costs are already recorded in ${found.currency}, so the budget has to stay in it.`);
      }
      await tx.projectBudget.upsert({ where: { projectId }, create: { ...dto, projectId }, update: dto });
      return { ...dto, ...(found ? { from: { currency: found.currency, amount: found.amount.toNumber() } } : {}) };
    });
  }

  async costs(me: Principal, projectId: string, { page, pageSize, search }: PageQuery): Promise<CostPageDto> {
    await this.assertManager(me, projectId);
    const where: Prisma.ProjectCostWhereInput = { projectId, description: search?.trim() ? { contains: search.trim(), mode: 'insensitive' } : undefined };
    const [total, rows] = await Promise.all([
      this.prisma.projectCost.count({ where }),
      this.prisma.projectCost.findMany({
        where,
        include: { recordedBy: personRefSelect },
        orderBy: [{ spentOn: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);
    return {
      items: rows.map(({ id, category, description, amount, spentOn, recordedBy }) => ({
        id,
        category,
        description,
        amount: amount.toNumber(),
        spentOn,
        recordedBy: toPersonRef(recordedBy),
      })),
      total,
      page,
      pageSize,
    };
  }

  async addCost(me: Principal, projectId: string, dto: CreateCostDto): Promise<void> {
    await this.plan.run(me, projectId, 'project.cost_added', async (tx) => {
      if (!(await tx.projectBudget.count({ where: { projectId } }))) throw conflict('NO_BUDGET', 'Set a budget before recording costs.');
      await tx.projectCost.create({ data: { ...dto, projectId, spentOn: pastDay(dto.spentOn), recordedById: me.userId } });
      return { ...dto };
    });
  }

  async updateCost(me: Principal, projectId: string, id: string, dto: UpdateCostDto): Promise<void> {
    await this.plan.run(me, projectId, 'project.cost_updated', async (tx) => {
      const found = await this.cost(tx, projectId, id);
      await tx.projectCost.update({ where: { id }, data: { ...dto, spentOn: dto.spentOn && pastDay(dto.spentOn) } });
      return { description: found.description, from: found.amount.toNumber(), changes: { ...dto } };
    });
  }

  async removeCost(me: Principal, projectId: string, id: string): Promise<void> {
    await this.plan.run(me, projectId, 'project.cost_deleted', async (tx) => {
      const found = await this.cost(tx, projectId, id);
      await tx.projectCost.delete({ where: { id } });
      return { description: found.description, amount: found.amount.toNumber() };
    });
  }

  private async cost(tx: Tx, projectId: string, id: string) {
    const found = await tx.projectCost.findFirst({ where: { id, projectId } });
    if (!found) throw notFound('That cost');
    return found;
  }

  private async assertManager(me: Principal, id: string) {
    const project = await this.prisma.project.findFirst({ where: { AND: [{ id }, visibleProjects(me)] }, include: rightsInclude(me) });
    if (!project) throw notFound('That project');
    if (!rightsOn(me, project).canManage) throw forbidden();
  }
}

function pastDay(day: string): Date {
  const date = new Date(day);
  if (date > today()) throw badRequest('FUTURE_COST', 'Record a cost on the day it was spent, not before.');
  return date;
}

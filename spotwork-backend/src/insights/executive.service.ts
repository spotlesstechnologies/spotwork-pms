import { Injectable } from '@nestjs/common';
import type { Principal } from '../access/decorators.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { ExecutiveOverviewDto } from './executive.dto.js';

const headcount = {
  distinct: ['userId'],
  where: { user: { status: { not: 'DEACTIVATED' } } },
  select: { userId: true },
} satisfies Prisma.MembershipFindManyArgs;

@Injectable()
export class ExecutiveService {
  constructor(private readonly prisma: PrismaService) {}

  async overview(me: Principal): Promise<ExecutiveOverviewDto> {
    const all = me.access.userWhere('executive.view');
    const current: Prisma.UserWhereInput = { AND: [all, { status: { not: 'DEACTIVATED' } }] };
    const profile = { user: current };
    const monthAgo = new Date(Date.now() - 30 * 86_400_000);

    const [status, employment, workMode, organisations, departments, joined, withoutManager, withoutDepartment] =
      await Promise.all([
        this.prisma.user.groupBy({ by: ['status'], where: all, _count: true }),
        this.prisma.employeeProfile.groupBy({ by: ['employmentType'], where: profile, _count: true }),
        this.prisma.employeeProfile.groupBy({ by: ['workMode'], where: profile, _count: true }),
        this.prisma.organisation.findMany({
          where: { AND: [me.access.organisationWhere('executive.view'), { archivedAt: null }] },
          include: { memberships: headcount, _count: { select: { departments: { where: { archivedAt: null } } } } },
        }),
        this.prisma.department.findMany({
          where: { AND: [me.access.departmentWhere('executive.view'), { archivedAt: null }] },
          include: { memberships: headcount, organisation: { select: { name: true } } },
        }),
        this.prisma.employeeProfile.count({ where: { ...profile, startDate: { gte: monthAgo, lte: new Date() } } }),
        this.prisma.employeeProfile.count({ where: { ...profile, managerId: null } }),
        this.prisma.user.count({ where: { AND: [current, { memberships: { none: { departmentId: { not: null } } } }] } }),
      ]);

    return {
      people: status.reduce((sum, s) => (s.status === 'DEACTIVATED' ? sum : sum + s._count), 0),
      byStatus: status.map((s) => ({ status: s.status, count: s._count })),
      byEmployment: employment.map((e) => ({ type: e.employmentType, count: e._count })),
      byWorkMode: workMode.map((w) => ({ mode: w.workMode, count: w._count })),
      byOrganisation: organisations
        .map((o) => ({
          id: o.id,
          name: o.name,
          colour: o.colour,
          people: o.memberships.length,
          departments: o._count.departments,
        }))
        .sort((a, b) => b.people - a.people || a.name.localeCompare(b.name)),
      byDepartment: departments
        .map((d) => ({
          id: d.id,
          name: d.name,
          organisationName: d.organisation.name,
          people: d.memberships.length,
          hasHead: d.headId !== null,
        }))
        .sort((a, b) => b.people - a.people || a.name.localeCompare(b.name)),
      joinedLast30Days: joined,
      withoutManager,
      withoutDepartment,
    };
  }
}

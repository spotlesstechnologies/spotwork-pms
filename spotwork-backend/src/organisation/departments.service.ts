import { Injectable } from '@nestjs/common';
import type { Principal } from '../access/decorators.js';
import { AuditService } from '../audit/audit.service.js';
import { conflict, forbidden, notFound } from '../common/errors.js';
import { personRefSelect, toPersonRef } from '../common/person.dto.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateDepartmentDto, DepartmentDto, DepartmentQuery, UpdateDepartmentDto } from './organisation.dto.js';
import { archiveChange } from './organisations.service.js';
import { ScopeService } from './scope.service.js';

const include = {
  organisation: true,
  head: personRefSelect,
  _count: { select: { teams: { where: { archivedAt: null } }, projects: { where: { archivedAt: null } } } },
  memberships: { distinct: ['userId'], select: { userId: true } },
} satisfies Prisma.DepartmentInclude;
type Row = Prisma.DepartmentGetPayload<{ include: typeof include }>;

const scopeOf = (d: Row) => ({
  organisationId: d.organisationId,
  organisationPath: d.organisation.path,
  departmentId: d.id,
});

@Injectable()
export class DepartmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scopes: ScopeService,
    private readonly audit: AuditService,
  ) {}

  async list(me: Principal, query: DepartmentQuery): Promise<DepartmentDto[]> {
    const rows = await this.prisma.department.findMany({
      where: { AND: [me.access.departmentWhere('department.read'), { organisationId: query.organisationId }] },
      include,
      orderBy: [{ organisation: { name: 'asc' } }, { name: 'asc' }],
    });
    return rows.map((d) => toDto(me, d));
  }

  async create(me: Principal, dto: CreateDepartmentDto): Promise<DepartmentDto> {
    return this.prisma.$transaction(async (tx) => {
      const scope = await this.scopes.resolve(tx, dto);
      if (!me.access.can('department.manage', scope)) throw forbidden();
      if (dto.headId) await this.scopes.assertWorksIn(tx, dto.headId, dto.organisationId);
      const row = await tx.department.create({ data: dto, include });
      await this.audit.record(tx, {
        action: 'department.created',
        resourceType: 'department',
        resourceId: row.id,
        organisationId: row.organisationId,
        metadata: { name: row.name },
      });
      return toDto(me, row);
    });
  }

  async update(me: Principal, id: string, dto: UpdateDepartmentDto): Promise<DepartmentDto> {
    const { archived, ...data } = dto;
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.department.findFirst({
        where: { AND: [{ id }, me.access.departmentWhere('department.read')] },
        include,
      });
      if (!current) throw notFound('That department');
      if (!me.access.can('department.manage', scopeOf(current))) throw forbidden();
      if (dto.headId) await this.scopes.assertWorksIn(tx, dto.headId, current.organisationId);
      if (archived && (current._count.teams > 0 || current._count.projects > 0 || current.memberships.length > 0)) {
        throw conflict('IN_USE', 'Move its people and archive its teams and projects before archiving the department.');
      }
      const row = await tx.department.update({
        where: { id },
        data: { ...data, ...archiveChange(current, archived) },
        include,
      });
      await this.audit.record(tx, {
        action: 'department.updated',
        resourceType: 'department',
        resourceId: id,
        organisationId: row.organisationId,
        metadata: { changes: { ...dto } },
      });
      return toDto(me, row);
    });
  }
}

function toDto(me: Principal, d: Row): DepartmentDto {
  return {
    id: d.id,
    name: d.name,
    description: d.description,
    organisationId: d.organisationId,
    organisationName: d.organisation.name,
    head: toPersonRef(d.head),
    archived: d.archivedAt !== null,
    teamCount: d._count.teams,
    peopleCount: d.memberships.length,
    canManage: me.access.can('department.manage', scopeOf(d)),
    canManageTeams: me.access.can('team.manage', scopeOf(d)),
    canCreateProjects: me.access.can('project.create', scopeOf(d)),
  };
}

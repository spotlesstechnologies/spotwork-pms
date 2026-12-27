import { Injectable } from '@nestjs/common';
import type { Principal } from '../access/decorators.js';
import { AuditService } from '../audit/audit.service.js';
import { badRequest, conflict, forbidden, notFound } from '../common/errors.js';
import { personRefSelect, toPersonRef } from '../common/person.dto.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateTeamDto, TeamDto, TeamQuery, UpdateTeamDto } from './organisation.dto.js';
import { archiveChange } from './organisations.service.js';
import { ScopeService } from './scope.service.js';

const include = {
  organisation: true,
  department: true,
  lead: personRefSelect,
  memberships: { distinct: ['userId'], select: { userId: true } },
} satisfies Prisma.TeamInclude;
type Row = Prisma.TeamGetPayload<{ include: typeof include }>;

const scopeOf = (t: Row) => ({
  organisationId: t.organisationId,
  organisationPath: t.organisation.path,
  departmentId: t.departmentId,
  teamId: t.id,
});

@Injectable()
export class TeamsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scopes: ScopeService,
    private readonly audit: AuditService,
  ) {}

  async list(me: Principal, query: TeamQuery): Promise<TeamDto[]> {
    const rows = await this.prisma.team.findMany({
      where: {
        AND: [
          me.access.teamWhere('team.read'),
          { organisationId: query.organisationId, departmentId: query.departmentId },
        ],
      },
      include,
      orderBy: [{ department: { name: 'asc' } }, { name: 'asc' }],
    });
    return rows.map((t) => toDto(me, t));
  }

  async create(me: Principal, dto: CreateTeamDto): Promise<TeamDto> {
    return this.prisma.$transaction(async (tx) => {
      const department = await tx.department.findFirst({
        where: { AND: [{ id: dto.departmentId }, me.access.departmentWhere('department.read')] },
      });
      if (!department) throw badRequest('INVALID_PLACE', 'That department was not found.');
      const { organisationId } = department;
      const scope = await this.scopes.resolve(tx, { organisationId, departmentId: department.id });
      if (!me.access.can('team.manage', scope)) throw forbidden();
      if (dto.leadId) await this.scopes.assertWorksIn(tx, dto.leadId, organisationId);
      const row = await tx.team.create({ data: { ...dto, organisationId }, include });
      await this.audit.record(tx, {
        action: 'team.created',
        resourceType: 'team',
        resourceId: row.id,
        organisationId,
        metadata: { name: row.name, department: department.name },
      });
      return toDto(me, row);
    });
  }

  async update(me: Principal, id: string, dto: UpdateTeamDto): Promise<TeamDto> {
    const { archived, ...data } = dto;
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.team.findFirst({
        where: { AND: [{ id }, me.access.teamWhere('team.read')] },
        include,
      });
      if (!current) throw notFound('That team');
      if (!me.access.can('team.manage', scopeOf(current))) throw forbidden();
      if (dto.leadId) await this.scopes.assertWorksIn(tx, dto.leadId, current.organisationId);
      if (archived && current.memberships.length > 0) {
        throw conflict('IN_USE', 'Move its people before archiving the team.');
      }
      if (archived === false && current.department.archivedAt) {
        throw conflict('PARENT_ARCHIVED', 'Restore the department first.');
      }
      const row = await tx.team.update({
        where: { id },
        data: { ...data, ...archiveChange(current, archived) },
        include,
      });
      await this.audit.record(tx, {
        action: 'team.updated',
        resourceType: 'team',
        resourceId: id,
        organisationId: row.organisationId,
        metadata: { changes: { ...dto } },
      });
      return toDto(me, row);
    });
  }
}

function toDto(me: Principal, t: Row): TeamDto {
  return {
    id: t.id,
    name: t.name,
    organisationId: t.organisationId,
    organisationName: t.organisation.name,
    departmentId: t.departmentId,
    departmentName: t.department.name,
    lead: toPersonRef(t.lead),
    archived: t.archivedAt !== null,
    peopleCount: t.memberships.length,
    canManage: me.access.can('team.manage', scopeOf(t)),
  };
}

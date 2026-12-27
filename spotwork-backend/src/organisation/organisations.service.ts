import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Principal } from '../access/decorators.js';
import { AuditService } from '../audit/audit.service.js';
import { conflict, forbidden, notFound } from '../common/errors.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateOrganisationDto, OrganisationDto, UpdateOrganisationDto } from './organisation.dto.js';
import { ScopeService } from './scope.service.js';

const include = {
  _count: { select: { departments: { where: { archivedAt: null } } } },
  memberships: { distinct: ['userId'], select: { userId: true } },
} satisfies Prisma.OrganisationInclude;
type Row = Prisma.OrganisationGetPayload<{ include: typeof include }>;

const scopeOf = (o: { id: string; path: string }) => ({ organisationId: o.id, organisationPath: o.path });

@Injectable()
export class OrganisationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scopes: ScopeService,
    private readonly audit: AuditService,
  ) {}

  async list(me: Principal): Promise<OrganisationDto[]> {
    const rows = await this.prisma.organisation.findMany({
      where: me.access.organisationWhere('organisation.read'),
      include,
      orderBy: { name: 'asc' },
    });
    const depth = (o: Row) => o.path.split('/').length;
    return rows.sort((a, b) => depth(a) - depth(b)).map((o) => this.toDto(me, o));
  }

  async create(me: Principal, dto: CreateOrganisationDto): Promise<OrganisationDto> {
    const { parentId, ...data } = dto;
    const id = randomUUID();
    await this.prisma.$transaction(async (tx) => {
      const parent = await this.scopes.resolve(tx, { organisationId: parentId });
      // A new child inherits subtree grants, so the caller needs the subtree.
      if (!me.access.can('organisation.manage', { ...parent, descendants: true })) throw forbidden();
      await tx.organisation.create({ data: { ...data, id, parentId, path: `${parent.organisationPath}${id}/` } });
      await this.audit.record(tx, {
        action: 'organisation.created',
        resourceType: 'organisation',
        resourceId: id,
        organisationId: id,
        metadata: { name: dto.name, type: dto.type },
      });
    });
    return this.get(me, id);
  }

  async update(me: Principal, id: string, dto: UpdateOrganisationDto): Promise<OrganisationDto> {
    const { archived, ...data } = dto;
    await this.prisma.$transaction(async (tx) => {
      const current = await tx.organisation.findFirst({
        where: { AND: [{ id }, me.access.organisationWhere('organisation.read')] },
      });
      if (!current) throw notFound('That organisation');
      if (!me.access.can('organisation.manage', scopeOf(current))) throw forbidden();
      if (archived && !current.archivedAt) {
        const inUse = await tx.organisation.count({
          where: { id, OR: [{ children: { some: { archivedAt: null } } }, { memberships: { some: {} } }, { projects: { some: { archivedAt: null } } }] },
        });
        if (inUse) throw conflict('IN_USE', 'Move its people and archive its projects and child organisations first.');
      }
      await tx.organisation.update({ where: { id }, data: { ...data, ...archiveChange(current, archived) } });
      await this.audit.record(tx, {
        action: 'organisation.updated',
        resourceType: 'organisation',
        resourceId: id,
        organisationId: id,
        metadata: { changes: { ...dto } },
      });
    });
    return this.get(me, id);
  }

  private async get(me: Principal, id: string) {
    return this.toDto(me, await this.prisma.organisation.findUniqueOrThrow({ where: { id }, include }));
  }

  private toDto(me: Principal, o: Row): OrganisationDto {
    const scope = scopeOf(o);
    return {
      id: o.id,
      name: o.name,
      slug: o.slug,
      type: o.type,
      parentId: o.parentId,
      colour: o.colour,
      timezone: o.timezone,
      archived: o.archivedAt !== null,
      departmentCount: o._count.departments,
      peopleCount: o.memberships.length,
      canManage: me.access.can('organisation.manage', scope),
      canAddChild: me.access.can('organisation.manage', { ...scope, descendants: true }),
      canManageDepartments: me.access.can('department.manage', scope),
      canCreateProjects: me.access.can('project.create', scope),
    };
  }
}

/** Keeps the original date when an already archived record is archived again. */
export function archiveChange(current: { archivedAt: Date | null }, archived: boolean | undefined) {
  if (archived === undefined) return {};
  return { archivedAt: archived ? (current.archivedAt ?? new Date()) : null };
}

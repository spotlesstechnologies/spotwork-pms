import { Injectable } from '@nestjs/common';
import { type PermissionKey, PERMISSION_KEYS, PERMISSIONS } from '../access/catalog.js';
import type { Principal } from '../access/decorators.js';
import { AuditService } from '../audit/audit.service.js';
import { conflict, forbidden, notFound } from '../common/errors.js';
import type { Prisma } from '../generated/prisma/client.js';
import { ScopeService } from '../organisation/scope.service.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';
import type { CreateRoleDto, PermissionDto, RoleDto, UpdateRoleDto } from './roles.dto.js';

const include = { organisation: true, permissions: true } satisfies Prisma.RoleInclude;
type Row = Prisma.RoleGetPayload<{ include: typeof include }>;

const slugify = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 60) || 'role';

@Injectable()
export class RolesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scopes: ScopeService,
    private readonly audit: AuditService,
  ) {}

  permissions(): PermissionDto[] {
    return PERMISSION_KEYS.map((key) => {
      const [category, description, privileged] = PERMISSIONS[key];
      return { key, category, description, privileged };
    });
  }

  async list(me: Principal): Promise<RoleDto[]> {
    const [rows, holders] = await Promise.all([
      this.prisma.role.findMany({
        where: { OR: [{ organisationId: null }, { organisation: me.access.organisationWhere('role.read') }] },
        include,
        orderBy: [{ isSystem: 'desc' }, { createdAt: 'asc' }, { name: 'asc' }],
      }),
      this.prisma.roleAssignment.findMany({
        where: { user: me.access.userWhere('role.read') },
        distinct: ['userId', 'roleId'],
        select: { roleId: true },
      }),
    ]);
    const order = Object.keys(PERMISSIONS);
    return rows.map((r) => ({
      ...toDto(me, r, holders.filter((h) => h.roleId === r.id).length),
      permissions: r.permissions
        .map((p) => p.permissionKey)
        .sort((a, b) => order.indexOf(a) - order.indexOf(b)),
    }));
  }

  async create(me: Principal, dto: CreateRoleDto): Promise<RoleDto> {
    return this.prisma.$transaction(async (tx) => {
      const scope = await this.scopes.resolve(tx, { organisationId: dto.organisationId });
      assertHolds(me, scope, dto.permissions);
      const row = await tx.role.create({
        data: {
          organisationId: dto.organisationId,
          key: slugify(dto.name),
          name: dto.name,
          description: dto.description,
          permissions: { create: dto.permissions.map((permissionKey) => ({ permissionKey })) },
        },
        include,
      });
      await this.record(tx, row, 'role.created', { permissions: dto.permissions });
      return toDto(me, row, 0);
    });
  }

  async update(me: Principal, id: string, dto: UpdateRoleDto): Promise<RoleDto> {
    const { permissions, ...data } = dto;
    return this.prisma.$transaction(async (tx) => {
      const current = await this.loadManaged(tx, me, id);
      if (permissions) {
        assertHolds(me, ownerScope(current), permissions);
        await tx.rolePermission.deleteMany({ where: { roleId: id } });
        await tx.rolePermission.createMany({ data: permissions.map((permissionKey) => ({ roleId: id, permissionKey })) });
      }
      const row = await tx.role.update({ where: { id }, data, include });
      await this.record(tx, row, 'role.updated', { changes: { ...dto } });
      return toDto(me, row, await tx.roleAssignment.count({ where: { roleId: id } }));
    });
  }

  async remove(me: Principal, id: string) {
    await this.prisma.$transaction(async (tx) => {
      const current = await this.loadManaged(tx, me, id);
      if (await tx.roleAssignment.count({ where: { roleId: id } })) {
        throw conflict('IN_USE', 'Remove this role from everyone who holds it first.');
      }
      await tx.role.delete({ where: { id } });
      await this.record(tx, current, 'role.deleted');
    });
  }

  private async loadManaged(tx: Tx, me: Principal, id: string): Promise<Row> {
    const row = await tx.role.findFirst({
      where: { id, OR: [{ organisationId: null }, { organisation: me.access.organisationWhere('role.read') }] },
      include,
    });
    if (!row) throw notFound('That role');
    if (row.isSystem) throw forbidden('Built-in roles cannot be changed. Create a custom role instead.', 'SYSTEM_ROLE');
    assertHolds(me, ownerScope(row), row.permissions.map((p) => p.permissionKey));
    return row;
  }

  private record(tx: Tx, row: Row, action: string, metadata: Prisma.InputJsonObject = {}) {
    return this.audit.record(tx, {
      action,
      resourceType: 'role',
      resourceId: row.id,
      organisationId: row.organisationId,
      metadata: { name: row.name, ...metadata },
    });
  }
}

const ownerScope = (r: Row) => ({
  organisationId: r.organisationId ?? '',
  organisationPath: r.organisation?.path ?? '',
});

/** A custom role reaches the whole subtree, so its author must hold everything there. */
function mayManage(me: Principal, scope: { organisationId: string; organisationPath: string }, permissions: string[]) {
  return me.access.canAll(['role.manage', ...permissions] as PermissionKey[], { ...scope, descendants: true });
}

function assertHolds(me: Principal, scope: { organisationId: string; organisationPath: string }, permissions: string[]) {
  if (!mayManage(me, scope, permissions)) {
    throw forbidden('A role can only contain permissions that you hold across that organisation.', 'ROLE_ABOVE_YOURS');
  }
}

function toDto(me: Principal, r: Row, holderCount: number): RoleDto {
  const permissions = r.permissions.map((p) => p.permissionKey);
  return {
    id: r.id,
    name: r.name,
    description: r.description,
    isSystem: r.isSystem,
    organisationId: r.organisationId,
    organisationName: r.organisation?.name ?? null,
    permissions,
    holderCount,
    canManage: !r.isSystem && mayManage(me, ownerScope(r), permissions),
  };
}

import { Injectable } from '@nestjs/common';
import type { Scope } from '../access/access-context.js';
import { isDelivery, type PermissionKey } from '../access/catalog.js';
import type { Principal } from '../access/decorators.js';
import { AuditService } from '../audit/audit.service.js';
import { settleChannels } from '../chat/channel-access.js';
import { badRequest, forbidden, notFound } from '../common/errors.js';
import { LiveService } from '../live/live.service.js';
import { NotifierService } from '../notifications/notifier.service.js';
import { ScopeService } from '../organisation/scope.service.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';
import type { GrantRoleDto } from './employees.dto.js';

/**
 * Granting and removing roles. The rule that prevents escalation: you can only
 * give or take away a role whose every permission you hold yourself, over at
 * least the same scope (permissions over work aside: see isDelivery). Nobody can
 * change their own roles.
 */
@Injectable()
export class RoleGrantsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scopes: ScopeService,
    private readonly audit: AuditService,
    private readonly live: LiveService,
    private readonly notifier: NotifierService,
  ) {}

  async grant(me: Principal, userId: string, dto: GrantRoleDto) {
    await this.prisma.$transaction(async (tx) => {
      await this.assertTarget(tx, me, userId);
      const scope = await this.scopes.resolve(tx, dto);
      await this.create(tx, me, userId, dto.roleId, { ...scope, descendants: dto.includeDescendants }, dto.expiresAt);
    });
  }

  /** Also used when inviting someone, inside that transaction. */
  async create(tx: Tx, me: Principal, userId: string, roleId: string, scope: Scope, expiresAt?: string) {
    if (scope.descendants && scope.departmentId) {
      throw badRequest('INVALID_SCOPE', 'Only organisation-wide roles can include child organisations.');
    }
    if (expiresAt && new Date(expiresAt) <= new Date()) {
      throw badRequest('INVALID_EXPIRY', 'The expiry date must be in the future.');
    }
    const role = await tx.role.findUnique({ where: { id: roleId }, include: { permissions: true, organisation: true } });
    // Custom roles are usable in the organisation that owns them and below it.
    if (!role || (role.organisation && !scope.organisationPath.startsWith(role.organisation.path))) {
      throw badRequest('INVALID_ROLE', 'That role is not available here.');
    }
    this.assertMayHandle(me, role.permissions, scope);
    const row = await tx.roleAssignment.create({
      data: {
        userId,
        roleId,
        organisationId: scope.organisationId,
        departmentId: scope.departmentId ?? null,
        teamId: scope.teamId ?? null,
        includeDescendants: scope.descendants ?? false,
        expiresAt: expiresAt ? new Date(expiresAt) : null,
        grantedById: me.userId,
      },
    });
    await this.audit.record(tx, {
      action: 'role.granted',
      resourceType: 'user',
      resourceId: userId,
      organisationId: scope.organisationId,
      metadata: {
        role: role.name,
        departmentId: row.departmentId,
        teamId: row.teamId,
        includeDescendants: row.includeDescendants,
        expiresAt: expiresAt ?? null,
      },
    });
    await settleChannels(tx, this.live, userId);
    const { name } = await tx.organisation.findUniqueOrThrow({ where: { id: scope.organisationId } });
    // A link to a new password was made for someone who could open less.
    await tx.userToken.updateMany({ where: { userId, type: 'PASSWORD_RESET', usedAt: null }, data: { usedAt: new Date() } });
    await this.notifier.tell(tx, [userId], { topic: 'SECURITY', by: me.userId, title: (who) => `${who} gave you the role ${role.name}`, detail: name, link: '/settings' });
  }

  async revoke(me: Principal, userId: string, grantId: string) {
    await this.prisma.$transaction(async (tx) => {
      await this.assertTarget(tx, me, userId);
      const row = await tx.roleAssignment.findFirst({
        where: { id: grantId, userId },
        include: { organisation: true, role: { include: { permissions: true } } },
      });
      if (!row) throw notFound('That role assignment');
      this.assertMayHandle(me, row.role.permissions, {
        organisationId: row.organisationId,
        organisationPath: row.organisation.path,
        departmentId: row.departmentId,
        teamId: row.teamId,
        descendants: row.includeDescendants,
      });
      await tx.roleAssignment.delete({ where: { id: grantId } });
      await this.audit.record(tx, {
        action: 'role.revoked',
        resourceType: 'user',
        resourceId: userId,
        organisationId: row.organisationId,
        metadata: { role: row.role.name, departmentId: row.departmentId, teamId: row.teamId },
      });
      await this.notifier.tell(tx, [userId], { topic: 'SECURITY', by: me.userId, title: (who) => `${who} removed your role ${row.role.name}`, detail: row.organisation.name, link: '/settings' });
    });
  }

  private assertMayHandle(me: Principal, permissions: { permissionKey: string }[], scope: Scope) {
    const held = permissions.map((p) => p.permissionKey as PermissionKey).filter((p) => !isDelivery(p));
    const needed: PermissionKey[] = ['role.assign', ...held];
    if (!me.access.canAll(needed, scope)) {
      throw forbidden('You can only grant or remove roles that you fully hold in that place.', 'ROLE_ABOVE_YOURS');
    }
  }

  private async assertTarget(tx: Tx, me: Principal, userId: string) {
    if (userId === me.userId) throw forbidden('You cannot change your own roles.', 'OWN_ACCOUNT');
    const visible = await tx.user.count({ where: { AND: [{ id: userId }, me.access.userWhere('role.assign')] } });
    if (!visible) throw notFound('That person');
  }
}

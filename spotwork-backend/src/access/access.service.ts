import { Injectable } from '@nestjs/common';
import type { Tx } from '../prisma/prisma.service.js';
import { AccessContext, type Grant } from './access-context.js';
import type { PermissionKey } from './catalog.js';

@Injectable()
export class AccessService {
  /** What the person's roles give them. Read fresh on every request, so a removed role stops working immediately. */
  async contextFor(tx: Tx, userId: string): Promise<AccessContext> {
    const rows = await tx.roleAssignment.findMany({
      where: { userId, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] },
      select: {
        organisationId: true,
        departmentId: true,
        teamId: true,
        includeDescendants: true,
        organisation: { select: { path: true } },
        role: { select: { permissions: { select: { permissionKey: true } } } },
      },
    });
    const grants = rows.map((r): Grant => ({
      permissions: r.role.permissions.map((p) => p.permissionKey as PermissionKey),
      organisationId: r.organisationId,
      organisationPath: r.organisation.path,
      departmentId: r.departmentId,
      teamId: r.teamId,
      includeDescendants: r.includeDescendants,
    }));
    return new AccessContext(grants);
  }
}

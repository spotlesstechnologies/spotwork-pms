import { Inject, Injectable } from '@nestjs/common';
import { ENV, type Env } from '../config/env.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';
import { AccessContext, type Grant } from './access-context.js';
import type { PermissionKey } from './catalog.js';

@Injectable()
export class AccessService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /** Read fresh on every request, so a removed role stops working immediately. */
  async contextFor(userId: string, mfaVerified: boolean): Promise<AccessContext> {
    return new AccessContext(await this.grantsFor(this.prisma, userId), {
      allowPrivileged: mfaVerified || !this.env.REQUIRE_MFA_FOR_PRIVILEGED,
    });
  }

  /** What the person's roles give them, ignoring the state of any session. */
  async entitlementsOf(tx: Tx, userId: string): Promise<AccessContext> {
    return new AccessContext(await this.grantsFor(tx, userId), { allowPrivileged: true });
  }

  private async grantsFor(tx: Tx, userId: string): Promise<Grant[]> {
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
    return rows.map((r) => ({
      permissions: r.role.permissions.map((p) => p.permissionKey as PermissionKey),
      organisationId: r.organisationId,
      organisationPath: r.organisation.path,
      departmentId: r.departmentId,
      teamId: r.teamId,
      includeDescendants: r.includeDescendants,
    }));
  }
}

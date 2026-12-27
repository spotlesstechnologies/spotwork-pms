import type { Prisma } from '../generated/prisma/client.js';
import { isDelivery, isPrivileged, type PermissionKey } from './catalog.js';

/** One role assignment, flattened for evaluation. */
export interface Grant {
  permissions: PermissionKey[];
  organisationId: string;
  organisationPath: string;
  departmentId: string | null;
  teamId: string | null;
  includeDescendants: boolean;
}

/** Where an action happens. Pass departmentId with teamId: a department grant covers its teams. */
export interface Scope {
  organisationId: string;
  organisationPath: string;
  departmentId?: string | null;
  teamId?: string | null;
  /** The action also affects every child organisation. */
  descendants?: boolean;
}

const NOTHING = { id: { in: [] as string[] } };

/**
 * What one signed-in person may do, and where. Every authorisation decision in
 * the API goes through `can` (single resource) or a `...Where` filter (lists).
 */
export class AccessContext {
  private readonly grants: Grant[];
  /** Held through a role but unusable until the session passes MFA. */
  readonly withheld: ReadonlySet<PermissionKey>;

  constructor(grants: Grant[], options: { allowPrivileged: boolean }) {
    const usable = (p: PermissionKey) => options.allowPrivileged || !isPrivileged(p);
    this.grants = grants.map((g) => ({ ...g, permissions: g.permissions.filter(usable) }));
    this.withheld = new Set(grants.flatMap((g) => g.permissions).filter((p) => !usable(p)));
  }

  /** Every usable permission, regardless of scope. For navigation, not enforcement. */
  get permissions(): PermissionKey[] {
    return [...new Set(this.grants.flatMap((g) => g.permissions))].sort();
  }

  hasAnywhere(permission: PermissionKey): boolean {
    return this.with(permission).length > 0;
  }

  can(permission: PermissionKey, scope: Scope): boolean {
    return this.with(permission).some((g) => covers(g, scope));
  }

  canAll(permissions: Iterable<PermissionKey>, scope: Scope): boolean {
    return [...permissions].every((p) => this.can(p, scope));
  }

  /** Held over a whole company tree. Needed for records that belong to no organisation. */
  isCompanyWide(permission: PermissionKey): boolean {
    return this.with(permission).some(
      (g) => isOrgLevel(g) && g.includeDescendants && g.organisationPath === `/${g.organisationId}/`,
    );
  }

  /**
   * No permission this person holds, anywhere, exceeds what `actor` holds in the
   * same place. Stops an HR manager from suspending or altering the CEO.
   */
  isWithin(actor: AccessContext): boolean {
    return this.grants.every((g) =>
      actor.canAll(g.permissions.filter((p) => !isDelivery(p)), {
        organisationId: g.organisationId,
        organisationPath: g.organisationPath,
        departmentId: g.departmentId,
        teamId: g.teamId,
        descendants: g.includeDescendants,
      }),
    );
  }

  organisationWhere(permission: PermissionKey): Prisma.OrganisationWhereInput {
    const or = this.with(permission).filter(isOrgLevel).map(organisationFilter);
    return or.length ? { OR: or } : NOTHING;
  }

  departmentWhere(permission: PermissionKey): Prisma.DepartmentWhereInput {
    const or = this.with(permission)
      .filter((g) => !g.teamId)
      .map((g): Prisma.DepartmentWhereInput =>
        g.departmentId ? { id: g.departmentId } : { organisation: organisationFilter(g) },
      );
    return or.length ? { OR: or } : NOTHING;
  }

  teamWhere(permission: PermissionKey): Prisma.TeamWhereInput {
    const or = this.with(permission).map((g): Prisma.TeamWhereInput => {
      if (g.teamId) return { id: g.teamId };
      return g.departmentId ? { departmentId: g.departmentId } : { organisation: organisationFilter(g) };
    });
    return or.length ? { OR: or } : NOTHING;
  }

  /** A project belongs to an organisation and perhaps a department, so team grants reach none. */
  projectWhere(permission: PermissionKey): Prisma.ProjectWhereInput {
    const or = this.with(permission)
      .filter((g) => !g.teamId)
      .map((g): Prisma.ProjectWhereInput =>
        g.departmentId ? { departmentId: g.departmentId } : { organisation: organisationFilter(g) },
      );
    return or.length ? { OR: or } : NOTHING;
  }

  /** People with a membership inside the permitted scope. With `primary`, only their main one counts. */
  userWhere(permission: PermissionKey, options: { primary?: boolean } = {}): Prisma.UserWhereInput {
    const or = this.with(permission).map((g): Prisma.MembershipWhereInput => {
      if (g.teamId) return { teamId: g.teamId };
      return g.departmentId ? { departmentId: g.departmentId } : { organisation: organisationFilter(g) };
    });
    return or.length ? { memberships: { some: { OR: or, ...(options.primary ? { isPrimary: true } : {}) } } } : NOTHING;
  }

  private with(permission: PermissionKey) {
    return this.grants.filter((g) => g.permissions.includes(permission));
  }
}

const isOrgLevel = (g: Grant) => !g.departmentId && !g.teamId;

const organisationFilter = (g: Grant): Prisma.OrganisationWhereInput =>
  g.includeDescendants ? { path: { startsWith: g.organisationPath } } : { id: g.organisationId };

function covers(grant: Grant, scope: Scope): boolean {
  if (scope.descendants) {
    return isOrgLevel(grant) && grant.includeDescendants && scope.organisationPath.startsWith(grant.organisationPath);
  }
  if (grant.teamId) return scope.teamId === grant.teamId;
  if (grant.departmentId) return scope.departmentId === grant.departmentId;
  if (grant.organisationId === scope.organisationId) return true;
  return grant.includeDescendants && scope.organisationPath.startsWith(grant.organisationPath);
}

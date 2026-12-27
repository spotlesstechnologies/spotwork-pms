import type { Principal } from '../access/decorators.js';
import { conflict, forbidden, notFound } from '../common/errors.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { Tx } from '../prisma/prisma.service.js';

/** Projects the caller belongs to, or that a role lets them see. Every project and task read uses this. */
export const visibleProjects = (me: Principal): Prisma.ProjectWhereInput => ({
  OR: [me.access.projectWhere('project.read'), { members: { some: { userId: me.userId } } }],
});

/** What `rightsOn` needs to know about a project. */
export const rightsInclude = (me: Principal) =>
  ({ organisation: true, members: { where: { userId: me.userId } } }) satisfies Prisma.ProjectInclude;
type WithRights = Prisma.ProjectGetPayload<{ include: ReturnType<typeof rightsInclude> }>;

export function rightsOn(me: Principal, p: Omit<WithRights, 'members'> & { members: { userId: string; role: string }[] }) {
  const scope = { organisationId: p.organisationId, organisationPath: p.organisation.path, departmentId: p.departmentId };
  const role = p.members.find((m) => m.userId === me.userId)?.role ?? null;
  const canManage = me.access.can('project.manage', scope) || role === 'MANAGER';
  return { canManage, canContribute: !p.archivedAt && (canManage || role === 'MEMBER') };
}

/**
 * Locks a visible project for the rest of the transaction, then checks the
 * caller's rights as they are now. All writes to a project take turns here.
 */
export async function lockProject(tx: Tx, me: Principal, id: string, need: 'manage' | 'contribute') {
  await tx.$queryRaw`SELECT 1 FROM "Project" WHERE "id" = ${id}::uuid FOR UPDATE`;
  const project = await tx.project.findFirst({ where: { AND: [{ id }, visibleProjects(me)] }, include: rightsInclude(me) });
  if (!project) throw notFound('That project');
  const rights = rightsOn(me, project);
  if (need === 'manage') {
    if (!rights.canManage) throw forbidden();
  } else if (!rights.canContribute) {
    if (project.archivedAt) throw conflict('PROJECT_ARCHIVED', 'This project is archived. Restore it to change its tasks.');
    throw forbidden();
  }
  return { project, ...rights };
}

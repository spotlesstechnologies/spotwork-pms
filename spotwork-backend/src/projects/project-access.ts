import type { Principal } from '../access/decorators.js';
import { conflict, forbidden, notFound } from '../common/errors.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { Tx } from '../prisma/prisma.service.js';

/** Projects the caller belongs to, or that a role lets them see. Every project and task read uses this. */
export const visibleProjects = (me: Principal): Prisma.ProjectWhereInput => ({
  OR: [me.access.projectWhere('project.read'), { members: { some: { userId: me.userId } } }],
});

/** Tasks given to someone who works in a department, for callers who can see that department. */
export const tasksOfDepartment = (me: Principal, departmentId: string): Prisma.TaskWhereInput => ({
  assignees: { some: { member: { user: { memberships: { some: { departmentId, department: me.access.departmentWhere('department.read') } } } } } },
});

/** Templates of organisations where the caller creates projects, in the whole of one or in a department. */
export const visibleTemplates = (me: Principal): Prisma.ProjectTemplateWhereInput => ({
  organisation: { OR: [me.access.organisationWhere('project.create'), { departments: { some: me.access.departmentWhere('project.create') } }] },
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
 * 'plan' is managing its milestones, labels and sprints, which an archived project refuses.
 */
export async function lockProject(tx: Tx, me: Principal, id: string, need: 'manage' | 'plan' | 'contribute') {
  await tx.$queryRaw`SELECT 1 FROM "Project" WHERE "id" = ${id}::uuid FOR UPDATE`;
  const project = await tx.project.findFirst({ where: { AND: [{ id }, visibleProjects(me)] }, include: rightsInclude(me) });
  if (!project) throw notFound('That project');
  const rights = rightsOn(me, project);
  if (need !== 'contribute' && !rights.canManage) throw forbidden();
  if (need !== 'manage' && project.archivedAt) {
    // Only people who could otherwise do this are told why they cannot.
    if (!rights.canManage && project.members[0]?.role !== 'MEMBER') throw forbidden();
    throw conflict('PROJECT_ARCHIVED', 'This project is archived. Restore it to change its tasks.');
  }
  if (need === 'contribute' && !rights.canContribute) throw forbidden();
  return { project, ...rights };
}

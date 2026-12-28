import type { Principal } from '../access/decorators.js';
import { placesOf } from '../chat/channel-access.js';
import { forbidden, notFound } from '../common/errors.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { Tx } from '../prisma/prisma.service.js';
import { rightsInclude, rightsOn, visibleProjects } from '../projects/project-access.js';

const PERMISSION = 'knowledge.manage';

/** Spaces the caller looks after because of a role. */
const lookedAfter = (me: Principal): Prisma.WikiSpaceWhereInput => ({
  projectId: null,
  OR: [{ departmentId: null, organisation: me.access.organisationWhere(PERMISSION) }, { department: me.access.departmentWhere(PERMISSION) }],
});

/** Spaces where the caller sees what is being written. The same as `seesDrafts` below. */
const written = (me: Principal): Prisma.WikiSpaceWhereInput => ({
  OR: [lookedAfter(me), { writers: { some: { userId: me.userId } } }, { project: { OR: [me.access.projectWhere('project.manage'), { members: { some: { userId: me.userId, role: { in: ['MANAGER', 'MEMBER'] } } } }] } }],
});

/** Files of pages the caller may open: those of a draft only for its writers. */
export const pageFiles = async (tx: Tx, me: Principal): Promise<Prisma.StoredFileWhereInput> => ({
  OR: [{ onlyDraft: false, page: { archivedAt: null, publishedAt: { not: null }, space: await readableSpaces(tx, me) } }, { page: { space: written(me) } }],
});

/**
 * Whoever works at a place reads its space, those of a project its people, and
 * writers what they write. Contractors and guests read what they are added to.
 */
export async function readableSpaces(tx: Tx, me: Principal): Promise<Prisma.WikiSpaceWhereInput> {
  const places = await placesOf(tx, me.userId);
  return {
    OR: [
      ...(places.isStaff
        ? [
            { projectId: null, departmentId: null, organisationId: { in: places.above } },
            { projectId: null, departmentId: { in: places.departments } },
          ]
        : []),
      { project: visibleProjects(me) },
      { writers: { some: { userId: me.userId } } },
      lookedAfter(me),
    ],
  };
}

export const spaceInclude = (me: Principal) =>
  ({
    organisation: true,
    department: { select: { name: true } },
    project: { include: rightsInclude(me) },
    writers: { where: { userId: me.userId }, select: { userId: true } },
  }) satisfies Prisma.WikiSpaceInclude;
export type SpaceRow = Prisma.WikiSpaceGetPayload<{ include: ReturnType<typeof spaceInclude> }>;

export function spaceRights(me: Principal, s: SpaceRow) {
  const project = s.project ? rightsOn(me, s.project) : null;
  const canManage = project ? project.canManage : me.access.can(PERMISSION, { organisationId: s.organisationId, organisationPath: s.organisation.path, departmentId: s.departmentId, teamId: null });
  const writes = canManage || Boolean(project?.canContribute) || s.writers.length > 0;
  // An archived project or space stays readable, and nothing more.
  const live = !s.archivedAt && !s.project?.archivedAt;
  return { canManage, canWrite: writes && live, canPublish: live && (canManage || (writes && !s.reviewed)), seesDrafts: writes };
}
export type SpaceRights = ReturnType<typeof spaceRights>;

export async function findSpace(tx: Tx, me: Principal, id: string) {
  const space = await tx.wikiSpace.findFirst({ where: { AND: [{ id }, await readableSpaces(tx, me)] }, include: spaceInclude(me) });
  if (!space) throw notFound('That space');
  return { space, rights: spaceRights(me, space) };
}

export const pageInclude = (me: Principal) => ({ space: { include: spaceInclude(me) } }) satisfies Prisma.WikiPageInclude;

/** A page the caller may open. One that was never published, or was put aside, only for its writers. */
export async function findPage(tx: Tx, me: Principal, id: string) {
  const page = await tx.wikiPage.findFirst({ where: { id, space: await readableSpaces(tx, me) }, include: pageInclude(me) });
  if (!page) throw notFound('That page');
  const rights = spaceRights(me, page.space);
  if (!rights.seesDrafts && (page.archivedAt || !page.publishedAt)) throw notFound('That page');
  return { page, rights };
}

/** Locks a page to change it. */
export async function lockPage(tx: Tx, me: Principal, id: string) {
  await tx.$queryRaw`SELECT 1 FROM "WikiPage" WHERE "id" = ${id}::uuid FOR UPDATE`;
  const found = await findPage(tx, me, id);
  if (!found.rights.canWrite) throw forbidden();
  return found;
}

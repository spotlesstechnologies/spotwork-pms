import type { Principal } from '../access/decorators.js';
import { placesOf } from '../chat/channel-access.js';
import { notFound } from '../common/errors.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { Tx } from '../prisma/prisma.service.js';
import { rightsInclude, rightsOn, visibleProjects } from '../projects/project-access.js';

const PERMISSION = 'document.manage';
export const PLACE_KINDS = ['PERSONAL', 'COMPANY', 'DEPARTMENT', 'PROJECT'] as const;
export type PlaceKind = (typeof PLACE_KINDS)[number];

/** Exactly one is set, for a folder as for a document. */
export interface PlaceKey {
  organisationId: string | null;
  departmentId: string | null;
  projectId: string | null;
  ownerId: string | null;
}
const NOWHERE: PlaceKey = { organisationId: null, departmentId: null, projectId: null, ownerId: null };

export interface Place {
  kind: PlaceKind;
  id: string;
  name: string;
  key: PlaceKey;
  /** For the audit log. Null for private files, which are not in it. */
  organisationId: string | null;
  /** Add documents, folders and versions, and put them in order. */
  canWrite: boolean;
  /** Also delete what others added. */
  canManage: boolean;
}

/** Companies whose files the caller may open. Contractors and guests see only those of their projects. */
export async function readablePlaces(tx: Tx, me: Principal) {
  const places = await placesOf(tx, me.userId);
  return {
    organisations: { OR: [me.access.organisationWhere(PERMISSION), { id: { in: places.isStaff ? places.above : [] } }] } satisfies Prisma.OrganisationWhereInput,
    departments: { OR: [me.access.departmentWhere(PERMISSION), { id: { in: places.isStaff ? places.departments : [] } }] } satisfies Prisma.DepartmentWhereInput,
    member: places.isStaff ? places.departments : [],
  };
}

/** Private files are their owner's only: no role opens them. */
export async function readableDocuments(tx: Tx, me: Principal) {
  const { organisations, departments } = await readablePlaces(tx, me);
  return {
    deletedAt: null,
    OR: [{ ownerId: me.userId }, { organisation: organisations }, { department: departments }, { project: visibleProjects(me) }],
  } satisfies Prisma.DocumentWhereInput;
}
/** Leaves out earlier versions of documents. */
export const currentFiles: Prisma.StoredFileWhereInput = { OR: [{ documentId: null }, { currentOf: { some: {} } }] };

/** A place whose files the caller may open, with what they may do there now. */
export async function findPlace(tx: Tx, me: Principal, kind: PlaceKind, id?: string | null): Promise<Place> {
  if (kind === 'PERSONAL') return { kind, id: me.userId, name: 'My files', key: { ...NOWHERE, ownerId: me.userId }, organisationId: null, canWrite: true, canManage: true };
  const missing = () => notFound('That place');
  if (!id) throw missing();
  if (kind === 'PROJECT') {
    const project = await tx.project.findFirst({ where: { AND: [{ id }, visibleProjects(me)] }, include: rightsInclude(me) });
    if (!project) throw missing();
    const { canManage, canContribute } = rightsOn(me, project);
    return { kind, id, name: project.name, key: { ...NOWHERE, projectId: id }, organisationId: project.organisationId, canWrite: canContribute, canManage: canManage && canContribute };
  }
  const readable = await readablePlaces(tx, me);
  if (kind === 'COMPANY') {
    const company = await tx.organisation.findFirst({ where: { AND: [{ id }, readable.organisations] } });
    if (!company) throw missing();
    const canManage = !company.archivedAt && me.access.can(PERMISSION, { organisationId: id, organisationPath: company.path });
    return { kind, id, name: company.name, key: { ...NOWHERE, organisationId: id }, organisationId: id, canWrite: canManage, canManage };
  }
  const department = await tx.department.findFirst({ where: { AND: [{ id }, readable.departments] }, include: { organisation: true } });
  if (!department) throw missing();
  const live = !department.archivedAt && !department.organisation.archivedAt;
  const canManage = live && me.access.can(PERMISSION, { organisationId: department.organisationId, organisationPath: department.organisation.path, departmentId: id });
  return { kind, id, name: department.name, key: { ...NOWHERE, departmentId: id }, organisationId: department.organisationId, canWrite: canManage || (live && readable.member.includes(id)), canManage };
}

/** The place of a folder or document. Refused as if it did not exist when it is not the caller's to open. */
export function placeOf(tx: Tx, me: Principal, row: PlaceKey): Promise<Place> {
  if (row.ownerId) {
    if (row.ownerId !== me.userId) throw notFound('That document');
    return findPlace(tx, me, 'PERSONAL');
  }
  if (row.projectId) return findPlace(tx, me, 'PROJECT', row.projectId);
  return row.departmentId ? findPlace(tx, me, 'DEPARTMENT', row.departmentId) : findPlace(tx, me, 'COMPANY', row.organisationId);
}

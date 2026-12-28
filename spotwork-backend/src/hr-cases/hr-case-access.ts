import type { AccessService } from '../access/access.service.js';
import type { Principal } from '../access/decorators.js';
import { type PersonRefDto, personRefSelect, toPersonRef } from '../common/person.dto.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { Tx } from '../prisma/prisma.service.js';

const KEY = 'hr_case.manage';
const LINK = '/hr-cases/';
/** Where the person a case is about, or HR, reads it. */
export const linkTo = (id: string) => `${LINK}${id}`;
const seat = { where: { isPrimary: true }, include: { organisation: { select: { path: true } } } } satisfies Prisma.User$membershipsArgs;
const scopeOf = (m: { organisationId: string; departmentId: string | null; teamId: string | null; organisation: { path: string } }) => ({ organisationId: m.organisationId, organisationPath: m.organisation.path, departmentId: m.departmentId, teamId: m.teamId });

/** Active people in HR whose role covers where someone mainly works, never the person. */
export async function readersFor(tx: Tx, access: AccessService, aboutId: string): Promise<PersonRefDto[]> {
  const [about, holders] = await Promise.all([
    tx.user.findUnique({ where: { id: aboutId }, select: { memberships: seat } }),
    tx.user.findMany({
      where: { id: { not: aboutId }, status: 'ACTIVE', roleAssignments: { some: { role: { permissions: { some: { permissionKey: KEY } } } } } },
      select: personRefSelect.select,
      orderBy: [{ profile: { lastName: 'asc' } }, { id: 'asc' }],
    }),
  ]);
  const place = about?.memberships[0];
  if (!place) return [];
  const covering: PersonRefDto[] = [];
  for (const u of holders) if ((await access.contextFor(tx, u.id)).can(KEY, scopeOf(place))) covering.push(toPersonRef(u)!);
  return covering;
}

/** Cases kept to named people, none of whom can open them any more: they left HR, or someone moved to another company. */
export async function withoutReader(tx: Tx, access: AccessService, where: Prisma.HrCaseWhereInput) {
  const rows = await tx.hrCase.findMany({
    where: { AND: [{ onlyNamed: true }, where] },
    select: { id: true, number: true, aboutId: true, createdAt: true, raisedByThem: true, about: { select: { status: true, hrHiddenSince: true, memberships: seat } }, handlers: { select: { user: { select: { id: true, status: true } } } } },
  });
  const known = new Map<string, ReturnType<AccessService['contextFor']>>();
  const contextOf = (id: string) => known.get(id) ?? known.set(id, access.contextFor(tx, id)).get(id)!;
  const lost: typeof rows = [];
  for (const c of rows) {
    const place = c.about.memberships[0];
    let open = false;
    for (const { user } of c.handlers) open ||= user.status === 'ACTIVE' && user.id !== c.aboutId && place !== undefined && (await contextOf(user.id)).can(KEY, scopeOf(place));
    if (!open) lost.push(c);
  }
  return lost;
}

/**
 * Cases the caller handles for HR, never one about themselves. One that HR kept to named people opens to
 * the others once none of those can read it. One that someone raised with a single reader does not: it may
 * be about one of the others, so its author chooses again. Only when the author's account is closed for good
 * does it open to them too, so that it can still be dealt with, and deleted in time.
 */
export async function handledCases(tx: Tx, access: AccessService, me: Principal): Promise<Prisma.HrCaseWhereInput> {
  if (!me.access.hasAnywhere(KEY)) return { id: { in: [] } };
  const covered: Prisma.HrCaseWhereInput = { aboutId: { not: me.userId }, about: me.access.userWhere(KEY, { primary: true }) };
  const lost = await withoutReader(tx, access, { ...covered, OR: [{ raisedByThem: false }, { about: { status: 'DEACTIVATED' } }] });
  return { ...covered, OR: [{ onlyNamed: false }, { handlers: { some: { userId: me.userId } } }, { id: { in: lost.map((c) => c.id) } }] };
}

/** What the person a case is about may read of it. */
export const entriesFor = (userId: string): Prisma.HrCaseEntryWhereInput => ({ OR: [{ shared: true }, { authorId: userId }] });

/**
 * Set when a password was chosen with a link that someone else made. Whoever made it could have used it,
 * and a case may be about them. So older cases stay hidden until the person proves who they are.
 */
export const hiddenSince = async (tx: Tx, userId: string) => (await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { hrHiddenSince: true } })).hrHiddenSince;

/** Every way in for the person a case is about goes through here. */
export async function ownCases(tx: Tx, userId: string): Promise<Prisma.HrCaseWhereInput> {
  const since = await hiddenSince(tx, userId);
  return { aboutId: userId, entries: { some: entriesFor(userId) }, ...(since ? { createdAt: { gt: since } } : {}) };
}

/** The links of someone's notifications that would say there is an older case, also one that has been deleted since. */
export async function hiddenLinks(tx: Tx, userId: string): Promise<string[]> {
  const since = await hiddenSince(tx, userId);
  if (!since) return [];
  const told = await tx.notification.findMany({ where: { userId, link: { startsWith: LINK } }, distinct: ['link'], select: { link: true } });
  const idOf = (link: string) => link.slice(LINK.length);
  // Someone in HR is told of cases about others too.
  const open = await tx.hrCase.findMany({ where: { id: { in: told.map((n) => idOf(n.link)) }, OR: [{ aboutId: { not: userId } }, { createdAt: { gt: since } }] }, select: { id: true } });
  const shown = new Set(open.map((c) => c.id));
  return told.map((n) => n.link).filter((link) => !shown.has(idOf(link)));
}

/** Kept out of lists of documents, and opened only from the case. */
export const caseFiles = async (tx: Tx, access: AccessService, me: Principal): Promise<Prisma.StoredFileWhereInput> => ({
  hrEntry: { OR: [{ case: await handledCases(tx, access, me) }, { case: await ownCases(tx, me.userId), ...entriesFor(me.userId) }] },
});

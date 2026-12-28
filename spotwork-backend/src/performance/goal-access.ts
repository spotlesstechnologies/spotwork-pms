import type { Principal } from '../access/decorators.js';
import { badRequest, forbidden } from '../common/errors.js';
import type { GoalLevel, Prisma } from '../generated/prisma/client.js';
import type { ScopeService } from '../organisation/scope.service.js';
import type { Tx } from '../prisma/prisma.service.js';
import { workplaces } from '../requests/requests.service.js';

/** Where an objective or a KPI belongs. Both have the same columns for it. */
export interface GoalPlace {
  level: GoalLevel;
  organisationId: string;
  departmentId: string | null;
  teamId: string | null;
  personId: string | null;
}

/** People whose goals, reviews and development the caller may see: direct reports, and those a role covers. */
export const looksAfter = (me: Principal): Prisma.UserWhereInput => ({
  id: { not: me.userId },
  OR: [{ profile: { managerId: me.userId } }, me.access.userWhere('performance.manage', { primary: true })],
});

/** The goals of a company, department or team are open to everyone who works there. Personal ones are not. */
export async function visibleGoals(tx: Tx, me: Principal) {
  const shared = { level: { not: 'PERSON' as const } };
  return {
    OR: [
      { ...shared, organisationId: { in: await workplaces(tx, me.userId) } },
      { ...shared, organisation: me.access.organisationWhere('objective.manage') },
      { ...shared, department: me.access.departmentWhere('objective.manage') },
      { personId: me.userId },
      { person: looksAfter(me) },
    ],
  };
}

export const placeInclude = {
  organisation: { select: { name: true, path: true } },
  department: { select: { name: true, headId: true } },
  team: { select: { name: true, leadId: true } },
  person: { select: { id: true, profile: { select: { firstName: true, lastName: true, jobTitle: true, managerId: true } } } },
} as const;
interface Placed extends GoalPlace {
  ownerId: string | null;
  organisation: { path: string };
  department: { headId: string | null } | null;
  team: { leadId: string | null } | null;
  person: { profile: { managerId: string | null } | null } | null;
}

/** Who sets goals there: whoever leads the place, or holds the permission. For their own, everyone. */
export function maySet(me: Principal, g: Placed): boolean {
  if (g.level === 'PERSON') return g.personId === me.userId || g.person?.profile?.managerId === me.userId;
  if (me.access.can('objective.manage', { organisationId: g.organisationId, organisationPath: g.organisation.path, departmentId: g.departmentId, teamId: g.teamId })) return true;
  if (g.level === 'COMPANY') return false;
  return g.department?.headId === me.userId || (g.level === 'TEAM' && g.team?.leadId === me.userId);
}
/** Someone accountable for it also keeps it up to date. */
export const mayKeep = (me: Principal, g: Placed) => g.ownerId === me.userId || maySet(me, g);

export const placeName = (g: { level: GoalLevel; organisation: { name: string }; department: { name: string } | null; team: { name: string } | null; person: { profile: { firstName: string; lastName: string } | null } | null }) =>
  g.level === 'PERSON'
    ? g.person?.profile
      ? `${g.person.profile.firstName} ${g.person.profile.lastName}`
      : 'A former colleague'
    : g.level === 'TEAM'
      ? `${g.team?.name}, ${g.organisation.name}`
      : g.level === 'DEPARTMENT'
        ? `${g.department?.name}, ${g.organisation.name}`
        : g.organisation.name;

/** Turns what was chosen into a checked place, and refuses it to those who may not set goals there. */
export async function resolvePlace(tx: Tx, me: Principal, scope: ScopeService, dto: { level: GoalLevel; organisationId?: string; departmentId?: string; teamId?: string; personId?: string }): Promise<GoalPlace> {
  const wrong = () => badRequest('INVALID_PLACE', 'Say whose goal it is.');
  if (dto.level === 'PERSON') {
    if (!dto.personId) throw wrong();
    const main = await tx.membership.findFirst({ where: { userId: dto.personId, isPrimary: true, user: { status: 'ACTIVE' } }, include: { user: { select: { profile: { select: { managerId: true } } } } } });
    if (!main || (dto.personId !== me.userId && main.user.profile?.managerId !== me.userId)) throw forbidden('You can set personal goals for yourself and for people who report to you.');
    return { level: 'PERSON', organisationId: main.organisationId, departmentId: null, teamId: null, personId: dto.personId };
  }
  if (!dto.organisationId || (dto.level !== 'COMPANY' && !dto.departmentId) || (dto.level === 'TEAM' && !dto.teamId)) throw wrong();
  const place: GoalPlace = {
    level: dto.level,
    organisationId: dto.organisationId,
    departmentId: dto.level === 'COMPANY' ? null : dto.departmentId!,
    teamId: dto.level === 'TEAM' ? dto.teamId! : null,
    personId: null,
  };
  const { organisationPath } = await scope.resolve(tx, place);
  const [department, team] = await Promise.all([
    place.departmentId ? tx.department.findUnique({ where: { id: place.departmentId }, select: { headId: true } }) : null,
    place.teamId ? tx.team.findUnique({ where: { id: place.teamId }, select: { leadId: true } }) : null,
  ]);
  if (!maySet(me, { ...place, ownerId: null, organisation: { path: organisationPath }, department, team, person: null })) throw forbidden();
  return place;
}

/** Whoever is accountable for a goal of a place works there. */
export async function checkOwner(tx: Tx, place: GoalPlace, ownerId: string): Promise<void> {
  if (place.level === 'PERSON') {
    if (ownerId !== place.personId) throw badRequest('INVALID_OWNER', 'Someone is accountable for their own goals.');
    return;
  }
  const { path } = await tx.organisation.findUniqueOrThrow({ where: { id: place.organisationId }, select: { path: true } });
  const works = await tx.membership.count({ where: { userId: ownerId, organisation: { OR: [{ path: { startsWith: path } }, { id: { in: path.split('/').filter(Boolean) } }] }, user: { status: 'ACTIVE' } } });
  if (!works) throw badRequest('INVALID_OWNER', 'Whoever is accountable must work here.');
}

import { Injectable } from '@nestjs/common';
import type { AccessContext } from '../access/access-context.js';
import { AccessService } from '../access/access.service.js';
import type { Principal } from '../access/decorators.js';
import { AuditService } from '../audit/audit.service.js';
import { settleChannels } from '../chat/channel-access.js';
import { badRequest, conflict, forbidden, notFound } from '../common/errors.js';
import { personRefSelect, toPersonRef } from '../common/person.dto.js';
import type { Prisma } from '../generated/prisma/client.js';
import { InvitationService } from '../identity/invitation.service.js';
import { SessionService } from '../identity/session.service.js';
import { LiveService } from '../live/live.service.js';
import { NotifierService } from '../notifications/notifier.service.js';
import { ScopeService } from '../organisation/scope.service.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';
import type {
  AddMembershipDto,
  CreateEmployeeDto,
  EmployeeDto,
  EmployeePageDto,
  EmployeeQuery,
  EmployeeSummaryDto,
  HandedLinkDto,
  InvitedEmployeeDto,
  OrgChartDto,
  OrgChartQuery,
  SetStatusDto,
  UpdateEmployeeDto,
  UpdateOwnProfileDto,
} from './employees.dto.js';
import { RoleGrantsService } from './role-grants.service.js';

const place = { organisation: true, department: true, team: true } as const;
const summaryInclude = {
  profile: true,
  memberships: { include: place, orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }] },
} satisfies Prisma.UserInclude;
const fullInclude = {
  ...summaryInclude,
  profile: { include: { manager: personRefSelect } },
  directReports: { where: { user: { status: 'ACTIVE' } }, include: { user: personRefSelect } },
  roleAssignments: { include: { ...place, role: true }, orderBy: { createdAt: 'asc' } },
} satisfies Prisma.UserInclude;

type Summary = Prisma.UserGetPayload<{ include: typeof summaryInclude }>;
type Full = Prisma.UserGetPayload<{ include: typeof fullInclude }>;
type MembershipRow = Summary['memberships'][number];

const scopeOf = (m: MembershipRow) => ({
  organisationId: m.organisationId,
  organisationPath: m.organisation.path,
  departmentId: m.departmentId,
  teamId: m.teamId,
});
const ref = (x: { id: string; name: string } | null) => (x ? { id: x.id, name: x.name } : null);
const orgRef = (o: { id: string; name: string; colour: string }) => ({ id: o.id, name: o.name, colour: o.colour });

@Injectable()
export class EmployeesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly scopes: ScopeService,
    private readonly grants: RoleGrantsService,
    private readonly invitations: InvitationService,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
    private readonly live: LiveService,
    private readonly notifier: NotifierService,
  ) {}

  async list(me: Principal, q: EmployeeQuery): Promise<EmployeePageDto> {
    const placeFilter = { organisationId: q.organisationId, departmentId: q.departmentId, teamId: q.teamId };
    const terms = (q.search ?? '').split(/\s+/).filter(Boolean).slice(0, 5);
    const where: Prisma.UserWhereInput = {
      AND: [
        visibleTo(me),
        { status: q.status },
        Object.values(placeFilter).some(Boolean) ? { memberships: { some: placeFilter } } : {},
        ...terms.map((contains): Prisma.UserWhereInput => {
          const match = { contains, mode: 'insensitive' as const };
          return {
            OR: [
              { email: match },
              { profile: { OR: [{ firstName: match }, { lastName: match }, { jobTitle: match }, { staffNumber: match }] } },
            ],
          };
        }),
      ],
    };
    const [total, rows] = await Promise.all([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        include: summaryInclude,
        orderBy: [{ profile: { firstName: 'asc' } }, { profile: { lastName: 'asc' } }, { id: 'asc' }],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
    ]);
    return { items: rows.map((u) => toSummary(me, u)), total, page: q.page, pageSize: q.pageSize };
  }

  /** Everyone who works here now and whom the caller may see, their own manager and reports included. */
  async chart(me: Principal, { organisationId }: OrgChartQuery): Promise<OrgChartDto> {
    const rows = await this.prisma.user.findMany({
      where: {
        status: 'ACTIVE',
        profile: { isNot: null },
        memberships: { some: { isPrimary: true, organisationId } },
        OR: [me.access.userWhere('employee.read'), { id: me.userId }, { directReports: { some: { userId: me.userId } } }, { profile: { managerId: me.userId } }],
      },
      select: {
        id: true,
        profile: { select: { firstName: true, lastName: true, jobTitle: true, managerId: true } },
        memberships: { where: { isPrimary: true }, select: { organisation: { select: { id: true, name: true, colour: true } }, department: { select: { name: true } } } },
      },
      orderBy: { id: 'asc' },
    });
    return { items: rows.map(({ id, profile, memberships: [at] }) => ({ id, ...profile!, organisation: at!.organisation, department: at!.department?.name ?? null })) };
  }

  async view(me: Principal, id: string): Promise<EmployeeDto> {
    const user = await this.load(this.prisma, me, id);
    const dto = await this.toDto(me, user);
    if (dto.details && id !== me.userId) {
      await this.record(this.prisma, user, 'employee.details_viewed');
    }
    return dto;
  }

  async get(me: Principal, id: string): Promise<EmployeeDto> {
    return this.toDto(me, await this.load(this.prisma, me, id));
  }

  async invite(me: Principal, dto: CreateEmployeeDto): Promise<InvitedEmployeeDto> {
    const { id, token } = await this.prisma.$transaction(async (tx) => {
      const scope = await this.scopes.resolve(tx, dto);
      if (!me.access.can('employee.manage', scope)) throw forbidden();
      if (dto.managerId) await this.assertManager(tx, me, null, dto.managerId);
      if (await tx.user.count({ where: { email: dto.email } })) {
        throw conflict('EMAIL_IN_USE', 'Someone already has an account with that email address.');
      }
      const user = await tx.user.create({
        data: {
          email: dto.email,
          profile: {
            create: {
              staffNumber: await nextStaffNumber(tx),
              firstName: dto.firstName,
              lastName: dto.lastName,
              jobTitle: dto.jobTitle,
              employmentType: dto.employmentType,
              workMode: dto.workMode,
              startDate: dto.startDate ? new Date(dto.startDate) : null,
              managerId: dto.managerId,
            },
          },
          memberships: {
            create: {
              organisationId: scope.organisationId,
              departmentId: scope.departmentId,
              teamId: scope.teamId,
              isPrimary: true,
            },
          },
        },
      });
      const roleScope = dto.roleScope ?? 'ORGANISATION';
      if ((roleScope !== 'ORGANISATION' && !scope.departmentId) || (roleScope === 'TEAM' && !scope.teamId)) {
        throw badRequest('INVALID_SCOPE', 'Choose a department or team for a role limited to one.');
      }
      await this.grants.create(tx, me, user.id, dto.roleId, {
        ...scope,
        departmentId: roleScope === 'ORGANISATION' ? null : scope.departmentId,
        teamId: roleScope === 'TEAM' ? scope.teamId : null,
      });
      await this.audit.record(tx, {
        action: 'employee.invited',
        resourceType: 'user',
        resourceId: user.id,
        organisationId: scope.organisationId,
        metadata: { email: dto.email, jobTitle: dto.jobTitle },
      });
      return { id: user.id, token: await this.invitations.issue(tx, user.id, 'INVITATION') };
    });
    const invitationSent = await this.invitations.sendInvitation(dto.email, dto.firstName, token);
    return { employee: await this.get(me, id), invitationSent };
  }

  async invitationLink(me: Principal, id: string): Promise<HandedLinkDto> {
    const user = await this.loadManaged(this.prisma, me, id);
    if (user.status !== 'INVITED') throw conflict('ALREADY_ACTIVE', 'This person has already set up their account.');
    const token = await this.prisma.$transaction(async (tx) => {
      await this.record(tx, user, 'employee.invitation_link_made');
      return this.invitations.issue(tx, id, 'INVITATION');
    });
    return { url: this.invitations.invitationLink(token) };
  }

  /**
   * Whoever holds the link can open the account and read what is private in it.
   * So the person is told, with a name, before anyone can have used it. What
   * they are signed in to goes on until the password is really changed.
   */
  async passwordLink(me: Principal, id: string): Promise<HandedLinkDto> {
    // Their own password is changed with the current one, or by email.
    if (id === me.userId) throw forbidden('Change your own password in Settings.', 'OWN_ACCOUNT');
    const url = await this.prisma.$transaction(async (tx) => {
      // A role given at the same moment waits for this, and then ends the link.
      await tx.$queryRaw`SELECT 1 FROM "User" WHERE "id" = ${id}::uuid FOR UPDATE`;
      const user = await this.loadManaged(tx, me, id);
      if (user.status !== 'ACTIVE') throw conflict('NOT_ACTIVE', 'Only someone with an active account can choose a new password.');
      if (!mayOpenAccountOf(me, await this.access.contextFor(tx, id))) {
        throw forbidden('This person can open things that you may not see, so they reset their password by email.', 'CONFIDENTIAL');
      }
      await this.record(tx, user, 'password.reset_link_made');
      await this.notifier.tell(tx, [id], {
        topic: 'SECURITY',
        by: me.userId,
        title: (who) => `${who} made a link to reset your password`,
        detail: 'If you did not ask for it, tell your manager or HR. Your password stays the same until the link is used.',
        link: '/settings',
      });
      return this.invitations.handedResetLink(tx, id);
    });
    return { url };
  }

  async resendInvitation(me: Principal, id: string): Promise<InvitedEmployeeDto> {
    const user = await this.loadManaged(this.prisma, me, id);
    if (user.status !== 'INVITED') throw conflict('ALREADY_ACTIVE', 'This person has already set up their account.');
    const token = await this.prisma.$transaction(async (tx) => {
      await this.record(tx, user, 'employee.invitation_resent');
      return this.invitations.issue(tx, id, 'INVITATION');
    });
    const invitationSent = await this.invitations.sendInvitation(user.email, user.profile?.firstName ?? 'there', token);
    return { employee: await this.get(me, id), invitationSent };
  }

  async updateOwn(me: Principal, dto: UpdateOwnProfileDto): Promise<EmployeeDto> {
    await this.prisma.employeeProfile.update({ where: { userId: me.userId }, data: dto });
    return this.get(me, me.userId);
  }

  async update(me: Principal, id: string, dto: UpdateEmployeeDto): Promise<EmployeeDto> {
    const { startDate, ...rest } = dto;
    await this.prisma.$transaction(async (tx) => {
      const user = await this.loadManaged(tx, me, id);
      if (dto.managerId) await this.assertManager(tx, me, id, dto.managerId);
      await tx.employeeProfile.update({
        where: { userId: id },
        data: { ...rest, ...(startDate === undefined ? {} : { startDate: startDate && new Date(startDate) }) },
      });
      // Field names only: the values are personal data and belong in the profile.
      await this.record(tx, user, 'employee.updated', { fields: Object.keys(dto) });
    });
    return this.get(me, id);
  }

  async setStatus(me: Principal, id: string, dto: SetStatusDto): Promise<EmployeeDto> {
    if (id === me.userId) throw forbidden('You cannot change the status of your own account.', 'OWN_ACCOUNT');
    await this.prisma.$transaction(async (tx) => {
      const user = await this.loadManaged(tx, me, id);
      if (dto.status === 'ACTIVE' && !user.passwordHash) {
        // Suspended before accepting: put them back to invited, not active.
        await tx.user.update({ where: { id }, data: { status: 'INVITED' } });
      } else {
        await tx.user.update({ where: { id }, data: { status: dto.status } });
      }
      if (dto.status !== 'ACTIVE') await this.sessions.revoke(tx, { userId: id }, `account_${dto.status.toLowerCase()}`);
      await this.record(tx, user, 'employee.status_changed', {
        from: user.status,
        to: dto.status,
        reason: dto.reason,
      });
    });
    return this.get(me, id);
  }

  async addMembership(me: Principal, id: string, dto: AddMembershipDto): Promise<EmployeeDto> {
    await this.prisma.$transaction(async (tx) => {
      const user = await this.load(tx, me, id);
      const scope = await this.scopes.resolve(tx, dto);
      if (!me.access.can('employee.manage', scope)) throw forbidden();
      if (dto.isPrimary) {
        // Moving someone's main position needs authority over where they are now.
        await this.assertManages(tx, me, user);
        await tx.membership.updateMany({ where: { userId: id }, data: { isPrimary: false } });
      }
      const { organisationId, departmentId = null, teamId = null } = scope;
      const existing = user.memberships.find(
        (m) => m.organisationId === organisationId && m.departmentId === departmentId && m.teamId === teamId,
      );
      if (existing && !dto.isPrimary) throw conflict('ALREADY_EXISTS', 'They already work there.');
      if (existing) {
        await tx.membership.update({ where: { id: existing.id }, data: { isPrimary: true } });
      } else {
        await tx.membership.create({
          data: { userId: id, organisationId, departmentId, teamId, isPrimary: dto.isPrimary ?? false },
        });
        await settleChannels(tx, this.live, id);
      }
      await this.audit.record(tx, {
        action: 'membership.added',
        resourceType: 'user',
        resourceId: id,
        organisationId,
        metadata: { departmentId, teamId, isPrimary: dto.isPrimary ?? false },
      });
    });
    return this.get(me, id);
  }

  /** Roles are separate: removing a membership does not remove roles held there. */
  async removeMembership(me: Principal, id: string, membershipId: string): Promise<EmployeeDto> {
    await this.prisma.$transaction(async (tx) => {
      const user = await this.load(tx, me, id);
      const membership = user.memberships.find((m) => m.id === membershipId);
      if (!membership || !me.access.can('employee.read', scopeOf(membership))) throw notFound('That membership');
      if (!me.access.can('employee.manage', scopeOf(membership))) throw forbidden();
      if (membership.isPrimary) throw conflict('PRIMARY_MEMBERSHIP', 'Make another position primary first.');
      await tx.membership.delete({ where: { id: membershipId } });
      await settleChannels(tx, this.live, id);
      await this.audit.record(tx, {
        action: 'membership.removed',
        resourceType: 'user',
        resourceId: id,
        organisationId: membership.organisationId,
        metadata: { departmentId: membership.departmentId, teamId: membership.teamId },
      });
    });
    return this.get(me, id);
  }

  async revokeSessions(me: Principal, id: string) {
    await this.prisma.$transaction(async (tx) => {
      const user = await this.load(tx, me, id);
      if (!(await this.mayRevokeSessions(tx, me, user))) throw forbidden();
      const count = await this.sessions.revoke(tx, { userId: id }, 'revoked_by_admin');
      await this.record(tx, user, 'session.revoked_all', { count });
    });
  }

  private async load(tx: Tx, me: Principal, id: string): Promise<Full> {
    // Anyone may see themselves and their own reporting line, even when a
    // manager works in an organisation they otherwise cannot see.
    const reportingLine = {
      status: 'ACTIVE' as const,
      OR: [{ directReports: { some: { userId: me.userId } } }, { profile: { managerId: me.userId } }],
    };
    const user = await tx.user.findFirst({
      where: { AND: [{ id }, { OR: [visibleTo(me), { id: me.userId }, reportingLine] }] },
      include: fullInclude,
    });
    if (!user) throw notFound('That person');
    return user;
  }

  private async loadManaged(tx: Tx, me: Principal, id: string): Promise<Full> {
    const user = await this.load(tx, me, id);
    await this.assertManages(tx, me, user);
    return user;
  }

  private async assertManages(tx: Tx, me: Principal, user: Full) {
    const primary = user.memberships.find((m) => m.isPrimary);
    if (!primary || !me.access.can('employee.manage', scopeOf(primary))) throw forbidden();
    if (user.id !== me.userId && !(await this.outranked(tx, me, user.id))) {
      throw forbidden('This person holds permissions that you do not, so you cannot change their account.', 'OUTRANKED');
    }
  }

  private async outranked(tx: Tx, me: Principal, userId: string) {
    return (await this.access.contextFor(tx, userId)).isWithin(me.access);
  }

  private async mayRevokeSessions(tx: Tx, me: Principal, user: Full) {
    const primary = user.memberships.find((m) => m.isPrimary);
    if (!primary || !me.access.can('session.revoke', scopeOf(primary))) return false;
    return this.outranked(tx, me, user.id);
  }

  /** The manager must be visible to the caller and must not create a reporting loop. */
  private async assertManager(tx: Tx, me: Principal, employeeId: string | null, managerId: string) {
    const visible = await tx.user.count({ where: { AND: [{ id: managerId }, visibleTo(me)] } });
    if (!visible) throw badRequest('INVALID_MANAGER', 'That manager was not found.');
    let cursor: string | null = managerId;
    for (let depth = 0; cursor && depth < 100; depth++) {
      if (cursor === employeeId) throw badRequest('REPORTING_LOOP', 'That would make this person their own manager.');
      const above: { managerId: string | null } | null = await tx.employeeProfile.findUnique({
        where: { userId: cursor },
        select: { managerId: true },
      });
      cursor = above?.managerId ?? null;
    }
  }

  private record(tx: Tx, user: Full, action: string, metadata?: Prisma.InputJsonObject) {
    const primary = user.memberships.find((m) => m.isPrimary);
    return this.audit.record(tx, {
      action,
      resourceType: 'user',
      resourceId: user.id,
      organisationId: primary?.organisationId,
      metadata,
    });
  }

  private async toDto(me: Principal, u: Full): Promise<EmployeeDto> {
    const own = u.id === me.userId;
    const primary = u.memberships.find((m) => m.isPrimary);
    const scope = primary && scopeOf(primary);
    const theirs = await this.access.contextFor(this.prisma, u.id);
    const within = own || theirs.isWithin(me.access);
    const manage = Boolean(scope && within && me.access.can('employee.manage', scope));
    return {
      ...toSummary(me, u),
      manager: toPersonRef(u.profile?.manager ?? null),
      directReports: u.directReports.flatMap((r) => toPersonRef(r.user) ?? []),
      details:
        u.profile && (own || seesDetails(me, u))
          ? {
              phone: u.profile.phone,
              employmentType: u.profile.employmentType,
              startDate: u.profile.startDate,
              timezone: u.profile.timezone,
              lastLoginAt: u.lastLoginAt,
              createdAt: u.createdAt,
              roles: u.roleAssignments.map((a) => ({
                id: a.id,
                role: { id: a.role.id, name: a.role.name },
                organisation: orgRef(a.organisation),
                department: ref(a.department),
                team: ref(a.team),
                includeDescendants: a.includeDescendants,
                expiresAt: a.expiresAt,
                createdAt: a.createdAt,
              })),
            }
          : null,
      actions: {
        manage,
        assignRoles: !own && me.access.hasAnywhere('role.assign'),
        revokeSessions: Boolean(scope && within && me.access.can('session.revoke', scope)),
        resetPassword: manage && !own && u.status === 'ACTIVE' && mayOpenAccountOf(me, theirs),
      },
    };
  }
}

/**
 * A link to a new password opens the whole account. So work counts here too, and
 * nobody gets into one that reads HR cases: some letters are for one reader in
 * HR only, and may be about another (ADR 0034).
 */
const mayOpenAccountOf = (me: Principal, theirs: AccessContext) => theirs.isWithin(me.access, true) && !theirs.hasAnywhere('hr_case.manage');

/** Ordinary staff see active colleagues; account states need employee.read_details. */
const visibleTo = (me: Principal): Prisma.UserWhereInput => ({
  OR: [
    { AND: [me.access.userWhere('employee.read'), { status: 'ACTIVE' }] },
    me.access.userWhere('employee.read_details'),
  ],
});

const seesDetails = (me: Principal, u: Summary) =>
  u.memberships.some((m) => me.access.can('employee.read_details', scopeOf(m)));

function toSummary(me: Principal, u: Summary | Full): EmployeeSummaryDto {
  const own = u.id === me.userId;
  return {
    id: u.id,
    firstName: u.profile?.firstName ?? '',
    lastName: u.profile?.lastName ?? '',
    jobTitle: u.profile?.jobTitle ?? '',
    email: u.email,
    staffNumber: u.profile?.staffNumber ?? '',
    workMode: u.profile?.workMode ?? 'ONSITE',
    status: own || seesDetails(me, u) ? u.status : null,
    memberships: u.memberships
      .filter((m) => own || me.access.can('employee.read', scopeOf(m)))
      .map((m) => ({
        id: m.id,
        isPrimary: m.isPrimary,
        organisation: orgRef(m.organisation),
        department: ref(m.department),
        team: ref(m.team),
      })),
  };
}

export async function nextStaffNumber(tx: Tx): Promise<string> {
  const [row] = await tx.$queryRaw<{ n: bigint }[]>`SELECT nextval('staff_number_seq') AS n`;
  return `SPT-${String(row?.n ?? 0).padStart(5, '0')}`;
}

import { Injectable } from '@nestjs/common';
import { AccessService } from '../access/access.service.js';
import type { Principal } from '../access/decorators.js';
import { AuditService } from '../audit/audit.service.js';
import { describeDevice } from '../common/device.js';
import { badRequest, forbidden, unauthorised } from '../common/errors.js';
import { requestContext } from '../common/request-context.js';
import type { ClientApp, User } from '../generated/prisma/client.js';
import { NotifierService } from '../notifications/notifier.service.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';
import type { MeDto } from './auth.dto.js';
import { InvitationService } from './invitation.service.js';
import { PasswordService } from './password.service.js';
import { type IssuedSession, SessionService } from './session.service.js';

const MAX_FAILURES = 5;
const LOCK_MS = 15 * 60_000;
const IF_NOT_YOU = 'If this was not you, change your password and tell your administrator.';

/** One message for every cause, so responses do not reveal which emails exist. */
const refused = () =>
  unauthorised('SIGN_IN_FAILED', 'Email or password is incorrect, or the account is temporarily locked.');
const invalidLink = () => badRequest('INVALID_LINK', 'This link has expired or was already used. Ask for a new one.');

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
    private readonly access: AccessService,
    private readonly invitations: InvitationService,
    private readonly audit: AuditService,
    private readonly notifier: NotifierService,
  ) {}

  async login(email: string, password: string, client: ClientApp): Promise<IssuedSession> {
    const user = await this.prisma.user.findUnique({ where: { email } });
    const passwordOk = await this.passwords.verify(user?.passwordHash, password);

    if (!user) return this.refuse(email, null, client, 'unknown_account');
    if (isLocked(user)) return this.refuse(email, user, client, 'locked');
    if (!passwordOk) return this.fail(user, client, 'wrong_password');
    if (user.status !== 'ACTIVE') return this.refuse(email, user, client, 'inactive');
    return this.succeed(user, client);
  }

  async me(me: Principal): Promise<MeDto> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: me.userId },
      include: {
        profile: true,
        memberships: {
          include: { organisation: true, department: true, team: true },
          orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
        },
      },
    });
    const ref = (x: { id: string; name: string } | null) => (x ? { id: x.id, name: x.name } : null);
    return {
      id: user.id,
      email: user.email,
      firstName: user.profile?.firstName ?? '',
      lastName: user.profile?.lastName ?? '',
      jobTitle: user.profile?.jobTitle ?? '',
      staffNumber: user.profile?.staffNumber ?? '',
      phone: user.profile?.phone ?? null,
      timezone: user.profile?.timezone ?? 'Africa/Lagos',
      memberships: user.memberships.map((m) => ({
        id: m.id,
        isPrimary: m.isPrimary,
        organisation: { id: m.organisation.id, name: m.organisation.name, colour: m.organisation.colour },
        department: ref(m.department),
        team: ref(m.team),
      })),
      permissions: me.access.permissions,
    };
  }

  listSessions(me: Principal) {
    return this.prisma.session.findMany({
      where: { userId: me.userId, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { rotatedAt: 'desc' },
      select: { id: true, client: true, ip: true, userAgent: true, createdAt: true, rotatedAt: true },
    });
  }

  async revokeOwnSession(me: Principal, id: string) {
    await this.sessions.revoke(this.prisma, { id, userId: me.userId }, 'signed_out');
  }

  async changePassword(me: Principal, current: string, next: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: me.userId } });
    if (!(await this.passwords.verify(user.passwordHash, current))) {
      throw badRequest('WRONG_PASSWORD', 'Your current password is not correct.');
    }
    this.passwords.assertAcceptable(next, user.email);
    const passwordHash = await this.passwords.hash(next);
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: user.id }, data: { passwordHash, passwordChangedAt: new Date() } });
      await this.sessions.revoke(tx, { userId: user.id, id: { not: me.sessionId } }, 'password_changed');
      await this.audit.record(tx, { action: 'password.changed', resourceType: 'user', resourceId: user.id });
      await this.warn(tx, user.id, 'Your password was changed', IF_NOT_YOU);
    });
  }

  /** The caller always answers the same way; this runs after the response is decided. */
  async requestReset(email: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { email }, include: { profile: true } });
    if (!user || user.status !== 'ACTIVE') return;
    const token = await this.prisma.$transaction((tx) => this.invitations.issue(tx, user.id, 'PASSWORD_RESET'));
    await this.invitations.sendPasswordReset(user.email, user.profile?.firstName ?? 'there', token);
  }

  async resetPassword(token: string, password: string) {
    await this.setPasswordWithToken(token, password, 'PASSWORD_RESET');
  }

  async describeInvitation(token: string) {
    const found = await this.invitations.find(this.prisma, token, 'INVITATION');
    if (!found) throw invalidLink();
    return { email: found.user.email, firstName: found.user.profile?.firstName ?? '' };
  }

  async acceptInvitation(token: string, password: string) {
    await this.setPasswordWithToken(token, password, 'INVITATION');
  }

  private async setPasswordWithToken(token: string, password: string, type: 'INVITATION' | 'PASSWORD_RESET') {
    const found = await this.invitations.find(this.prisma, token, type);
    const expectedStatus = type === 'INVITATION' ? 'INVITED' : 'ACTIVE';
    if (!found || found.user.status !== expectedStatus) throw invalidLink();
    const { user } = found;
    this.passwords.assertAcceptable(password, user.email);
    const passwordHash = await this.passwords.hash(password);
    await this.prisma.$transaction(async (tx) => {
      if (!(await this.invitations.consume(tx, found.id))) throw invalidLink();
      // Conditional on status, so someone suspended meanwhile is not reactivated.
      const { count } = await tx.user.updateMany({
        where: { id: user.id, status: expectedStatus },
        data: { passwordHash, passwordChangedAt: new Date(), status: 'ACTIVE', failedLoginCount: 0, lockedUntil: null },
      });
      if (count !== 1) throw invalidLink();
      await this.sessions.revoke(tx, { userId: user.id }, 'password_changed');
      await this.audit.record(tx, {
        action: type === 'INVITATION' ? 'invitation.accepted' : 'password.reset',
        resourceType: 'user',
        resourceId: user.id,
        actor: user,
      });
      if (type === 'PASSWORD_RESET') await this.warn(tx, user.id, 'Your password was reset', IF_NOT_YOU);
    });
  }

  private async succeed(user: User, client: ClientApp): Promise<IssuedSession> {
    if (client === 'ADMIN') {
      const entitled = await this.access.contextFor(this.prisma, user.id);
      if (!entitled.hasAnywhere('admin.access')) {
        await this.attempt(user.email, user.id, client, false, 'not_admin');
        throw forbidden('Your account does not have access to the administration portal.', 'NOT_ADMIN');
      }
    }
    return this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: new Date() },
      });
      await this.warnOfNewDevice(tx, user.id);
      const session = await this.sessions.create(tx, user.id, client);
      await tx.loginAttempt.create({ data: attemptData(user.email, user.id, client, true, 'ok') });
      return session;
    });
  }

  private async fail(user: User, client: ClientApp, reason: string): Promise<never> {
    const { failedLoginCount } = await this.prisma.user.update({
      where: { id: user.id },
      data: { failedLoginCount: { increment: 1 } },
      select: { failedLoginCount: true },
    });
    if (failedLoginCount >= MAX_FAILURES) {
      await this.prisma.$transaction(async (tx) => {
        await tx.user.update({
          where: { id: user.id },
          data: { failedLoginCount: 0, lockedUntil: new Date(Date.now() + LOCK_MS) },
        });
        await this.audit.record(tx, {
          action: 'account.locked',
          resourceType: 'user',
          resourceId: user.id,
          metadata: { reason },
        });
        const day = new Date().toISOString().slice(0, 10);
        await this.warn(tx, user.id, 'Your account was locked for 15 minutes', 'Someone entered a wrong password five times. If it was not you, tell your administrator.', `locked:${day}`);
      });
    }
    return this.refuse(user.email, user, client, reason);
  }

  private warn(tx: Tx, userId: string, title: string, detail: string, key?: string) {
    return this.notifier.tell(tx, [userId], { topic: 'SECURITY', title, detail, link: '/settings', key });
  }

  /** Not for the very first sign-in, which is always from a new device. */
  private async warnOfNewDevice(tx: Tx, userId: string) {
    const known = await tx.session.findMany({ where: { userId }, distinct: ['userAgent'], select: { userAgent: true } });
    const { ip, userAgent } = requestContext();
    const device = describeDevice(userAgent);
    if (!known.length || known.some((s) => describeDevice(s.userAgent) === device)) return;
    await this.warn(tx, userId, `New sign-in with ${device}`, `${ip ? `From ${ip}. ` : ''}${IF_NOT_YOU}`);
  }

  private async refuse(email: string, user: User | null, client: ClientApp, reason: string): Promise<never> {
    await this.attempt(email, user?.id ?? null, client, false, reason);
    throw refused();
  }

  private async attempt(email: string, userId: string | null, client: ClientApp, ok: boolean, reason: string) {
    await this.prisma.loginAttempt.create({ data: attemptData(email, userId, client, ok, reason) });
  }
}

const isLocked = (user: User) => user.lockedUntil !== null && user.lockedUntil > new Date();

function attemptData(email: string, userId: string | null, client: ClientApp, succeeded: boolean, reason: string) {
  const { ip, userAgent } = requestContext();
  return { email, userId, client, succeeded, reason, ip, userAgent };
}

import { Injectable } from '@nestjs/common';
import { AccessService } from '../access/access.service.js';
import type { Principal } from '../access/decorators.js';
import { TokenService } from '../access/token.service.js';
import { AuditService } from '../audit/audit.service.js';
import { badRequest, forbidden, unauthorised } from '../common/errors.js';
import { requestContext } from '../common/request-context.js';
import type { ClientApp, User } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { MeDto } from './auth.dto.js';
import { InvitationService } from './invitation.service.js';
import { MfaService } from './mfa.service.js';
import { PasswordService } from './password.service.js';
import { type IssuedSession, SessionService } from './session.service.js';

const MAX_FAILURES = 5;
const LOCK_MS = 15 * 60_000;

/** One message for every cause, so responses do not reveal which emails exist. */
const refused = () =>
  unauthorised('SIGN_IN_FAILED', 'Email or password is incorrect, or the account is temporarily locked.');
const invalidLink = () => badRequest('INVALID_LINK', 'This link has expired or was already used. Ask for a new one.');

export type LoginOutcome = { session: IssuedSession } | { challengeToken: string };

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
    private readonly mfa: MfaService,
    private readonly tokens: TokenService,
    private readonly access: AccessService,
    private readonly invitations: InvitationService,
    private readonly audit: AuditService,
  ) {}

  async login(email: string, password: string, client: ClientApp): Promise<LoginOutcome> {
    const user = await this.prisma.user.findUnique({ where: { email } });
    const passwordOk = await this.passwords.verify(user?.passwordHash, password);

    if (!user) return this.refuse(email, null, client, 'unknown_account');
    if (isLocked(user)) return this.refuse(email, user, client, 'locked');
    if (!passwordOk) return this.fail(user, client, 'wrong_password');
    if (user.status !== 'ACTIVE') return this.refuse(email, user, client, 'inactive');
    // The failure counter is only cleared after MFA, so a stolen password does
    // not buy unlimited guesses at the code.
    if (user.mfaEnabledAt) return { challengeToken: await this.tokens.signMfaChallenge(user.id, client) };
    return { session: await this.succeed(user, client, false) };
  }

  async completeMfa(challengeToken: string, code: string): Promise<{ session: IssuedSession; client: ClientApp }> {
    const challenge = await this.tokens.verifyMfaChallenge(challengeToken);
    const user = challenge && (await this.prisma.user.findUnique({ where: { id: challenge.sub } }));
    const changedSince = (user?.passwordChangedAt?.getTime() ?? 0) >= ((challenge?.iat ?? 0) + 1) * 1000;
    if (!challenge || !user || user.status !== 'ACTIVE' || changedSince) {
      throw unauthorised('CHALLENGE_EXPIRED', 'That took too long. Sign in again.');
    }
    if (isLocked(user)) return this.refuse(user.email, user, challenge.client, 'locked');
    if (!(await this.mfa.verify(user, code))) return this.fail(user, challenge.client, 'wrong_code');
    return { client: challenge.client, session: await this.succeed(user, challenge.client, true) };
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
      mfaEnabled: user.mfaEnabledAt !== null,
      mfaSetupRequired: me.access.withheld.size > 0,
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
    });
  }

  private async succeed(user: User, client: ClientApp, mfaVerified: boolean): Promise<IssuedSession> {
    if (client === 'ADMIN') {
      const entitled = await this.access.entitlementsOf(this.prisma, user.id);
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
      const session = await this.sessions.create(tx, user.id, client, mfaVerified);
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
      });
    }
    return this.refuse(user.email, user, client, reason);
  }

  private async refuse(email: string, user: User | null, client: ClientApp, reason: string): Promise<never> {
    await this.attempt(email, user?.id ?? null, client, false, reason);
    if (reason === 'wrong_code') throw unauthorised('INVALID_CODE', 'That code is not valid, or was already used.');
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

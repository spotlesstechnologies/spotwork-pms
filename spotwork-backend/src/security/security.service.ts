import { Injectable } from '@nestjs/common';
import type { Principal } from '../access/decorators.js';
import { type CursorQuery, cursorArgs, cursorPage } from '../common/pagination.dto.js';
import type { Prisma } from '../generated/prisma/client.js';
import { SESSION_LIMITS } from '../identity/session.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  ActiveSessionPageDto,
  AuditPageDto,
  AuditQuery,
  LoginAttemptPageDto,
  LoginAttemptQuery,
  SecuritySummaryDto,
} from './security.dto.js';

@Injectable()
export class SecurityService {
  constructor(private readonly prisma: PrismaService) {}

  async summary(me: Principal): Promise<SecuritySummaryDto> {
    const users = me.access.userWhere('security.read');
    const attempts = await this.attemptScope(me);
    const [activeSessions, failedSignIns24h, lockedAccounts, activeAccounts, accountsWithMfa] = await Promise.all([
      this.prisma.session.count({ where: { AND: [live(), { user: users }] } }),
      this.prisma.loginAttempt.count({
        where: { AND: [attempts, { succeeded: false, createdAt: { gt: new Date(Date.now() - 86_400_000) } }] },
      }),
      this.prisma.user.count({ where: { AND: [users, { lockedUntil: { gt: new Date() } }] } }),
      this.prisma.user.count({ where: { AND: [users, { status: 'ACTIVE' }] } }),
      this.prisma.user.count({ where: { AND: [users, { status: 'ACTIVE', mfaEnabledAt: { not: null } }] } }),
    ]);
    return { activeSessions, failedSignIns24h, lockedAccounts, activeAccounts, accountsWithMfa };
  }

  async loginAttempts(me: Principal, q: LoginAttemptQuery): Promise<LoginAttemptPageDto> {
    const rows = await this.prisma.loginAttempt.findMany({
      where: { AND: [await this.attemptScope(me), q.failedOnly ? { succeeded: false } : {}] },
      omit: { userId: true },
      ...cursorArgs(q),
    });
    return cursorPage(rows, q.limit);
  }

  async activeSessions(me: Principal, q: CursorQuery): Promise<ActiveSessionPageDto> {
    const rows = await this.prisma.session.findMany({
      where: { AND: [live(), { user: me.access.userWhere('security.read') }] },
      include: { user: { include: { profile: true } } },
      ...cursorArgs(q),
    });
    const page = cursorPage(rows, q.limit);
    return {
      nextCursor: page.nextCursor,
      items: page.items.map((s) => ({
        id: s.id,
        userId: s.userId,
        name: `${s.user.profile?.firstName ?? ''} ${s.user.profile?.lastName ?? ''}`.trim(),
        email: s.user.email,
        client: s.client,
        mfaVerified: s.mfaVerifiedAt !== null,
        ip: s.ip,
        userAgent: s.userAgent,
        createdAt: s.createdAt,
        rotatedAt: s.rotatedAt,
        current: s.id === me.sessionId,
      })),
    };
  }

  async auditLog(me: Principal, q: AuditQuery): Promise<AuditPageDto> {
    const visible: Prisma.AuditLogWhereInput[] = [{ organisation: me.access.organisationWhere('audit.read') }];
    if (me.access.isCompanyWide('audit.read')) visible.push({ organisationId: null });
    const rows = await this.prisma.auditLog.findMany({
      where: {
        AND: [
          { OR: visible },
          {
            action: q.action ? { startsWith: q.action } : undefined,
            actorId: q.actorId,
            organisationId: q.organisationId,
            resourceId: q.resourceId,
            createdAt: { gte: q.from && new Date(q.from), lte: q.to && new Date(q.to) },
          },
        ],
      },
      include: { organisation: { select: { name: true } } },
      ...cursorArgs(q),
    });
    const page = cursorPage(rows, q.limit);
    return {
      nextCursor: page.nextCursor,
      items: page.items.map((r) => ({
        id: r.id,
        actorId: r.actorId,
        actorEmail: r.actorEmail,
        action: r.action,
        resourceType: r.resourceType,
        resourceId: r.resourceId,
        organisationName: r.organisation?.name ?? null,
        metadata: r.metadata as Record<string, unknown>,
        ip: r.ip,
        createdAt: r.createdAt,
      })),
    };
  }

  /** Attempts on unknown emails belong to no organisation: company-wide viewers only. */
  private async attemptScope(me: Principal): Promise<Prisma.LoginAttemptWhereInput> {
    const users = await this.prisma.user.findMany({
      where: me.access.userWhere('security.read'),
      select: { id: true },
    });
    const or: Prisma.LoginAttemptWhereInput[] = [{ userId: { in: users.map((u) => u.id) } }];
    if (me.access.isCompanyWide('security.read')) or.push({ userId: null });
    return { OR: or };
  }
}

/** Not revoked, not expired and not idle: sessions that could still be refreshed. */
const live = (): Prisma.SessionWhereInput => ({
  revokedAt: null,
  expiresAt: { gt: new Date() },
  OR: (['WORKSPACE', 'ADMIN'] as const).map((client) => ({
    client,
    rotatedAt: { gt: new Date(Date.now() - SESSION_LIMITS[client].idle) },
  })),
});

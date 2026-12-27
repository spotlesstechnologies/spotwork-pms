import { Injectable } from '@nestjs/common';
import { ACCESS_TOKEN_SECONDS, TokenService } from '../access/token.service.js';
import { AuditService } from '../audit/audit.service.js';
import { randomToken, sha256 } from '../common/crypto.js';
import { conflict, unauthorised } from '../common/errors.js';
import { requestContext } from '../common/request-context.js';
import type { ClientApp } from '../generated/prisma/client.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';

const HOUR = 3_600_000;
/** The administration portal gets much shorter sessions. */
export const SESSION_LIMITS: Record<ClientApp, { absolute: number; idle: number }> = {
  WORKSPACE: { absolute: 14 * 24 * HOUR, idle: 3 * 24 * HOUR },
  ADMIN: { absolute: 12 * HOUR, idle: HOUR },
};
/** Two tabs refreshing at once is normal; later reuse of an old token is theft. */
const RACE_WINDOW_MS = 10_000;

export interface IssuedSession {
  accessToken: string;
  expiresIn: number;
  refreshToken: string;
  refreshExpiresAt: Date;
}

const ended = () => unauthorised('SESSION_ENDED', 'Your session has ended. Sign in again.');

@Injectable()
export class SessionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: TokenService,
    private readonly audit: AuditService,
  ) {}

  async create(tx: Tx, userId: string, client: ClientApp, mfaVerified: boolean): Promise<IssuedSession> {
    const secret = randomToken();
    const { ip, userAgent } = requestContext();
    const session = await tx.session.create({
      data: {
        userId,
        client,
        tokenHash: sha256(secret),
        mfaVerifiedAt: mfaVerified ? new Date() : null,
        ip,
        userAgent,
        expiresAt: new Date(Date.now() + SESSION_LIMITS[client].absolute),
      },
    });
    return this.issue(session, secret);
  }

  async refresh(refreshToken: string | undefined, client: ClientApp): Promise<IssuedSession> {
    const { id, secret } = parse(refreshToken);
    const session = await this.prisma.session.findUnique({ where: { id }, include: { user: true } });
    if (!session || session.client !== client || session.revokedAt) throw ended();

    const now = Date.now();
    const idle = now - session.rotatedAt.getTime() > SESSION_LIMITS[client].idle;
    if (idle || session.expiresAt.getTime() <= now || session.user.status !== 'ACTIVE') throw ended();

    const next = randomToken();
    const { count } = await this.prisma.session.updateMany({
      where: { id, tokenHash: sha256(secret), revokedAt: null },
      data: { tokenHash: sha256(next), previousTokenHash: sha256(secret), rotatedAt: new Date() },
    });
    if (count === 1) return this.issue(session, next);

    const latest = await this.prisma.session.findUnique({ where: { id } });
    if (latest?.previousTokenHash === sha256(secret) && now - latest.rotatedAt.getTime() < RACE_WINDOW_MS) {
      throw conflict('REFRESH_RACE', 'Another tab just refreshed this session. Try again.');
    }
    await this.prisma.$transaction(async (tx) => {
      await this.revoke(tx, { id }, 'token_reuse');
      await this.audit.record(tx, {
        action: 'session.token_reuse_detected',
        resourceType: 'session',
        resourceId: id,
        actor: { id: session.userId, email: session.user.email },
      });
    });
    throw ended();
  }

  async revokeByToken(refreshToken: string | undefined): Promise<void> {
    if (!refreshToken) return;
    const { id, secret } = parse(refreshToken);
    await this.revoke(this.prisma, { id, tokenHash: sha256(secret) }, 'signed_out');
  }

  async revoke(
    tx: Tx,
    where: { id?: string | { not: string }; userId?: string; tokenHash?: string },
    reason: string,
  ): Promise<number> {
    const { count } = await tx.session.updateMany({
      where: { ...where, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: reason },
    });
    return count;
  }

  private async issue(session: { id: string; userId: string; expiresAt: Date }, secret: string) {
    return {
      accessToken: await this.tokens.signAccess(session.userId, session.id),
      expiresIn: ACCESS_TOKEN_SECONDS,
      refreshToken: `${session.id}.${secret}`,
      refreshExpiresAt: session.expiresAt,
    };
  }
}

function parse(token: string | undefined): { id: string; secret: string } {
  const [id, secret] = (token ?? '').split('.');
  if (!id || !secret || !/^[0-9a-f-]{36}$/.test(id)) throw ended();
  return { id, secret };
}

import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { sha256 } from '../common/crypto.js';
import { forbidden, unauthorised } from '../common/errors.js';
import { requestContext } from '../common/request-context.js';
import { KEY_START, keyMayUse } from '../integrations/key-access.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AccessService } from './access.service.js';
import type { PermissionKey } from './catalog.js';
import { type AuthedRequest, IS_PUBLIC, type Principal, REQUIRED_PERMISSION } from './decorators.js';
import { TokenService } from './token.service.js';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokenService,
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    const [scheme, token] = (req.headers.authorization ?? '').split(' ');
    req.principal = scheme === 'Bearer' && token?.startsWith(KEY_START) ? await this.byKey(token, req) : await this.bySession(scheme === 'Bearer' ? token : undefined);
    const { userId, email, access } = req.principal;
    Object.assign(requestContext(), { actorId: userId, actorEmail: email });

    const permission = this.reflector.getAllAndOverride<PermissionKey | undefined>(REQUIRED_PERMISSION, targets);
    if (permission && !access.hasAnywhere(permission)) throw forbidden();
    return true;
  }

  private async bySession(token: string | undefined): Promise<Principal> {
    const claims = token ? await this.tokens.verifyAccess(token) : null;
    if (!claims) throw unauthorised('UNAUTHENTICATED', 'Sign in to continue.');

    // The token alone is not enough: the session must still be live, so that
    // signing out or suspending someone takes effect at once.
    const session = await this.prisma.session.findUnique({
      where: { id: claims.sid },
      include: { user: { select: { email: true, status: true } } },
    });
    if (!session || session.revokedAt || session.expiresAt <= new Date() || session.user.status !== 'ACTIVE') {
      throw unauthorised('SESSION_ENDED', 'Your session has ended. Sign in again.');
    }

    return {
      userId: session.userId,
      email: session.user.email,
      sessionId: session.id,
      client: session.client,
      access: await this.access.contextFor(this.prisma, session.userId),
    };
  }

  /** A program, with the rights its person has at this moment and never more. */
  private async byKey(token: string, req: AuthedRequest): Promise<Principal> {
    const now = new Date();
    const key = await this.prisma.apiKey.findUnique({ where: { hash: sha256(token) }, include: { user: { select: { email: true, status: true } } } });
    if (!key || key.revokedAt || key.expiresAt <= now || key.user.status !== 'ACTIVE') throw unauthorised('KEY_ENDED', 'This key does not work, or no longer does.');
    if (!keyMayUse(key.readOnly, req.method, req.path)) throw forbidden(key.readOnly && req.method !== 'GET' ? 'This key can only read.' : 'Keys cannot be used here.', 'KEY_NOT_ALLOWED');
    await this.prisma.apiKey.updateMany({ where: { id: key.id, OR: [{ lastUsedAt: null }, { lastUsedAt: { lt: new Date(now.getTime() - 300_000) } }] }, data: { lastUsedAt: now } });
    requestContext().viaKey = key.name;
    return { userId: key.userId, email: key.user.email, sessionId: key.id, client: 'WORKSPACE', access: await this.access.contextFor(this.prisma, key.userId) };
  }
}

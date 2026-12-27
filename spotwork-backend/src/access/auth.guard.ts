import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { forbidden, unauthorised } from '../common/errors.js';
import { requestContext } from '../common/request-context.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AccessService } from './access.service.js';
import type { PermissionKey } from './catalog.js';
import { type AuthedRequest, IS_PUBLIC, REQUIRED_PERMISSION } from './decorators.js';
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
    const claims = scheme === 'Bearer' && token ? await this.tokens.verifyAccess(token) : null;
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

    const mfaVerified = session.mfaVerifiedAt !== null;
    const access = await this.access.contextFor(session.userId, mfaVerified);
    req.principal = {
      userId: session.userId,
      email: session.user.email,
      sessionId: session.id,
      client: session.client,
      mfaVerified,
      access,
    };
    Object.assign(requestContext(), { actorId: session.userId, actorEmail: session.user.email });

    const permission = this.reflector.getAllAndOverride<PermissionKey | undefined>(REQUIRED_PERMISSION, targets);
    if (permission && !access.hasAnywhere(permission)) {
      if (access.withheld.has(permission)) {
        throw forbidden('Set up multi-factor authentication to use this.', 'MFA_REQUIRED');
      }
      throw forbidden();
    }
    return true;
  }
}

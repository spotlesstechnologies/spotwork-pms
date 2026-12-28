import { applyDecorators, createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import { ApiForbiddenResponse } from '@nestjs/swagger';
import type { Request } from 'express';
import type { ClientApp } from '../generated/prisma/client.js';
import type { AccessContext } from './access-context.js';
import type { PermissionKey } from './catalog.js';

/** The authenticated caller, attached by AuthGuard. */
export class Principal {
  userId: string;
  email: string;
  /** Of a program, the id of its key. A key reaches no route that has to do with sessions. */
  sessionId: string;
  client: ClientApp;
  access: AccessContext;
}

export type AuthedRequest = Request & { principal?: Principal };

export const IS_PUBLIC = 'spotwork:public';
export const REQUIRED_PERMISSION = 'spotwork:permission';

/** No sign-in needed. Everything else requires a session. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/**
 * The caller must hold this permission somewhere. The service must still check
 * it against the specific resource's scope.
 */
export const RequirePermission = (permission: PermissionKey) =>
  applyDecorators(
    SetMetadata(REQUIRED_PERMISSION, permission),
    ApiForbiddenResponse({ description: `Requires ${permission}` }),
  );

export const Me = createParamDecorator((_: unknown, ctx: ExecutionContext): Principal => {
  const { principal } = ctx.switchToHttp().getRequest<AuthedRequest>();
  if (!principal) throw new Error('@Me() used on a route without authentication');
  return principal;
});

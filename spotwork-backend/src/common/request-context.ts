import { AsyncLocalStorage } from 'node:async_hooks';
import type { NextFunction, Request, Response } from 'express';

/** Facts about the current request that audit records need. */
export interface RequestContext {
  ip: string | null;
  userAgent: string | null;
  actorId?: string;
  actorEmail?: string;
  /** The name of the key, when a program did it for them. */
  viaKey?: string;
}

const storage = new AsyncLocalStorage<RequestContext>();

export function requestContextMiddleware(req: Request, _res: Response, next: NextFunction) {
  storage.run({ ip: req.ip ?? null, userAgent: req.get('user-agent')?.slice(0, 300) ?? null }, next);
}

/** Empty outside a request (command line tools). */
export const requestContext = (): RequestContext => storage.getStore() ?? { ip: null, userAgent: null };

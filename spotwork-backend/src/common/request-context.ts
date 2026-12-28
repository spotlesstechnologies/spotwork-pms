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
  /** What SpotWork is doing by itself. */
  automation?: { name: string; depth: number };
}

const storage = new AsyncLocalStorage<RequestContext>();

export function requestContextMiddleware(req: Request, _res: Response, next: NextFunction) {
  storage.run({ ip: req.ip ?? null, userAgent: req.get('user-agent')?.slice(0, 300) ?? null }, next);
}

/** For work that no request started. */
export const withContext = <T>(more: Partial<RequestContext>, work: () => Promise<T>): Promise<T> => storage.run({ ip: null, userAgent: null, ...more }, work);

/** Empty outside a request (command line tools). */
export const requestContext = (): RequestContext => storage.getStore() ?? { ip: null, userAgent: null };

import { Injectable } from '@nestjs/common';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import type { Request } from 'express';
import { sha256 } from './crypto.js';

/**
 * Anonymous and sign-in traffic is limited by address. Other calls are limited
 * by access token, so one office behind a single address shares no budget.
 * Counters are per instance until Redis arrives in Phase 3 (docs/adr/0006).
 */
@Injectable()
export class RateLimitGuard extends ThrottlerGuard {
  protected override getTracker(req: Request): Promise<string> {
    const token = req.headers.authorization;
    const byAddress = !token || req.path.startsWith('/api/v1/auth/');
    return Promise.resolve(byAddress ? `ip:${req.ip}` : `token:${sha256(token)}`);
  }
}

/** For endpoints that accept a password, code or emailed token. */
export const SensitiveRateLimit = () =>
  Throttle({ default: { ttl: 60_000, limit: () => Number(process.env.RATE_LIMIT_AUTH ?? 20) } });

import { Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ENV, type Env } from '../config/env.js';
import type { ClientApp } from '../generated/prisma/client.js';

const ISSUER = 'spotwork';
export const ACCESS_TOKEN_SECONDS = 10 * 60;

/** Audiences keep the two kinds of token from being used in place of each other. */
@Injectable()
export class TokenService {
  constructor(
    private readonly jwt: JwtService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  signAccess(userId: string, sessionId: string) {
    return this.sign({ sub: userId, sid: sessionId }, 'access', ACCESS_TOKEN_SECONDS);
  }

  verifyAccess(token: string) {
    return this.verify<{ sub: string; sid: string }>(token, 'access');
  }

  /** Proves the password step passed; exchanged for a session with a TOTP code. */
  signMfaChallenge(userId: string, client: ClientApp) {
    return this.sign({ sub: userId, client }, 'mfa-challenge', 5 * 60);
  }

  verifyMfaChallenge(token: string) {
    return this.verify<{ sub: string; client: ClientApp; iat: number }>(token, 'mfa-challenge');
  }

  private sign(payload: object, audience: string, expiresIn: number) {
    return this.jwt.signAsync(payload, {
      secret: this.env.JWT_SECRET,
      algorithm: 'HS256',
      issuer: ISSUER,
      audience,
      expiresIn,
    });
  }

  private async verify<T extends object>(token: string, audience: string): Promise<T | null> {
    try {
      return await this.jwt.verifyAsync<T>(token, {
        secret: this.env.JWT_SECRET,
        algorithms: ['HS256'],
        issuer: ISSUER,
        audience,
      });
    } catch {
      return null;
    }
  }
}

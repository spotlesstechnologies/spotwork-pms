import { Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ENV, type Env } from '../config/env.js';

const ISSUER = 'spotwork';
const AUDIENCE = 'access';
export const ACCESS_TOKEN_SECONDS = 10 * 60;

@Injectable()
export class TokenService {
  constructor(
    private readonly jwt: JwtService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  signAccess(userId: string, sessionId: string) {
    return this.jwt.signAsync({ sub: userId, sid: sessionId }, {
      secret: this.env.JWT_SECRET,
      algorithm: 'HS256',
      issuer: ISSUER,
      audience: AUDIENCE,
      expiresIn: ACCESS_TOKEN_SECONDS,
    });
  }

  async verifyAccess(token: string): Promise<{ sub: string; sid: string } | null> {
    try {
      return await this.jwt.verifyAsync<{ sub: string; sid: string }>(token, {
        secret: this.env.JWT_SECRET,
        algorithms: ['HS256'],
        issuer: ISSUER,
        audience: AUDIENCE,
      });
    } catch {
      return null;
    }
  }
}

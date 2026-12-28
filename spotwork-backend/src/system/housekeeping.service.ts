import { Inject, Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { ENV, type Env } from '../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';

const EVERY = 6 * 3_600_000;
/** Addresses and devices are personal data: kept as long as a break-in may take to be noticed, and no longer. */
export const KEEP_SIGN_INS = 180;
const KEEP_LINKS = 30;

/** Removes records of signing in that nobody needs any more. The audit log is never touched. */
@Injectable()
export class HousekeepingService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger('Housekeeping');
  private timer?: NodeJS.Timeout;

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly prisma: PrismaService,
  ) {}

  onApplicationBootstrap() {
    // Tests call it themselves.
    if (this.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => void this.tidy().catch((e: unknown) => this.logger.error(e)), EVERY).unref();
  }
  onModuleDestroy() {
    clearInterval(this.timer);
  }

  async tidy(): Promise<void> {
    // The last session of each person stays: by it, a new kind of device is noticed.
    await this.prisma.$executeRaw`
      DELETE FROM "Session" s
      WHERE LEAST(s."expiresAt", COALESCE(s."revokedAt", s."expiresAt")) < now() - ${KEEP_SIGN_INS}::int * interval '1 day'
        AND EXISTS (SELECT 1 FROM "Session" later WHERE later."userId" = s."userId" AND later."id" > s."id")`;
    const before = (days: number) => new Date(Date.now() - days * 86_400_000);
    await this.prisma.loginAttempt.deleteMany({ where: { createdAt: { lt: before(KEEP_SIGN_INS) } } });
    await this.prisma.userToken.deleteMany({ where: { OR: [{ expiresAt: { lt: before(KEEP_LINKS) } }, { usedAt: { lt: before(KEEP_LINKS) } }] } });
  }
}

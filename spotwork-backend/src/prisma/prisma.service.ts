import { Inject, Injectable, OnModuleDestroy } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { requestContext } from '../common/request-context.js';
import { ENV, type Env } from '../config/env.js';
import { Prisma, PrismaClient } from '../generated/prisma/client.js';

export type Tx = Prisma.TransactionClient;

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  constructor(@Inject(ENV) env: Env) {
    // The adapter sends times without a zone, so the server must take them as UTC whatever its own setting.
    super({ adapter: new PrismaPg({ connectionString: env.DATABASE_URL, options: '-c timezone=UTC' }) });
    // What an automation does says so in the database, wherever in SpotWork it is done.
    type Work = (tx: Tx) => Promise<unknown>;
    const start = this.$transaction.bind(this) as (work: Work, options?: object) => Promise<unknown>;
    const marked = (work: Work, options?: object) => {
      const by = requestContext().automation;
      if (!by || typeof work !== 'function') return start(work, options);
      return start(async (tx) => {
        await tx.$queryRaw`SELECT set_config('spotwork.automation', ${by.name}, true), set_config('spotwork.depth', ${String(by.depth)}, true)`;
        return work(tx);
      }, options);
    };
    Object.defineProperty(this, '$transaction', { value: marked });
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}

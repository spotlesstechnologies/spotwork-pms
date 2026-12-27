import { Inject, Injectable, OnModuleDestroy } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { ENV, type Env } from '../config/env.js';
import { Prisma, PrismaClient } from '../generated/prisma/client.js';

export type Tx = Prisma.TransactionClient;

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  constructor(@Inject(ENV) env: Env) {
    // The adapter sends times without a zone, so the server must take them as UTC whatever its own setting.
    super({ adapter: new PrismaPg({ connectionString: env.DATABASE_URL, options: '-c timezone=UTC' }) });
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}

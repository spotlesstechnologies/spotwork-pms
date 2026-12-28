import { Controller, Get, HttpStatus, Inject } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { Public, RequirePermission } from '../access/decorators.js';
import { AppError } from '../common/errors.js';
import { ENV, type Env } from '../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ChecksService } from './checks.service.js';
import { HealthDto, SystemStatusDto } from './system.dto.js';

export const API_VERSION = '0.1.0';

@ApiTags('Health')
@Public()
@SkipThrottle()
@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  /** The process is running. Restart the container when this fails. */
  @Get('live')
  live(): HealthDto {
    return { status: 'ok' };
  }

  /** Able to serve traffic. Remove from the load balancer when this fails. */
  @Get('ready')
  async ready(): Promise<HealthDto> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return { status: 'ok' };
    } catch {
      throw new AppError(HttpStatus.SERVICE_UNAVAILABLE, 'NOT_READY', 'The database is not reachable.');
    }
  }
}

@ApiTags('System')
@Controller('system')
export class SystemController {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(ENV) private readonly env: Env,
    private readonly checks: ChecksService,
  ) {}

  @Get('status') @RequirePermission('system.read')
  async status(): Promise<SystemStatusDto> {
    const started = performance.now();
    const [db] = await this.prisma.$queryRaw<{ version: string; size: bigint }[]>`
      SELECT current_setting('server_version') AS version, pg_database_size(current_database()) AS size`;
    const databaseLatencyMs = Math.round((performance.now() - started) * 10) / 10;
    const [migration] = await this.prisma.$queryRaw<{ migration_name: string }[]>`
      SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL ORDER BY finished_at DESC LIMIT 1`;
    return {
      apiVersion: API_VERSION,
      nodeVersion: process.version,
      uptimeSeconds: Math.round(process.uptime()),
      memoryMb: Math.round(process.memoryUsage().rss / 1_048_576),
      databaseVersion: db?.version ?? 'unknown',
      databaseLatencyMs,
      databaseSizeMb: Math.round(Number(db?.size ?? 0) / 1_048_576),
      latestMigration: migration?.migration_name ?? null,
      mailConfigured: this.env.SMTP_URL !== '',
      checks: await this.checks.all(),
    };
  }
}

import { Controller, Get, Header, HttpStatus, Inject, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { createHash, timingSafeEqual } from 'node:crypto';
import { Public } from '../access/decorators.js';
import { AppError, notFound } from '../common/errors.js';
import { ENV, type Env } from '../config/env.js';
import { ChecksService } from './checks.service.js';
import { metricsText } from './metrics.js';
import { HealthDto } from './system.dto.js';

const hash = (s: string) => createHash('sha256').update(s).digest();

/** For a monitoring service, with a key of its own (MONITOR_TOKEN). Without one these do not exist. */
@ApiTags('Health')
@Public()
@Controller('health')
export class MonitorController {
  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly checks: ChecksService,
  ) {}

  /** 503, with what is wrong, when anything needs attention now. */
  @Get('checks')
  async look(@Req() req: Request): Promise<HealthDto> {
    this.admit(req);
    const bad = (await this.checks.all()).filter((c) => c.state === 'BAD');
    if (bad.length) throw new AppError(HttpStatus.SERVICE_UNAVAILABLE, 'NEEDS_ATTENTION', bad.map((c) => `${c.name}: ${c.detail}`).join(' '));
    return { status: 'ok' };
  }

  @Get('metrics') @Header('Content-Type', 'text/plain; version=0.0.4; charset=utf-8')
  async metrics(@Req() req: Request): Promise<string> {
    this.admit(req);
    return metricsText(await this.checks.all());
  }

  private admit(req: Request) {
    const given = req.get('authorization')?.replace(/^Bearer /, '') ?? '';
    if (!this.env.MONITOR_TOKEN || !timingSafeEqual(hash(given), hash(this.env.MONITOR_TOKEN))) throw notFound('That page');
  }
}

import { Inject, Injectable } from '@nestjs/common';
import { readFile, statfs } from 'node:fs/promises';
import { connect } from 'node:net';
import { ENV, type Env } from '../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { SystemCheckDto } from './system.dto.js';

type Finding = Omit<SystemCheckDto, 'name'>;
const ok = (detail: string): Finding => ({ state: 'OK', detail });
const off = (detail: string): Finding => ({ state: 'OFF', detail });
const bad = (detail: string): Finding => ({ state: 'BAD', detail });
const warn = (detail: string): Finding => ({ state: 'WARN', detail });
const LATE_BACKUP_HOURS = 26;

/** Whether what works in the background really does. Each is looked at anew, and none waits for another. */
@Injectable()
export class ChecksService {
  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly prisma: PrismaService,
  ) {}

  async all(): Promise<SystemCheckDto[]> {
    const checks: [string, () => Promise<Finding>][] = [
      ['Background work', () => this.background()],
      ['Email', () => this.email()],
      ['Virus scanner', () => this.scanner()],
      ['Space for files', () => this.space()],
      ['Webhooks', () => this.webhooks()],
      ['Automations', () => this.automations()],
      ['Backup', () => this.backup()],
    ];
    return Promise.all(checks.map(async ([name, look]) => ({ name, ...(await look().catch(() => bad('This could not be checked.'))) })));
  }

  private async background(): Promise<Finding> {
    const [row] = await this.prisma.$queryRaw<{ minutes: number | null }[]>`
      SELECT (EXTRACT(EPOCH FROM now() - min("createdAt")) / 60)::int AS minutes FROM "WorkEvent" WHERE "handledAt" IS NULL`;
    const minutes = row?.minutes ?? 0;
    return minutes > 10 ? bad(`Something has been waiting for ${minutes} minutes.`) : ok('Nothing is waiting.');
  }

  private async email(): Promise<Finding> {
    if (!this.env.SMTP_URL) return warn('No mail server is set. Messages are written to a folder on the server.');
    // A few minutes late is one more try.
    const late = await this.prisma.notification.count({ where: { emailAt: { not: null }, emailTries: { gte: 2 } } });
    return late ? bad(`${late} could not be sent yet.`) : ok('Everything was handed to the mail server.');
  }

  private async scanner(): Promise<Finding> {
    if (!this.env.CLAMAV_HOST) return warn('None is set. Files are kept unchecked.');
    const answer = await ask(this.env.CLAMAV_HOST, this.env.CLAMAV_PORT);
    return answer.startsWith('PONG') ? ok('It answers.') : bad('It does not answer, so no file can be uploaded.');
  }

  private async space(): Promise<Finding> {
    if (this.env.AZURE_STORAGE_CONNECTION_STRING) return ok('Files are kept in Azure.');
    const { bavail, blocks, bsize } = await statfs(this.env.STORAGE_DIR || '.');
    const free = bavail / blocks;
    const words = `${Math.round((bavail * bsize) / 1_073_741_824)} GB free, ${Math.round(free * 100)}%.`;
    return free < 0.05 ? bad(words) : free < 0.15 ? warn(words) : ok(words);
  }

  private async webhooks(): Promise<Finding> {
    const [on, failed] = await Promise.all([
      this.prisma.webhook.count({ where: { enabled: true } }),
      this.prisma.webhookDelivery.count({ where: { state: 'FAILED', createdAt: { gt: new Date(Date.now() - 86_400_000) } } }),
    ]);
    if (failed) return warn(`${failed} messages were given up in the last day.`);
    return on ? ok('Nothing was given up in the last day.') : off('None are set up.');
  }

  private async automations(): Promise<Finding> {
    const [on, failing] = await Promise.all([this.prisma.automation.count({ where: { enabledAt: { not: null } } }), this.prisma.automation.count({ where: { failures: { gt: 0 } } })]);
    if (failing) return warn(`${failing} failed the last time.`);
    return on ? ok('None is failing.') : off('None are switched on.');
  }

  /** Written by scripts/ops/backup.mjs, once a backup is complete. */
  private async backup(): Promise<Finding> {
    if (!this.env.BACKUP_STATUS_FILE) return warn('SpotWork is not told of backups. Set BACKUP_STATUS_FILE.');
    const at = await readFile(this.env.BACKUP_STATUS_FILE, 'utf8').then((t) => Date.parse((JSON.parse(t) as { finishedAt: string }).finishedAt), () => NaN);
    if (Number.isNaN(at)) return bad('There has been none yet.');
    const hours = Math.round((Date.now() - at) / 3_600_000);
    return hours > LATE_BACKUP_HOURS ? bad(`The last one was ${hours} hours ago.`) : ok(`The last one was ${hours} hours ago.`);
  }
}

/** clamd answers PONG to PING. */
const ask = (host: string, port: number) =>
  new Promise<string>((done) => {
    const socket = connect(port, host, () => socket.write('zPING\0'));
    const end = (answer: string) => {
      socket.destroy();
      done(answer);
    };
    socket.setTimeout(5_000, () => end(''));
    socket.on('data', (d) => end(d.toString()));
    socket.on('error', () => end(''));
    socket.on('close', () => end(''));
  });

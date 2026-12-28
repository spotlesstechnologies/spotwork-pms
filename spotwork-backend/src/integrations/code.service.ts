import { Inject, Injectable } from '@nestjs/common';
import type { Principal } from '../access/decorators.js';
import { AuditService } from '../audit/audit.service.js';
import { badRequest, conflict, notFound, unauthorised } from '../common/errors.js';
import { ENV, type Env } from '../config/env.js';
import type { CodeConnection, Prisma } from '../generated/prisma/client.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';
import { lockProject, visibleProjects } from '../projects/project-access.js';
import { readGitHub, readGitLab } from './code-events.js';
import type { CodeConnectionDto, CodeConnectionListDto, CodeLinkListDto, CreateCodeConnectionDto } from './personal.dto.js';
import { sharedSecret } from './secrets.js';
import { fromGitHub, fromGitLab } from './signing.js';
import { taskRefs } from './task-refs.js';

const MOST = 10;
const include = { project: { select: { name: true, organisationId: true } } } satisfies Prisma.CodeConnectionInclude;
type Row = Prisma.CodeConnectionGetPayload<{ include: typeof include }>;

/** Repositories tell SpotWork of commits and pull requests. SpotWork holds no key to any repository and reads no code. */
@Injectable()
export class CodeService {
  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(me: Principal, projectId: string): Promise<CodeConnectionListDto> {
    if (!(await this.prisma.project.count({ where: { AND: [{ id: projectId }, visibleProjects(me)] } }))) throw notFound('That project');
    const rows = await this.prisma.codeConnection.findMany({ where: { projectId }, include, orderBy: { id: 'asc' } });
    return { items: rows.map((r) => this.toDto(r)), total: rows.length };
  }

  /** For administrators: all of them, to see what is connected. */
  async all(me: Principal): Promise<CodeConnectionListDto> {
    const rows = await this.prisma.codeConnection.findMany({ where: { project: { organisation: me.access.organisationWhere('integration.manage') } }, include, orderBy: { id: 'asc' }, take: 500 });
    return { items: rows.map((r) => this.toDto(r)), total: rows.length };
  }

  async create(me: Principal, { projectId, host }: CreateCodeConnectionDto): Promise<CodeConnectionDto> {
    const row = await this.prisma.$transaction(async (tx) => {
      await lockProject(tx, me, projectId, 'manage');
      if ((await tx.codeConnection.count({ where: { projectId } })) >= MOST) throw conflict('TOO_MANY_REPOSITORIES', `A project can have ${MOST} repositories.`);
      const c = await tx.codeConnection.create({ data: { projectId, host, createdById: me.userId }, include });
      await this.record(tx, c, 'code_connection.created');
      return c;
    });
    return this.toDto(row);
  }

  async secret(me: Principal, id: string, renew: boolean): Promise<{ secret: string }> {
    return this.prisma.$transaction(async (tx) => {
      const found = await this.managed(tx, me, id);
      const c = renew ? await tx.codeConnection.update({ where: { id }, data: { secretVersion: { increment: 1 } }, include }) : found;
      await this.record(tx, c, renew ? 'code_connection.secret_renewed' : 'code_connection.secret_viewed');
      return { secret: this.secretOf(c) };
    });
  }

  async remove(me: Principal, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const c = await this.managed(tx, me, id);
      await tx.codeConnection.delete({ where: { id } });
      await this.record(tx, c, 'code_connection.deleted');
    });
  }

  async ofTask(me: Principal, taskId: string): Promise<CodeLinkListDto> {
    if (!(await this.prisma.task.count({ where: { id: taskId, project: visibleProjects(me) } }))) throw notFound('That task');
    const rows = await this.prisma.codeLink.findMany({ where: { taskId }, omit: { taskId: true, connectionId: true }, include: { connection: { select: { repository: true } } }, orderBy: [{ at: 'desc' }, { id: 'desc' }], take: 100 });
    return { items: rows.map(({ connection, ...l }) => ({ ...l, repository: connection.repository ?? '' })), total: rows.length };
  }

  /** From outside, without a session. Nothing of it is read before its signature is found to be right. */
  async receive(id: string, raw: Buffer | undefined, headers: Record<string, string | string[] | undefined>): Promise<void> {
    const c = await this.prisma.codeConnection.findUnique({ where: { id } });
    const secret = c ? this.secretOf(c) : sharedSecret(this.env.JWT_SECRET, 'code', id, 0);
    const genuine = raw && (c?.host === 'GITLAB' ? fromGitLab(secret, headers['x-gitlab-token']) : fromGitHub(secret, raw, headers['x-hub-signature-256']));
    // The same answer whether the address or the secret is wrong.
    if (!c || !genuine) throw unauthorised('BAD_SIGNATURE', 'The signature does not match.');
    let body: unknown;
    try {
      body = JSON.parse(raw.toString('utf8'));
    } catch {
      throw badRequest('INVALID_BODY', 'Choose application/json as the content type.');
    }
    const said = c.host === 'GITLAB' ? readGitLab(headers['x-gitlab-event'], body) : readGitHub(headers['x-github-event'], body);
    if (!said) throw badRequest('INVALID_BODY', 'That message could not be read.');
    await this.prisma.$transaction(async (tx) => {
      const now = new Date();
      await tx.codeConnection.update({ where: { id }, data: { repository: said.repository, lastAt: now, firstAt: c.firstAt ?? now } });
      const { key } = await tx.project.findUniqueOrThrow({ where: { id: c.projectId }, select: { key: true } });
      for (const { texts, kind, ref, ...item } of said.items) {
        // Only tasks of this project: a repository may not write to others.
        const numbers = taskRefs(...texts).filter((r) => r.key === key).map((r) => r.number);
        const tasks = numbers.length ? await tx.task.findMany({ where: { projectId: c.projectId, number: { in: numbers } }, select: { id: true } }) : [];
        for (const { id: taskId } of tasks) {
          await tx.codeLink.upsert({ where: { taskId_connectionId_kind_ref: { taskId, connectionId: id, kind, ref } }, create: { taskId, connectionId: id, kind, ref, ...item }, update: item });
        }
      }
    });
  }

  private async managed(tx: Tx, me: Principal, id: string): Promise<Row> {
    const c = await tx.codeConnection.findFirst({ where: { id, project: visibleProjects(me) }, include });
    if (!c) throw notFound('That repository');
    await lockProject(tx, me, c.projectId, 'manage');
    return c;
  }
  private secretOf = (c: CodeConnection) => sharedSecret(this.env.JWT_SECRET, 'code', c.id, c.secretVersion);
  private async record(tx: Tx, c: Row, action: string) {
    await this.audit.record(tx, { action, resourceType: 'code_connection', resourceId: c.id, organisationId: c.project.organisationId, metadata: { host: c.host, project: c.project.name } });
  }
  private toDto = (c: Row): CodeConnectionDto => ({ id: c.id, projectId: c.projectId, projectName: c.project.name, host: c.host, repository: c.repository, connectedAt: c.firstAt, lastAt: c.lastAt, address: `/api/v1/integrations/code/${c.id}` });
}

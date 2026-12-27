import { Injectable } from '@nestjs/common';
import type { Principal } from '../access/decorators.js';
import { AuditService } from '../audit/audit.service.js';
import { conflict } from '../common/errors.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';
import { lockProject } from './project-access.js';

/** Changes to how a project is planned, which only its managers make unless said otherwise. */
@Injectable()
export class PlanChange {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** Runs one change under the project's lock and records it, with whatever `work` returns. */
  async run(
    me: Principal,
    projectId: string,
    action: string,
    work: (tx: Tx) => Promise<Prisma.InputJsonObject>,
    need: 'plan' | 'contribute' = 'plan',
  ) {
    await this.prisma.$transaction(async (tx) => {
      const { project } = await lockProject(tx, me, projectId, need);
      const metadata = { key: project.key, ...(await work(tx)) };
      await this.audit.record(tx, { action, resourceType: 'project', resourceId: projectId, organisationId: project.organisationId, metadata });
    });
  }

  /** "Design" and "design" would look like the same thing. Safe under the project's lock. */
  async assertFree(table: Tx['milestone'] | Tx['label'] | Tx['sprint'] | Tx['epic'] | Tx['release'], projectId: string, name: string, except?: string) {
    const count = (table as Tx['label']).count({ where: { projectId, name: { equals: name, mode: 'insensitive' }, id: { not: except } } });
    if (await count) throw conflict('ALREADY_EXISTS', 'This project already has one with that name.');
  }
}

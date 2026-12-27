import { Injectable } from '@nestjs/common';
import type { Principal } from '../access/decorators.js';
import { AuditService } from '../audit/audit.service.js';
import { conflict, forbidden, notFound } from '../common/errors.js';
import { personRefSelect, toPersonRef } from '../common/person.dto.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { PlanChange } from './plan-change.js';
import { visibleTemplates } from './project-access.js';
import { capture } from './template-content.js';
import type { ProjectTemplateDto, SaveTemplateDto } from './templates.dto.js';

/** Projects to start from. A template is a copy: changing the project later does not change it. */
@Injectable()
export class TemplatesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly plan: PlanChange,
    private readonly audit: AuditService,
  ) {}

  async list(me: Principal): Promise<ProjectTemplateDto[]> {
    const rows = await this.prisma.projectTemplate.findMany({
      where: visibleTemplates(me),
      omit: { content: true },
      include: { organisation: true, createdBy: personRefSelect },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      take: 200,
    });
    return rows.map(({ organisation: o, ...t }) => ({
      id: t.id,
      name: t.name,
      description: t.description,
      organisation: { id: o.id, name: o.name, colour: o.colour },
      createdBy: toPersonRef(t.createdBy),
      createdAt: t.createdAt,
      taskCount: t.taskCount,
      milestoneCount: t.milestoneCount,
      canDelete: mayDelete(me, { ...t, organisation: o }),
    }));
  }

  /** Belongs to the project's organisation, where everyone who creates projects can use it. */
  async save(me: Principal, projectId: string, { includeTasks, ...dto }: SaveTemplateDto): Promise<void> {
    await this.plan.run(me, projectId, 'project.template_saved', async (tx) => {
      const { organisationId } = await tx.project.findUniqueOrThrow({ where: { id: projectId } });
      if (await tx.projectTemplate.count({ where: { organisationId, name: { equals: dto.name, mode: 'insensitive' } } })) {
        throw conflict('ALREADY_EXISTS', 'This organisation already has a template with that name.');
      }
      const content = await capture(tx, projectId, includeTasks);
      const [taskCount, milestoneCount] = [content.tasks.length, content.milestones.length];
      await tx.projectTemplate.create({
        data: { ...dto, organisationId, taskCount, milestoneCount, createdById: me.userId, content: content as unknown as Prisma.InputJsonObject },
      });
      return { name: dto.name, tasks: taskCount };
    });
  }

  async remove(me: Principal, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const found = await tx.projectTemplate.findFirst({ where: { AND: [{ id }, visibleTemplates(me)] }, omit: { content: true }, include: { organisation: true } });
      if (!found) throw notFound('That template');
      if (!mayDelete(me, found)) throw forbidden();
      await tx.projectTemplate.delete({ where: { id } });
      await this.audit.record(tx, {
        action: 'project.template_deleted',
        resourceType: 'project_template',
        resourceId: id,
        organisationId: found.organisationId,
        metadata: { name: found.name },
      });
    });
  }
}

const mayDelete = (me: Principal, t: { createdById: string | null; organisationId: string; organisation: { path: string } }) =>
  t.createdById === me.userId || me.access.can('project.manage', { organisationId: t.organisationId, organisationPath: t.organisation.path });

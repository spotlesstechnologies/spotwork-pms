import { Injectable } from '@nestjs/common';
import type { Principal } from '../access/decorators.js';
import { AuditService } from '../audit/audit.service.js';
import { badRequest, conflict, forbidden, notFound } from '../common/errors.js';
import { type CursorQuery, cursorArgs, cursorPage } from '../common/pagination.dto.js';
import { personRefSelect, toPersonRef } from '../common/person.dto.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';
import { lockProject, rightsInclude, rightsOn, visibleProjects } from '../projects/project-access.js';
import { problemOf } from './automation-rules.js';
import type { AutomationActionDto, AutomationConditionDto, AutomationDto, AutomationListDto, AutomationQuery, AutomationRunPageDto, AutomationSettingsDto, AutomationTriggerDto, CreateAutomationDto, UpdateAutomationDto } from './automations.dto.js';

const MOST = 50;
export interface Settings {
  trigger: AutomationTriggerDto;
  conditions: AutomationConditionDto[];
  actions: AutomationActionDto[];
}
export const settingsOf = (a: { trigger: unknown; conditions: unknown; actions: unknown }) => a as Settings;
const plain = <T>(value: T) => JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;

const include = (me: Principal) => ({ owner: personRefSelect, project: { include: rightsInclude(me) }, runs: { orderBy: { id: 'desc' }, take: 1, select: { createdAt: true, state: true } } }) satisfies Prisma.AutomationInclude;

/** Built by the managers of a project. Its people can see them, so nobody wonders who moved a task. */
@Injectable()
export class AutomationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(me: Principal, { projectId }: AutomationQuery): Promise<AutomationListDto> {
    if (projectId && !(await this.prisma.project.count({ where: { AND: [{ id: projectId }, visibleProjects(me)] } }))) throw notFound('That project');
    const rows = await this.prisma.automation.findMany({
      where: projectId ? { projectId } : { project: { archivedAt: null, OR: [me.access.projectWhere('project.manage'), { members: { some: { userId: me.userId, role: 'MANAGER' } } }] } },
      include: include(me),
      orderBy: [{ project: { name: 'asc' } }, { id: 'asc' }],
      take: 500,
    });
    return { items: rows.map((r) => toAutomation(me, r)), total: rows.length };
  }

  async create(me: Principal, { projectId, name, ...settings }: CreateAutomationDto): Promise<AutomationDto> {
    const id = await this.prisma.$transaction(async (tx) => {
      await lockProject(tx, me, projectId, 'plan');
      if ((await tx.automation.count({ where: { projectId } })) >= MOST) throw conflict('TOO_MANY_AUTOMATIONS', `A project can have ${MOST} automations.`);
      await this.check(tx, me, projectId, settings);
      const a = await tx.automation.create({ data: { projectId, name, ownerId: me.userId, enabledAt: new Date(), ...stored(settings) } });
      await this.record(tx, a.id, 'automation.created');
      return a.id;
    });
    return this.one(me, id);
  }

  async update(me: Principal, id: string, { version, name, enabled, settings }: UpdateAutomationDto): Promise<AutomationDto> {
    await this.prisma.$transaction(async (tx) => {
      const a = await this.open(tx, me, id, 'plan');
      if (a.version !== version) throw conflict('AUTOMATION_CHANGED', 'Someone else changed this automation meanwhile. Read it again.');
      if (settings || (enabled && !a.enabledAt)) await this.check(tx, me, a.projectId, settings ?? settingsOf(a));
      await tx.automation.update({
        where: { id },
        // Whoever changes what it does, or switches it on, answers for it from then on.
        data: { name, version: { increment: 1 }, ...(settings ? { ...stored(settings), ownerId: me.userId } : {}), ...(enabled === undefined ? {} : enabled ? { enabledAt: a.enabledAt ?? new Date(), ownerId: me.userId, failures: 0 } : { enabledAt: null }) },
      });
      await this.record(tx, id, enabled === undefined ? 'automation.updated' : enabled ? 'automation.enabled' : 'automation.disabled');
    });
    return this.one(me, id);
  }

  async remove(me: Principal, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await this.open(tx, me, id, 'manage');
      await this.record(tx, id, 'automation.deleted');
      await tx.automation.delete({ where: { id } });
    });
  }

  async runs(me: Principal, id: string, q: CursorQuery): Promise<AutomationRunPageDto> {
    if (!(await this.prisma.automation.count({ where: { id, project: visibleProjects(me) } }))) throw notFound('That automation');
    const page = cursorPage(await this.prisma.automationRun.findMany({ where: { automationId: id }, ...cursorArgs(q) }), q.limit);
    const ids = (of: 'taskId' | 'milestoneId' | 'requestId') => ({ id: { in: page.items.flatMap((r) => r[of] ?? []) } });
    const [tasks, milestones, requests] = await Promise.all([
      this.prisma.task.findMany({ where: ids('taskId'), select: { id: true, number: true, project: { select: { key: true } } } }),
      this.prisma.milestone.findMany({ where: ids('milestoneId'), select: { id: true, name: true } }),
      this.prisma.workRequest.findMany({ where: ids('requestId'), select: { id: true, number: true } }),
    ]);
    const names = new Map([...tasks.map((t) => [t.id, `${t.project.key}-${t.number}`] as const), ...milestones.map((m) => [m.id, m.name] as const), ...requests.map((r) => [r.id, `Request #${r.number}`] as const)]);
    return {
      nextCursor: page.nextCursor,
      items: page.items.map((r) => ({ id: r.id, state: r.state, about: names.get(r.taskId ?? r.milestoneId ?? r.requestId ?? '') ?? '', steps: r.steps, error: r.error, createdAt: r.createdAt, doneAt: r.doneAt })),
    };
  }

  /** Goes on after the last step that worked. */
  async again(me: Principal, runId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const run = await tx.automationRun.findFirst({ where: { id: runId, automation: { project: visibleProjects(me) } } });
      if (!run) throw notFound('That run');
      await this.open(tx, me, run.automationId, 'plan');
      const { count } = await tx.automationRun.updateMany({ where: { id: runId, state: 'FAILED' }, data: { state: 'WAITING', tries: 0, nextAt: new Date(), doneAt: null } });
      if (!count) throw conflict('NOT_FAILED', 'Only a run that failed can be tried again.');
    });
  }

  /** Everything it names must belong to the project, and the person must be allowed to use it. */
  async check(tx: Tx, me: Principal, projectId: string, { trigger, conditions, actions }: AutomationSettingsDto): Promise<void> {
    const problem = problemOf(trigger, conditions, actions);
    if (problem) throw badRequest('INVALID_AUTOMATION', problem);
    const statusIds = [...new Set([trigger.statusId, ...actions.map((a) => a.statusId)].filter((x) => x !== undefined))];
    if ((await tx.workflowStatus.count({ where: { projectId, id: { in: statusIds } } })) !== statusIds.length) throw badRequest('INVALID_AUTOMATION', 'Choose a status of this project.');
    const labelIds = [...new Set(conditions.filter((c) => c.kind === 'LABEL').flatMap((c) => c.values))];
    if (labelIds.length && (!labelIds.every((l) => UUID.test(l)) || (await tx.label.count({ where: { projectId, id: { in: labelIds } } })) !== labelIds.length)) throw badRequest('INVALID_AUTOMATION', 'Choose labels of this project.');
    const userIds = [...new Set(actions.flatMap((a) => a.userIds ?? []))];
    if ((await tx.projectMember.count({ where: { projectId, userId: { in: userIds } } })) !== userIds.length) throw badRequest('NOT_A_MEMBER', 'Choose people of this project.');
    if (trigger.requestTypeId) {
      // The project's people read the title of what was asked, so only someone who may see such requests can allow that.
      const type = await tx.requestType.findFirst({ where: { id: trigger.requestTypeId, archivedAt: null, purpose: 'GENERAL', confidential: false }, include: { organisation: true } });
      if (!type) throw badRequest('INVALID_AUTOMATION', 'Choose a kind of request that is in use and not confidential.');
      if (!me.access.can('request.manage', { organisationId: type.organisationId, organisationPath: type.organisation.path, departmentId: null })) throw forbidden('Only someone who looks after requests can use them here.');
    }
  }

  private async open(tx: Tx, me: Principal, id: string, need: 'manage' | 'plan') {
    const found = await tx.automation.findFirst({ where: { id, project: visibleProjects(me) }, select: { projectId: true } });
    if (!found) throw notFound('That automation');
    await lockProject(tx, me, found.projectId, need);
    return tx.automation.findUniqueOrThrow({ where: { id } });
  }
  private async one(me: Principal, id: string) {
    return toAutomation(me, await this.prisma.automation.findUniqueOrThrow({ where: { id }, include: include(me) }));
  }
  private async record(tx: Tx, id: string, action: string) {
    const a = await tx.automation.findUniqueOrThrow({ where: { id }, include: { project: { select: { organisationId: true, name: true } } } });
    await this.audit.record(tx, { action, resourceType: 'automation', resourceId: id, organisationId: a.project.organisationId, metadata: { name: a.name, project: a.project.name } });
  }
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const stored = ({ trigger, conditions, actions }: AutomationSettingsDto) => ({ kind: trigger.kind, trigger: plain(trigger), conditions: plain(conditions), actions: plain(actions) });

type Row = Prisma.AutomationGetPayload<{ include: ReturnType<typeof include> }>;
const toAutomation = (me: Principal, a: Row): AutomationDto => {
  const { trigger, conditions, actions } = settingsOf(a);
  return { id: a.id, projectId: a.projectId, projectName: a.project.name, name: a.name, owner: toPersonRef(a.owner), trigger, conditions, actions, version: a.version, enabled: a.enabledAt !== null, failures: a.failures, lastRunAt: a.runs[0]?.createdAt ?? null, lastState: a.runs[0]?.state ?? null, canEdit: rightsOn(me, a.project).canManage && !a.project.archivedAt };
};

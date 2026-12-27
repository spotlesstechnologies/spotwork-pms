import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Principal } from '../access/decorators.js';
import { badRequest, conflict } from '../common/errors.js';
import type { Tx } from '../prisma/prisma.service.js';
import { PlanChange } from './plan-change.js';
import { sameOutcome, workflowProblem } from './workflow-rules.js';
import type { SaveWorkflowDto } from './workflow.dto.js';

@Injectable()
export class WorkflowService {
  constructor(private readonly plan: PlanChange) {}

  /** Replaces the whole workflow at once, so it is never seen half changed. */
  async save(me: Principal, projectId: string, { version, statuses, replacements = [] }: SaveWorkflowDto): Promise<void> {
    await this.plan.run(me, projectId, 'project.workflow_changed', async (tx) => {
      const { count } = await tx.project.updateMany({
        where: { id: projectId, workflowVersion: version },
        data: { workflowVersion: { increment: 1 } },
      });
      if (!count) throw conflict('WORKFLOW_CHANGED', 'Someone else has just changed this workflow. Discard your changes to see theirs, then try again.');
      const problem = workflowProblem(statuses);
      if (problem) throw badRequest('INVALID_WORKFLOW', problem);

      const before = await tx.workflowStatus.findMany({
        where: { projectId },
        include: { _count: { select: { tasks: true } } },
        orderBy: { position: 'asc' },
      });
      const old = new Map(before.map((s) => [s.id, s]));
      for (const s of statuses) {
        const was = old.get(s.key);
        if (was && !sameOutcome(was.category, s.category)) {
          throw badRequest('OUTCOME_FIXED', `${was.name} cannot switch between open, finished and cancelled. Add another status and delete this one.`);
        }
      }
      const ids = new Map(statuses.map((s) => [s.key, old.has(s.key) ? s.key : (randomUUID() as string)]));

      // Names are unique in a project, so free them all before giving them out again.
      await tx.$executeRaw`UPDATE "WorkflowStatus" SET "name" = "id"::text WHERE "projectId" = ${projectId}::uuid`;
      for (const [position, { key, name, category }] of statuses.entries()) {
        const id = ids.get(key)!;
        await tx.workflowStatus.upsert({ where: { id }, create: { id, projectId, name, category, position }, update: { name, category, position } });
      }

      const removed = before.filter((s) => !ids.has(s.id));
      let tasksMoved = 0;
      for (const from of removed) {
        if (from._count.tasks) {
          const to = statuses.find((s) => s.key === replacements.find((r) => r.from === from.id)?.to);
          if (!to) throw conflict('STATUS_IN_USE', `${from.name} still has tasks. Choose where they should go.`);
          if (!sameOutcome(from.category, to.category)) {
            throw badRequest('OUTCOME_FIXED', `Tasks in ${from.name} cannot go to ${to.name}. That would finish, cancel or reopen them.`);
          }
          await this.moveTasks(tx, me, from, { id: ids.get(to.key)!, name: to.name });
          tasksMoved += from._count.tasks;
        }
        await tx.workflowStatus.delete({ where: { id: from.id } });
      }

      await tx.workflowTransition.deleteMany({ where: { from: { projectId } } });
      await tx.workflowTransition.createMany({
        data: statuses.flatMap((s) => s.next.map((k) => ({ fromId: ids.get(s.key)!, toId: ids.get(k)! }))),
      });
      return { statuses: statuses.map((s) => s.name), deleted: removed.map((s) => s.name), tasksMoved };
    });
  }

  /** To the end of another column, in the order they had. */
  private async moveTasks(tx: Tx, me: Principal, from: { id: string; name: string }, to: { id: string; name: string }) {
    const { _max } = await tx.task.aggregate({ where: { statusId: to.id }, _max: { position: true } });
    const tasks = await tx.task.findMany({ where: { statusId: from.id }, orderBy: [{ position: 'asc' }, { id: 'asc' }], select: { id: true } });
    const ids = tasks.map((t) => t.id);
    await tx.$executeRaw`
      UPDATE "Task" t SET "statusId" = ${to.id}::uuid, "position" = v.ord + ${_max.position ?? 0}::int, "updatedAt" = now()
      FROM unnest(${ids}::uuid[]) WITH ORDINALITY AS v(id, ord)
      WHERE t."id" = v.id`;
    await tx.taskActivity.createMany({ data: ids.map((taskId) => ({ taskId, actorId: me.userId, field: 'status', from: from.name, to: to.name })) });
  }
}

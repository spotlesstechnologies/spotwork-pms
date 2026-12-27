import { today } from '../common/company-day.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { Tx } from '../prisma/prisma.service.js';

export interface Measure {
  totalPoints: number;
  donePoints: number;
  totalTasks: number;
  doneTasks: number;
}
interface LiveMeasure extends Measure {
  unestimatedTasks: number;
}
export const NOTHING: LiveMeasure = { totalPoints: 0, donePoints: 0, totalTasks: 0, doneTasks: 0, unestimatedTasks: 0 };

export const runningSprint = { startedAt: { not: null }, completedAt: null } satisfies Prisma.SprintWhereInput;

/** What each sprint holds now. Cancelled tasks do not count. */
export async function measure(tx: Tx, sprintIds: string[]): Promise<Map<string, LiveMeasure>> {
  if (!sprintIds.length) return new Map();
  const rows = await tx.$queryRaw<(LiveMeasure & { sprintId: string })[]>`
    SELECT t."sprintId",
      coalesce(sum(t."points"), 0)::int AS "totalPoints",
      coalesce(sum(t."points") FILTER (WHERE s."category" = 'DONE'), 0)::int AS "donePoints",
      count(*)::int AS "totalTasks",
      count(*) FILTER (WHERE s."category" = 'DONE')::int AS "doneTasks",
      count(*) FILTER (WHERE t."points" IS NULL)::int AS "unestimatedTasks"
    FROM "Task" t JOIN "WorkflowStatus" s ON s."id" = t."statusId"
    WHERE t."sprintId" = ANY(${sprintIds}::uuid[]) AND s."category" <> 'CANCELLED'
    GROUP BY t."sprintId"`;
  return new Map(rows.map(({ sprintId, ...m }) => [sprintId, m]));
}

/**
 * Notes where the project's running sprint stands today. Call it at the end of
 * every change that could affect one, while still holding the project's lock.
 */
export async function recordSprintDay(tx: Tx, projectId: string): Promise<void> {
  const sprint = await tx.sprint.findFirst({ where: { projectId, ...runningSprint }, select: { id: true } });
  if (!sprint) return;
  const { totalPoints, donePoints, totalTasks, doneTasks } = (await measure(tx, [sprint.id])).get(sprint.id) ?? NOTHING;
  const now: Measure = { totalPoints, donePoints, totalTasks, doneTasks };
  const date = today();
  await tx.sprintDay.upsert({
    where: { sprintId_date: { sprintId: sprint.id, date } },
    create: { sprintId: sprint.id, date, ...now },
    update: now,
  });
}

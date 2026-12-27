import { randomUUID } from 'node:crypto';
import { today } from '../common/company-day.js';
import type { Prisma, StatusCategory } from '../generated/prisma/client.js';
import type { Tx } from '../prisma/prisma.service.js';

/** The workflow every new project starts with: each status, and where it may go next. */
const DEFAULT_WORKFLOW: [name: string, category: StatusCategory, next: string[]][] = [
  ['Backlog', 'BACKLOG', ['To Do', 'In Progress', 'Cancelled']],
  ['To Do', 'TODO', ['Backlog', 'In Progress', 'Blocked', 'Cancelled']],
  ['In Progress', 'ACTIVE', ['To Do', 'Blocked', 'Under Review', 'Testing', 'Completed', 'Cancelled']],
  ['Blocked', 'ACTIVE', ['To Do', 'In Progress', 'Cancelled']],
  ['Under Review', 'ACTIVE', ['In Progress', 'Blocked', 'Testing', 'Approved', 'Cancelled']],
  ['Testing', 'ACTIVE', ['In Progress', 'Blocked', 'Under Review', 'Approved', 'Cancelled']],
  ['Approved', 'ACTIVE', ['In Progress', 'Completed', 'Cancelled']],
  ['Completed', 'DONE', ['Reopened']],
  ['Reopened', 'TODO', ['To Do', 'In Progress', 'Blocked', 'Cancelled']],
  ['Cancelled', 'CANCELLED', ['Backlog']],
];

/** Returns the new status ids by name. */
export async function createDefaultWorkflow(tx: Tx, projectId: string): Promise<Map<string, string>> {
  const ids = new Map(DEFAULT_WORKFLOW.map(([name]) => [name, randomUUID() as string]));
  await tx.workflowStatus.createMany({
    data: DEFAULT_WORKFLOW.map(([name, category], position) => ({ id: ids.get(name)!, projectId, name, category, position })),
  });
  await tx.workflowTransition.createMany({
    data: DEFAULT_WORKFLOW.flatMap(([name, , next]) => next.map((to) => ({ fromId: ids.get(name)!, toId: ids.get(to)! }))),
  });
  return ids;
}

export const CLOSED: StatusCategory[] = ['DONE', 'CANCELLED'];
export const isClosed = (category: StatusCategory) => CLOSED.includes(category);
export const openTask = { status: { category: { notIn: CLOSED } } } satisfies Prisma.TaskWhereInput;

/** Open work that cannot go on: it is in a status called Blocked, or waits for an unfinished task. */
export const blockedTask = {
  ...openTask,
  OR: [{ status: { name: { equals: 'Blocked', mode: 'insensitive' } } }, { blockedBy: { some: { blocker: openTask } } }],
} satisfies Prisma.TaskWhereInput;
/**
 * Every task that was not cancelled is in exactly one of these, so their counts add up.
 * Being overdue is about the date, and so is counted apart.
 */
export const TASK_GROUPS = {
  COMPLETED: { status: { category: 'DONE' } },
  IN_PROGRESS: { status: { category: 'ACTIVE' }, NOT: blockedTask },
  PENDING: { status: { category: { in: ['BACKLOG', 'TODO'] } }, NOT: blockedTask },
  BLOCKED: blockedTask,
} satisfies Record<string, Prisma.TaskWhereInput>;
export type TaskGroup = keyof typeof TASK_GROUPS;

/** Due yesterday or earlier. Work due today is not late yet. */
export const overdueTask = () => ({ ...openTask, dueDate: { lt: today() } }) satisfies Prisma.TaskWhereInput;

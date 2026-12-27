import { randomUUID } from 'node:crypto';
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

/** The company's calendar date, as the UTC midnight that date columns use. */
export const today = () => new Date(new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos' }).format(new Date()));
/** Due yesterday or earlier. Work due today is not late yet. */
export const overdueTask = () => ({ ...openTask, dueDate: { lt: today() } }) satisfies Prisma.TaskWhereInput;

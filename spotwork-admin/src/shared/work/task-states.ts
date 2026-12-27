export const TASK_STATES = ['OPEN', 'DUE_TODAY', 'OVERDUE', 'UPCOMING', 'UNASSIGNED', 'IN_PROGRESS', 'PENDING', 'BLOCKED', 'COMPLETED', 'KEPT', 'CLOSED'] as const;
/** Empty shows every task. */
export type TaskState = (typeof TASK_STATES)[number] | '';

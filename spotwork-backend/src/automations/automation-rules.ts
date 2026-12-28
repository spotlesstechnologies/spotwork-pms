import { addDays, dayOf, startOf } from '../common/company-day.js';
import type { AutomationActionDto, AutomationActionKind, AutomationConditionDto, AutomationTriggerDto } from './automations.dto.js';

/** Automations may set each other off, but not for ever. */
export const DEEPEST = 3;

export const hasTask = (kind: AutomationTriggerDto['kind']) => kind.startsWith('task.');

const NEEDS_TASK: AutomationActionKind[] = ['ASSIGN', 'STATUS', 'PRIORITY', 'COMMENT'];

/** What is missing or makes no sense, in words for whoever built it, or null. Whether people and statuses exist is checked elsewhere. */
export function problemOf(trigger: AutomationTriggerDto, conditions: AutomationConditionDto[], actions: AutomationActionDto[]): string | null {
  if (['task.dueSoon', 'task.overdue', 'task.blocked'].includes(trigger.kind) && !trigger.days) return 'Say how many days.';
  if (trigger.kind === 'request.approved' && !trigger.requestTypeId) return 'Choose the kind of request.';
  if (trigger.kind === 'schedule') {
    if (!trigger.repeat || trigger.hour === undefined) return 'Say when it should run.';
    if (trigger.repeat === 'WEEKLY' && !trigger.weekday) return 'Choose the day of the week.';
  }
  const task = hasTask(trigger.kind);
  if (conditions.length && !task) return 'Conditions are about a task, and nothing here has one.';
  for (const c of conditions) {
    if (c.kind === 'ASSIGNED' && !(c.values.length === 1 && ['yes', 'no'].includes(c.values[0]!))) return 'Say whether someone must have the task.';
  }
  for (const a of actions) {
    if (NEEDS_TASK.includes(a.kind) && !task) return 'That can only be done when it starts with a task.';
    if (a.kind === 'ASSIGN' && !a.userIds?.length) return 'Choose who gets the task.';
    if (a.kind === 'STATUS' && !a.statusId) return 'Choose the status to move to.';
    if (a.kind === 'PRIORITY' && !a.priority) return 'Choose the priority.';
    if (['COMMENT', 'NOTIFY', 'CREATE_TASK'].includes(a.kind) && !a.text) return 'Write the words.';
    if (a.kind === 'NOTIFY' || a.kind === 'SUMMARY') {
      if (!a.audience) return 'Choose who is told.';
      if (a.audience === 'PEOPLE' && !a.userIds?.length) return 'Choose who is told.';
      if (!task && (a.audience === 'ASSIGNEES' || a.audience === 'CREATOR')) return 'Without a task, nobody has or created it. Choose others to tell.';
    }
  }
  return null;
}

export interface TaskFacts {
  priority: string;
  type: string;
  labelIds: string[];
  assigned: boolean;
}
/** All conditions must hold. */
export const holds = (conditions: AutomationConditionDto[], t: TaskFacts): boolean =>
  conditions.every(({ kind, values }) => {
    if (kind === 'PRIORITY') return values.includes(t.priority);
    if (kind === 'TYPE') return values.includes(t.type);
    if (kind === 'LABEL') return values.some((v) => t.labelIds.includes(v));
    return t.assigned === (values[0] === 'yes');
  });

/** Words in braces become what they stand for. Unknown ones stay, so that a mistake can be seen. */
export const fill = (text: string, facts: Record<string, string | undefined>) => text.replace(/\{(\w+)\}/g, (all, name: string) => facts[name] ?? all);

/** The last moment a schedule was due, looking back one day only: after a longer outage it waits for the next. */
export function lastDue({ repeat, weekday, hour }: Pick<AutomationTriggerDto, 'repeat' | 'weekday' | 'hour'>, now: Date): Date | null {
  for (const back of [0, 1]) {
    const day = addDays(dayOf(now), -back);
    const at = new Date(startOf(day).getTime() + (hour ?? 0) * 3_600_000);
    const n = day.getUTCDay() || 7;
    const right = repeat === 'WEEKDAYS' ? n <= 5 : repeat === 'WEEKLY' ? n === weekday : day.getUTCDate() === 1;
    if (right && at <= now) return at;
  }
  return null;
}

import type { Schemas } from '../lib/api';
import { fullName, label, plural } from '../lib/format';

export type Trigger = Schemas['AutomationTriggerDto'];
export type Condition = Schemas['AutomationConditionDto'];
export type Action = Schemas['AutomationActionDto'];
export interface Settings {
  trigger: Trigger;
  conditions: Condition[];
  actions: Action[];
}
/** What is needed of a project to put ids into words. */
export type Names = Pick<Schemas['ProjectDto'], 'statuses' | 'labels' | 'members'>;

export const TRIGGERS: Record<Trigger['kind'], string> = {
  'task.created': 'A task is created',
  'task.status': 'A task moves to a status',
  'task.assignees': 'Someone is given a task',
  'task.dueSoon': 'A due date comes near',
  'task.overdue': 'A task is overdue',
  'task.blocked': 'A task stays blocked',
  'milestone.late': 'A milestone is late',
  'request.approved': 'A request is approved',
  schedule: 'At a set time',
};
export const CONDITIONS: Record<Condition['kind'], string> = { PRIORITY: 'The priority is', TYPE: 'The type is', LABEL: 'It has the label', ASSIGNED: 'Someone has the task' };
export const ACTIONS: Record<Action['kind'], string> = {
  ASSIGN: 'Give the task to people',
  STATUS: 'Move the task',
  PRIORITY: 'Set the priority',
  COMMENT: 'Write a comment',
  NOTIFY: 'Tell people',
  CREATE_TASK: 'Create a task',
  SUMMARY: 'Send a summary of the project',
};
export const AUDIENCES: Record<NonNullable<Action['audience']>, string> = { ASSIGNEES: 'whoever has the task', CREATOR: 'whoever created the task', MANAGERS: 'the project’s managers', OWNER: 'the project’s owner', PEOPLE: 'chosen people' };
export const REPEATS: Record<NonNullable<Trigger['repeat']>, string> = { WEEKDAYS: 'Every working day', WEEKLY: 'Every week', MONTHLY: 'On the first of each month' };
export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export const aboutTask = (kind: Trigger['kind']) => kind.startsWith('task.');
export const NEEDS_TASK: Action['kind'][] = ['ASSIGN', 'STATUS', 'PRIORITY', 'COMMENT'];
export const needsTask = (audience: Action['audience']) => audience === 'ASSIGNEES' || audience === 'CREATOR';
export const clock = (hour: number) => `${String(hour).padStart(2, '0')}:00`;

const either = (words: string[]) => (words.length > 1 ? `${words.slice(0, -1).join(', ')} or ${words.at(-1)}` : (words[0] ?? ''));
const statusName = (id: string | undefined, names?: Names) => names?.statuses.find((s) => s.id === id)?.name;
const people = (ids: string[] = [], names?: Names) => {
  const known = ids.flatMap((id) => names?.members.filter((m) => m.id === id).map(fullName) ?? []);
  return known.length === ids.length && known.length <= 3 ? known.join(', ') : plural(ids.length, 'person', 'people');
};

export function whenWords(t: Trigger, names?: Names): string {
  const days = plural(t.days ?? 1, 'day');
  if (t.kind === 'task.status') return t.statusId ? `A task moves to ${statusName(t.statusId, names) ?? 'a chosen status'}` : 'A task moves to another status';
  if (t.kind === 'task.dueSoon') return `A task is due within ${days}`;
  if (t.kind === 'task.overdue') return `A task is ${days} overdue`;
  if (t.kind === 'task.blocked') return `A task is blocked and nothing happens for ${days}`;
  if (t.kind === 'schedule') return `${t.repeat === 'WEEKLY' ? `Every ${WEEKDAYS[(t.weekday ?? 1) - 1]}` : REPEATS[t.repeat ?? 'WEEKDAYS']} at ${clock(t.hour ?? 0)}`;
  return TRIGGERS[t.kind];
}

export function conditionWords({ kind, values }: Condition, names?: Names): string {
  if (kind === 'ASSIGNED') return values[0] === 'no' ? 'Nobody has the task' : CONDITIONS.ASSIGNED;
  const words = kind === 'LABEL' ? values.map((v) => names?.labels.find((l) => l.id === v)?.name ?? 'a chosen label') : values.map((v) => label(v).toLowerCase());
  return `${CONDITIONS[kind]} ${either(words)}`;
}

export function actionWords(a: Action, names?: Names): string {
  if (a.kind === 'ASSIGN') return `Give the task to ${people(a.userIds, names)}`;
  if (a.kind === 'STATUS') return `Move the task to ${statusName(a.statusId, names) ?? 'a chosen status'}`;
  if (a.kind === 'PRIORITY') return `Set the priority to ${label(a.priority ?? 'MEDIUM').toLowerCase()}`;
  if (a.kind === 'COMMENT') return `Comment “${a.text}”`;
  if (a.kind === 'CREATE_TASK') return `Create the task “${a.text}”${a.userIds?.length ? ` for ${people(a.userIds, names)}` : ''}`;
  const who = a.audience === 'PEOPLE' ? people(a.userIds, names) : AUDIENCES[a.audience ?? 'MANAGERS'];
  return a.kind === 'SUMMARY' ? `Send a summary to ${who}` : `Tell ${who} “${a.text}”`;
}

/** After another start is chosen: what makes no sense any more goes. */
export function startWith(s: Settings, trigger: Trigger): Settings {
  if (aboutTask(trigger.kind)) return { ...s, trigger };
  const actions = s.actions.filter((a) => !NEEDS_TASK.includes(a.kind)).map((a) => (needsTask(a.audience) ? { ...a, audience: 'MANAGERS' as const } : a));
  return { trigger, conditions: [], actions };
}

export interface Template extends Settings {
  name: string;
  about: string;
  /** Uses requests, which not every manager may. */
  requests?: boolean;
}
const tell = (audience: Action['audience'], text: string): Action => ({ kind: 'NOTIFY', audience, text });
/** Starting points. People, statuses and labels are chosen in the builder. */
export function templates({ statuses }: Pick<Names, 'statuses'>): Template[] {
  const status = (...words: RegExp[]) => words.flatMap((w) => statuses.filter((s) => w.test(s.name)))[0]?.id;
  return [
    { name: 'Warn before a deadline', about: 'Whoever has a task hears of it two days before it is due.', trigger: { kind: 'task.dueSoon', days: 2 }, conditions: [], actions: [tell('ASSIGNEES', '{task} is due soon')] },
    { name: 'Escalate overdue tasks', about: 'After three days the task becomes urgent and the managers are told.', trigger: { kind: 'task.overdue', days: 3 }, conditions: [], actions: [{ kind: 'PRIORITY', priority: 'URGENT' }, tell('MANAGERS', '{task} is overdue')] },
    { name: 'Tell QA when development is done', about: 'The testers hear of a task as soon as it can be tested.', trigger: { kind: 'task.status', statusId: status(/test|qa/i, /review/i) }, conditions: [], actions: [tell('PEOPLE', '{task} is ready to be tested')] },
    { name: 'Tell developers when a design is approved', about: 'Add a condition for the label your designs have.', trigger: { kind: 'task.status', statusId: status(/approved/i) }, conditions: [], actions: [tell('PEOPLE', 'The design {task} is approved')] },
    { name: 'Report blockers that stay', about: 'The managers are told when a blocked task has not moved for two days.', trigger: { kind: 'task.blocked', days: 2 }, conditions: [], actions: [tell('MANAGERS', '{task} is still blocked')] },
    { name: 'Report late milestones', about: 'The managers are told the day after a milestone was due.', trigger: { kind: 'milestone.late' }, conditions: [], actions: [tell('MANAGERS', '{milestone} is late')] },
    { name: 'Give out a regular task', about: 'A new task every Monday, for the people you choose.', trigger: { kind: 'schedule', repeat: 'WEEKLY', weekday: 1, hour: 8 }, conditions: [], actions: [{ kind: 'CREATE_TASK', text: 'Weekly check', dueInDays: 4 }] },
    { name: 'Weekly summary', about: 'Open, overdue, blocked and finished tasks, every Friday afternoon.', trigger: { kind: 'schedule', repeat: 'WEEKLY', weekday: 5, hour: 16 }, conditions: [], actions: [{ kind: 'SUMMARY', audience: 'MANAGERS' }] },
    { name: 'Remind of daily reports', about: 'The people you choose are reminded on working days.', trigger: { kind: 'schedule', repeat: 'WEEKDAYS', hour: 16 }, conditions: [], actions: [tell('PEOPLE', 'Please send your daily report')] },
    { name: 'Create tasks from approved requests', about: 'An approved request becomes a task here.', requests: true, trigger: { kind: 'request.approved' }, conditions: [], actions: [{ kind: 'CREATE_TASK', text: '{request}' }] },
  ];
}

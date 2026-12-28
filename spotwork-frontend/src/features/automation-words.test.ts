import { expect, test } from 'vitest';
import { actionWords, conditionWords, startWith, templates, whenWords, type Names } from '@/shared/work/automation-words';

const names = {
  statuses: [{ id: 's1', name: 'Code Review' }, { id: 's2', name: 'Testing' }],
  labels: [{ id: 'l1', name: 'design' }],
  members: [{ id: 'p1', firstName: 'Seun', lastName: 'Alabi' }],
} as unknown as Names;

test('a rule reads as a sentence, and never shows an id', () => {
  expect(whenWords({ kind: 'task.status', statusId: 's2' }, names)).toBe('A task moves to Testing');
  expect(whenWords({ kind: 'task.status', statusId: 'gone' }, names)).toBe('A task moves to a chosen status');
  expect(whenWords({ kind: 'schedule', repeat: 'WEEKLY', weekday: 5, hour: 9 })).toBe('Every Friday at 09:00');
  expect(conditionWords({ kind: 'PRIORITY', values: ['LOW', 'HIGH', 'URGENT'] })).toBe('The priority is low, high or urgent');
  expect(conditionWords({ kind: 'LABEL', values: ['l1'] }, names)).toBe('It has the label design');
  expect(actionWords({ kind: 'ASSIGN', userIds: ['p1'] }, names)).toBe('Give the task to Seun Alabi');
  expect(actionWords({ kind: 'ASSIGN', userIds: ['p1', 'gone'] }, names)).toBe('Give the task to 2 people');
});

test('without a task, what needs one goes', () => {
  const s = { trigger: { kind: 'task.created' as const }, conditions: [{ kind: 'TYPE' as const, values: ['BUG'] }], actions: [{ kind: 'COMMENT' as const, text: 'Hi' }, { kind: 'NOTIFY' as const, audience: 'ASSIGNEES' as const, text: 'Hi' }] };
  expect(startWith(s, { kind: 'milestone.late' })).toEqual({ trigger: { kind: 'milestone.late' }, conditions: [], actions: [{ kind: 'NOTIFY', audience: 'MANAGERS', text: 'Hi' }] });
  expect(startWith(s, { kind: 'task.assignees' }).actions).toHaveLength(2);
});

test('a template finds the status for testing before the one for review', () => {
  expect(templates(names).find((t) => t.name.startsWith('Tell QA'))!.trigger.statusId).toBe('s2');
});

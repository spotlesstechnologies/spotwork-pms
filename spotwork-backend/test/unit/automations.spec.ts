import { expect, it } from 'vitest';
import { fill, holds, lastDue, problemOf } from '../../src/automations/automation-rules.js';

it('explains what is missing', () => {
  const comment = { kind: 'COMMENT' as const, text: 'Well done' };
  expect(problemOf({ kind: 'task.created' }, [], [comment])).toBeNull();
  expect(problemOf({ kind: 'task.overdue' }, [], [comment])).toBe('Say how many days.');
  expect(problemOf({ kind: 'schedule', repeat: 'WEEKLY', hour: 8 }, [], [])).toBe('Choose the day of the week.');
  expect(problemOf({ kind: 'schedule', repeat: 'WEEKDAYS', hour: 8 }, [], [comment])).toContain('starts with a task');
  expect(problemOf({ kind: 'milestone.late' }, [], [{ kind: 'NOTIFY', audience: 'ASSIGNEES', text: 'Late' }])).toContain('Without a task');
  expect(problemOf({ kind: 'milestone.late' }, [{ kind: 'TYPE', values: ['BUG'] }], [{ kind: 'SUMMARY', audience: 'OWNER' }])).toContain('Conditions');
});

it('needs every condition, and one value of each', () => {
  const task = { priority: 'HIGH', type: 'BUG', labelIds: ['a'], assigned: false };
  expect(holds([], task)).toBe(true);
  expect(holds([{ kind: 'PRIORITY', values: ['HIGH', 'URGENT'] }, { kind: 'LABEL', values: ['a', 'b'] }, { kind: 'ASSIGNED', values: ['no'] }], task)).toBe(true);
  expect(holds([{ kind: 'PRIORITY', values: ['HIGH'] }, { kind: 'TYPE', values: ['TASK'] }], task)).toBe(false);
});

it('fills in words and leaves mistakes to be seen', () => {
  expect(fill('{task} in {project}, {tsk}', { task: 'EAT-4', project: 'Checkout' })).toBe('EAT-4 in Checkout, {tsk}');
});

it('knows when a schedule was last due, in Lagos', () => {
  const at = (s: string) => new Date(s);
  // Monday 4 January 2027, 08:00 in Lagos is 07:00 UTC.
  const monday = { repeat: 'WEEKLY' as const, weekday: 1, hour: 8 };
  expect(lastDue(monday, at('2027-01-04T06:59:00Z'))).toBeNull();
  expect(lastDue(monday, at('2027-01-04T07:00:00Z'))).toEqual(at('2027-01-04T07:00:00Z'));
  expect(lastDue(monday, at('2027-01-05T05:00:00Z'))).toEqual(at('2027-01-04T07:00:00Z'));
  expect(lastDue(monday, at('2027-01-06T05:00:00Z'))).toBeNull();
  expect(lastDue({ repeat: 'WEEKDAYS', hour: 0 }, at('2027-01-03T10:00:00Z'))).toBeNull();
  expect(lastDue({ repeat: 'MONTHLY', hour: 9 }, at('2027-02-01T08:30:00Z'))).toEqual(at('2027-02-01T08:00:00Z'));
});

import { describe, expect, it } from 'vitest';
import { sameOutcome, type Step, workflowProblem } from '../../src/projects/workflow-rules.js';

const step = (name: string, category: Step['category'], ...next: string[]): Step => ({ key: name, name, category, next });
const sound = () => [step('Ready', 'TODO', 'Doing'), step('Doing', 'ACTIVE', 'Ready', 'Done'), step('Done', 'DONE')];

describe('a workflow', () => {
  it('may be as simple as three statuses, and need not allow reopening', () => {
    expect(workflowProblem(sound())).toBeNull();
  });

  it.each<[string, Step[], string]>([
    ['has nowhere to begin', [step('Doing', 'ACTIVE', 'Done'), step('Done', 'DONE')], 'ready to start'],
    ['has nowhere to end', [step('Ready', 'TODO', 'Doing'), step('Doing', 'ACTIVE', 'Ready')], 'finished status'],
    ['repeats a name', [...sound(), step('doing', 'ACTIVE', 'Done')], 'same name'],
    ['has a status nothing leads to', [...sound(), step('Testing', 'ACTIVE', 'Done')], 'never reach Testing'],
    ['traps work', [step('Ready', 'TODO', 'Doing', 'Blocked'), step('Doing', 'ACTIVE', 'Done'), step('Blocked', 'ACTIVE'), step('Done', 'DONE')], 'Tasks in Blocked could never be finished'],
    ['traps work in a circle', [step('Ready', 'TODO', 'A', 'Done'), step('A', 'ACTIVE', 'B'), step('B', 'ACTIVE', 'A'), step('Done', 'DONE')], 'Tasks in A could never'],
    ['leads to itself', [step('Ready', 'TODO', 'Ready', 'Done'), step('Done', 'DONE')], 'lead to itself'],
    ['leads nowhere', [step('Ready', 'TODO', 'Gone', 'Done'), step('Done', 'DONE')], 'does not exist'],
  ])('is refused when it %s', (_, steps, reason) => {
    expect(workflowProblem(steps)).toContain(reason);
  });

  it('never changes whether work is open, finished or cancelled', () => {
    expect(sameOutcome('BACKLOG', 'ACTIVE')).toBe(true);
    expect(sameOutcome('DONE', 'DONE')).toBe(true);
    expect(sameOutcome('DONE', 'CANCELLED')).toBe(false);
    expect(sameOutcome('ACTIVE', 'DONE')).toBe(false);
  });
});

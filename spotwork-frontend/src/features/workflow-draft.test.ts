import { describe, expect, it } from 'vitest';
import { add, type Draft, remove, reorder, setMove, toBody } from './workflow-draft';

const draft = (): Draft => ({
  version: 3,
  removed: [],
  statuses: [
    { key: 'a', name: 'To do', category: 'TODO', next: ['b', 'c'], tasks: 2 },
    { key: 'b', name: 'Doing', category: 'ACTIVE', next: ['a', 'c'], tasks: 1 },
    { key: 'c', name: 'Done', category: 'DONE', next: [], tasks: 5 },
  ],
});
const names = (d: Draft) => d.statuses.map((s) => s.name);

describe('editing a workflow', () => {
  it('adds open statuses before the finished ones, joined to other open work', () => {
    const d = add(draft(), 'new-1', 'Review', 'ACTIVE');
    expect(names(d)).toEqual(['To do', 'Doing', 'Review', 'Done']);
    expect(d.statuses[2]!.next).toEqual(['a', 'b']);
    expect(d.statuses[0]!.next).toContain('new-1');
    expect(d.statuses[3]!.next).toEqual([]);
  });

  it('reorders, and stops at the ends', () => {
    expect(names(reorder(draft(), 'b', -1))).toEqual(['Doing', 'To do', 'Done']);
    expect(reorder(draft(), 'a', -1)).toEqual(draft());
  });

  it('allows and forbids moves without repeating them', () => {
    const twice = setMove(setMove(draft(), 'c', 'a', true), 'c', 'a', true);
    expect(twice.statuses[2]!.next).toEqual(['a']);
    expect(setMove(draft(), 'a', 'b', false).statuses[0]!.next).toEqual(['c']);
  });

  it('forgets every move to a deleted status, and sends its tasks on', () => {
    const d = remove(draft(), 'b', 'a');
    expect(d.statuses).toMatchObject([{ key: 'a', next: ['c'], tasks: 3 }, { key: 'c' }]);
    expect(toBody(d)).toMatchObject({ version: 3, replacements: [{ from: 'b', to: 'a' }] });
  });

  it('follows tasks through several deletions, and never mentions a status that was not saved', () => {
    const d = remove(remove(add(draft(), 'new-1', 'Review', 'ACTIVE'), 'b', 'new-1'), 'new-1', 'a');
    expect(d.removed).toEqual([{ from: 'b', to: 'a' }]);
    expect(d.statuses[0]!.tasks).toBe(3);
  });
});

import { describe, expect, it } from 'vitest';
import { arranged, moved, PANELS } from './home-layout';

const usual = PANELS.map(([name]) => name);

describe('the order of Home', () => {
  it('is the usual one until someone changes it', () => expect(arranged({ order: [] })).toEqual(usual));
  it('puts chosen panels first and keeps the others', () => {
    const order = arranged({ order: ['team', 'gone', 'tasks'] });
    expect(order.slice(0, 3)).toEqual(['team', 'tasks', 'projects']);
    expect([...order].sort()).toEqual([...usual].sort());
  });
  it('moves one place, and stops at the ends', () => {
    expect(moved(usual, 'status', -1).slice(0, 2)).toEqual(['status', 'projects']);
    expect(moved(usual, 'projects', -1)).toEqual(usual);
    expect(moved(usual, 'places', 1)).toEqual(usual);
  });
});

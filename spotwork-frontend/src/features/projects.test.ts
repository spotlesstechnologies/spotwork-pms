import { describe, expect, it } from 'vitest';
import { place } from '@/shared/work/board-order';
import { suggestKey } from '@/shared/work/new-project';

describe('suggestKey', () => {
  it.each([
    ['Checkout refresh', 'CHEC'],
    ['Driver onboarding app', 'DOA'],
    ['2027 budget', 'BUDG'],
    ['', ''],
  ])('%s becomes %s', (name, key) => expect(suggestKey(name)).toBe(key));
});

describe('place', () => {
  const card = (id: string, statusId: string) => ({ id, status: { id: statusId } });
  const board = [card('a', '1'), card('x', '2'), card('b', '1'), card('c', '1')];
  const column = (rows: typeof board, id: string) => rows.filter((c) => c.status.id === id).map((c) => c.id);

  it('drops a card above the one it was dropped on', () => {
    expect(column(place(board, 'c', { status: { id: '1' } }, 'a'), '1')).toEqual(['c', 'a', 'b']);
    const moved = place(board, 'x', { status: { id: '1' } }, 'b');
    expect(column(moved, '1')).toEqual(['a', 'x', 'b', 'c']);
    expect(column(moved, '2')).toEqual([]);
  });

  it('drops a card last when it is dropped on the column, and never loses one', () => {
    const moved = place(board, 'a', { status: { id: '1' } }, null);
    expect(column(moved, '1')).toEqual(['b', 'c', 'a']);
    expect(moved).toHaveLength(4);
    expect(place(board, 'missing', { status: { id: '1' } }, null)).toBe(board);
  });
});

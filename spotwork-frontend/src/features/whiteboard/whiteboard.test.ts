import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/shared/lib/api';
import { drawingFrom, edgeOf, endsOf, fitting, type Item, linesOf, thingAt, toBoard, zoomed } from './geometry';
import { type Changes, createBoard, type Server } from './sync';

const box = (more: Partial<Item> = {}): Item => ({ kind: 'BOX', x: 0, y: 0, w: 100, h: 50, z: 1, colour: 'blue', text: '', ...more });

describe('geometry', () => {
  it('joins things at their edges, whatever their shape', () => {
    expect(edgeOf(box(), { x: 500, y: 25 })).toEqual({ x: 100, y: 25 });
    expect(edgeOf(box({ kind: 'OVAL' }), { x: 50, y: -500 })).toEqual({ x: 50, y: 0 });
    expect(edgeOf(box({ kind: 'DIAMOND', w: 100, h: 100 }), { x: 100, y: 100 })).toEqual({ x: 75, y: 75 });
    const items = { a: box(), b: box({ x: 200 }), l: box({ kind: 'LINE', from: 'a', to: 'b', w: 5, h: 5 }) };
    expect(endsOf(items.l, items)).toEqual([{ x: 100, y: 25 }, { x: 200, y: 25 }]);
    // One of them is gone: that end stays where it was put.
    expect(endsOf(items.l, { a: items.a })[1]).toEqual({ x: 5, y: 5 });
  });

  it('finds the thing on top, and what lies in an area rather than the area', () => {
    const items = { area: box({ kind: 'FRAME', w: 400, h: 400, z: 0 }), low: box({ x: 50, y: 100 }), high: box({ x: 60, y: 100, z: 2 }) };
    expect(thingAt({ x: 80, y: 120 }, items, 4)).toBe('high');
    expect(thingAt({ x: 300, y: 300 }, items, 4)).toBeNull();
    expect(thingAt({ x: 300, y: 10 }, items, 4)).toBe('area');
  });

  it('zooms around a place, and fits everything on the screen', () => {
    const v = { x: 10, y: 20, k: 1 };
    const at = { x: 300, y: 200 };
    const next = zoomed(v, 1.5, at);
    expect(toBoard(next, at).x).toBeCloseTo(toBoard(v, at).x);
    expect(zoomed(v, 1000, at).k).toBe(4);
    const f = fitting({ x: 0, y: 0, w: 2000, h: 100 }, 1000, 500);
    expect(toBoard(f, { x: 500, y: 250 })).toEqual({ x: 1000, y: 50 });
  });

  it('breaks words into lines, and drawings into few points', () => {
    const measure = (s: string) => s.length;
    expect(linesOf('one two three\nfour', 7, measure)).toEqual(['one two', 'three', 'four']);
    expect(linesOf('abcdefghij', 4, measure)).toEqual(['abcd', 'efgh', 'ij']);
    const long = drawingFrom(Array.from({ length: 9000 }, (_, n) => ({ x: n, y: Math.sin(n) * 50 })), 'blue', 1)!;
    expect(long.points!.length).toBeLessThanOrEqual(4000);
    expect(drawingFrom([{ x: 1, y: 1 }], 'blue', 1)).toBeNull();
  });
});

describe('sync', () => {
  /** A server that keeps a board, as the real one does. */
  function fake() {
    let seq = 1;
    const all = new Map<string, { seq: number; item: Item | null }>();
    const after = (since: number): Changes => ({ seq, items: [...all].filter(([, v]) => v.seq > since).map(([id, v]) => ({ id, item: v.item })) });
    const server = {
      pull: vi.fn<Server['pull']>((since) => Promise.resolve(after(since))),
      push: vi.fn<Server['push']>((since, changes) => {
        seq++;
        for (const c of changes) all.set(c.id, { seq, item: c.item });
        return Promise.resolve(after(since));
      }),
    };
    return { server, all, someoneElse: (id: string, item: Item | null) => void all.set(id, { seq: ++seq, item }), seq: () => seq };
  }

  it('sends changes together and takes in those of others', async () => {
    const f = fake();
    const b = createBoard({ seq: 1, items: [] }, f.server, 0);
    f.someoneElse('theirs', box({ text: 'theirs' }));
    b.change([{ id: 'a', item: box() }]);
    b.change([{ id: 'a', item: box({ x: 5 }) }]);
    expect(await b.flush()).toBe(true);
    expect(f.server.push).toHaveBeenCalledTimes(1);
    expect(b.store.getState()).toMatchObject({ state: 'saved', items: { a: { x: 5 }, theirs: { text: 'theirs' } } });
    f.someoneElse('a', null);
    b.behind(f.seq());
    await b.flush();
    expect(Object.keys(b.store.getState().items)).toEqual(['theirs']);
    // Heard of its own change: nothing to ask for.
    const before = f.server.pull.mock.calls.length;
    b.behind(f.seq());
    await b.flush();
    expect(f.server.pull).toHaveBeenCalledTimes(before);
  });

  it('undoes and redoes steps of this person only', async () => {
    const f = fake();
    const b = createBoard({ seq: 1, items: [{ id: 'a', item: box() }] }, f.server, 0);
    b.change([{ id: 'a', item: box({ x: 9 }) }, { id: 'n', item: box() }]);
    f.someoneElse('theirs', box());
    b.behind(f.seq());
    await b.flush();
    b.undo();
    expect(b.store.getState()).toMatchObject({ undo: 0, redo: 1, items: { a: { x: 0 }, theirs: {} } });
    expect(b.store.getState().items.n).toBeUndefined();
    b.redo();
    await b.flush();
    expect(f.all.get('a')?.item?.x).toBe(9);
    expect(b.undo()).toEqual(['a']);
  });

  it('keeps changes through a fault, and stops when the board is closed', async () => {
    const f = fake();
    f.server.push.mockRejectedValueOnce(new ApiError(0, 'UNREACHABLE', ''));
    const b = createBoard({ seq: 1, items: [] }, f.server, 0, 100_000);
    b.change([{ id: 'a', item: box() }]);
    expect(await b.flush()).toBe(false);
    expect(b.store.getState().state).toBe('failed');
    expect(b.unsent()).toBe(true);
    expect(await b.flush()).toBe(true);
    f.server.push.mockRejectedValueOnce(new ApiError(404, 'NOT_FOUND', ''));
    b.change([{ id: 'a', item: null }]);
    await b.flush();
    expect(b.store.getState().state).toBe('closed');
    b.stop();
  });
});

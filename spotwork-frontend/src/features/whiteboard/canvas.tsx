'use client';

import {
  ArrowRight, Circle, Diamond, Frame, Hand, type LucideIcon, Maximize2, Minimize2, Minus, MousePointer2, Pencil, Plus, Redo2, Scan, Square, StickyNote, Type, Undo2,
} from 'lucide-react';
import { type KeyboardEvent, type PointerEvent, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from 'zustand';
import { cn } from '@/shared/lib/cn';
import { plural } from '@/shared/lib/format';
import { Button } from '@/shared/ui/primitives';
import {
  around, boxFrom, boxOf, centre, describe, drawingFrom, drawn, endsOf, FILLS, fitting, holds, type Item, type Items, KIND_NAMES, letters, moved, PAPER, type Point, resized, SIZES, STROKES, thingAt, toBoard, type View, zoomed,
} from './geometry';
import { layout, Shapes } from './shapes';
import type { Board, Change } from './sync';

type Tool = 'select' | 'hand' | Item['kind'];
const TOOLS: [Tool, string, string, LucideIcon][] = [
  ['select', 'Select', 'V', MousePointer2],
  ['hand', 'Move the board', 'H', Hand],
  ['NOTE', 'Sticky note', 'N', StickyNote],
  ['TEXT', 'Text', 'T', Type],
  ['BOX', 'Box', 'B', Square],
  ['OVAL', 'Oval', 'O', Circle],
  ['DIAMOND', 'Decision', 'D', Diamond],
  ['FRAME', 'Area', 'F', Frame],
  ['LINE', 'Line', 'L', ArrowRight],
  ['DRAWING', 'Draw', 'P', Pencil],
];
const USUAL: Record<Item['kind'], Item['colour']> = { NOTE: 'yellow', TEXT: 'white', BOX: 'blue', OVAL: 'green', DIAMOND: 'yellow', FRAME: 'grey', LINE: 'grey', DRAWING: 'blue' };
export const COLOURS = Object.keys(FILLS) as Item['colour'][];
const COLOUR_NAMES: Record<Item['colour'], string> = { yellow: 'Yellow', blue: 'Blue', green: 'Green', pink: 'Pink', violet: 'Violet', orange: 'Orange', grey: 'Grey', white: 'White' };

/** What the pointer is doing. Nothing is stored before it is let go. */
type Act =
  | { kind: 'pan'; from: Point; view: View }
  | { kind: 'pinch'; apart: number; middle: Point; view: View }
  | { kind: 'choose'; from: Point; to: Point; add: string[] }
  | { kind: 'move'; from: Point; to: Point; ids: string[] }
  | { kind: 'resize'; id: string; to: Point }
  | { kind: 'end'; id: string; which: 'from' | 'to'; to: Point; over: string | null }
  | { kind: 'draw'; points: Point[] }
  | { kind: 'shape'; shape: Item['kind']; from: Point; to: Point }
  | { kind: 'line'; from: Point; fromId: string | null; to: Point; over: string | null };

export interface Guest {
  id: string;
  name: string;
  x: number;
  y: number;
}

/** Things that move together: an area takes along what lies in it. */
function together(ids: string[], items: Items): string[] {
  const all = new Set(ids);
  for (const id of ids) {
    const area = items[id];
    if (area?.kind !== 'FRAME') continue;
    for (const [other, i] of Object.entries(items)) if (i.kind !== 'LINE' && holds(area, i)) all.add(other);
  }
  return [...all];
}

/** The changes that an act would make. */
function changesOf(act: Act, items: Items): Change[] {
  switch (act.kind) {
    case 'move': {
      const [dx, dy] = [act.to.x - act.from.x, act.to.y - act.from.y];
      return dx || dy ? act.ids.flatMap((id) => (items[id] ? [{ id, item: moved(items[id], dx, dy) }] : [])) : [];
    }
    case 'resize':
      return items[act.id] ? [{ id: act.id, item: resized(items[act.id]!, act.to) }] : [];
    case 'end': {
      const line = items[act.id];
      if (!line) return [];
      const [a, b] = endsOf(line, items);
      const [start, end] = act.which === 'from' ? [act.to, b] : [a, act.to];
      const joined = act.which === 'from' ? { from: act.over } : { to: act.over };
      return [{ id: act.id, item: { ...line, x: start.x, y: start.y, w: end.x - start.x, h: end.y - start.y, ...joined } }];
    }
    default:
      return [];
  }
}

export function Canvas({ board, canEdit, title, guests, onPointer, selected, setSelected, marks, side, className }: {
  board: Board;
  canEdit: boolean;
  title: string;
  guests: Guest[];
  /** Where this person points, for the others. */
  onPointer: (p: Point) => void;
  selected: string[];
  setSelected: (ids: string[]) => void;
  /** How many open comments there are on each thing. */
  marks: Record<string, number>;
  /** More buttons for what is selected. */
  side?: ReactNode;
  className?: string;
}) {
  const { items, undo, redo } = useStore(board.store);
  const [tool, setTool] = useState<Tool>('select');
  const [act, setAct] = useState<Act | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [chosenView, setView] = useState<View | null>(null);
  // As it was when it was opened, so that the view does not jump while others work.
  const [first] = useState(items);
  const [large, setLarge] = useState(false);
  const [said, setSaid] = useState('');
  const [held, setHeld] = useState(false);
  const frame = useRef<HTMLDivElement>(null);
  const touches = useRef(new Map<number, Point>());

  const chosen = selected.filter((id) => items[id]);
  const start = useMemo(() => (size ? fitting(around(Object.values(first).map((i) => boxOf(i, first))), size.w, size.h) : null), [size, first]);
  const view = chosenView ?? start ?? { x: 0, y: 0, k: 1 };

  useEffect(() => {
    const el = frame.current!;
    const watcher = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    watcher.observe(el);
    return () => watcher.disconnect();
  }, []);

  const placeOf = (e: { clientX: number; clientY: number }): Point => {
    const box = frame.current!.getBoundingClientRect();
    return { x: e.clientX - box.left, y: e.clientY - box.top };
  };
  // A listener of React cannot stop the page from scrolling along.
  const turn = useCallback(
    (e: WheelEvent) => {
      e.preventDefault();
      const box = frame.current!.getBoundingClientRect();
      const at = { x: e.clientX - box.left, y: e.clientY - box.top };
      setView((v) => {
        const now = v ?? start;
        if (!now) return v;
        const [dx, dy] = e.shiftKey && !e.deltaX ? [e.deltaY, 0] : [e.deltaX, e.deltaY];
        return e.ctrlKey || e.metaKey ? zoomed(now, Math.exp(-e.deltaY / 300), at) : { ...now, x: now.x + dx / now.k, y: now.y + dy / now.k };
      });
    },
    [start],
  );
  useEffect(() => {
    const el = frame.current!;
    el.addEventListener('wheel', turn, { passive: false });
    return () => el.removeEventListener('wheel', turn);
  }, [turn]);

  const zoom = (factor: number) => setView(zoomed(view, factor, { x: (size?.w ?? 0) / 2, y: (size?.h ?? 0) / 2 }));
  const fit = () => size && setView(fitting(around(Object.values(items).map((i) => boxOf(i, items))), size.w, size.h));
  const top = () => Math.max(0, ...Object.values(items).map((i) => i.z)) + 1;
  const bottom = () => Math.min(0, ...Object.values(items).map((i) => i.z)) - 1;

  function add(item: Item, edit = true) {
    const id = crypto.randomUUID();
    board.change([{ id, item }]);
    setSelected([id]);
    setTool('select');
    setSaid(`${KIND_NAMES[item.kind]} added`);
    if (edit && item.kind !== 'LINE' && item.kind !== 'DRAWING') setEditing(id);
  }
  const fresh = (kind: Item['kind'], box: { x: number; y: number; w: number; h: number }): Item => ({ kind, ...box, z: kind === 'FRAME' ? bottom() : top(), colour: USUAL[kind], text: '', ...(kind === 'LINE' ? { from: null, to: null, arrow: true } : {}) });
  /** For those who choose a tool with the keyboard: it is put in the middle at once. */
  function addInMiddle(kind: Item['kind']) {
    if (!size) return;
    const c = toBoard(view, { x: size.w / 2, y: size.h / 2 });
    const { w, h } = SIZES[kind];
    // Not exactly on the last one.
    const n = (Object.keys(items).length % 6) * 24;
    add(fresh(kind, { x: c.x - w / 2 + n, y: c.y - h / 2 + n, w, h }));
  }

  function remove(ids: string[]) {
    if (!ids.length) return;
    const gone = new Set(ids);
    // A line without the thing it hung on would point at nothing.
    for (const [id, i] of Object.entries(items)) if (i.kind === 'LINE' && ((i.from && gone.has(i.from)) || (i.to && gone.has(i.to)))) gone.add(id);
    board.change([...gone].map((id) => ({ id, item: null })));
    setSelected([]);
    setSaid(`${plural(gone.size, 'thing')} deleted`);
  }
  function duplicate(ids: string[]) {
    const names = new Map<string, string>(ids.map((id) => [id, crypto.randomUUID()]));
    const z = top();
    board.change(
      ids.map((id, n) => {
        const i = moved(items[id]!, 24, 24);
        return { id: names.get(id)!, item: { ...i, z: z + n, ...(i.kind === 'LINE' ? { from: i.from ? (names.get(i.from) ?? null) : null, to: i.to ? (names.get(i.to) ?? null) : null } : {}) } };
      }),
    );
    setSelected([...names.values()]);
    setSaid(`${plural(ids.length, 'thing')} copied`);
  }
  const each = (ids: string[], work: (i: Item) => Item) => board.change(ids.map((id) => ({ id, item: work(items[id]!) })));
  const back = () => {
    setSelected(board.undo());
    setSaid('Undone');
  };
  const again = () => {
    setSelected(board.redo());
    setSaid('Done again');
  };

  // ---- pointer

  const movable = canEdit && tool === 'select' && !held;
  function down(e: PointerEvent<HTMLDivElement>) {
    if (editing || (e.target as Element).closest('textarea')) return;
    const at = placeOf(e);
    const p = toBoard(view, at);
    if (e.pointerType === 'touch') {
      touches.current.set(e.pointerId, at);
      if (touches.current.size === 2) {
        const [a, b] = [...touches.current.values()] as [Point, Point];
        setAct({ kind: 'pinch', apart: Math.hypot(a.x - b.x, a.y - b.y), middle: centre(boxFrom(a, b)), view });
        return;
      }
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    if (e.button === 1 || tool === 'hand' || held) return setAct({ kind: 'pan', from: at, view });
    if (e.button !== 0) return;
    if (tool === 'DRAWING') return setAct({ kind: 'draw', points: [p] });
    if (tool === 'LINE') return setAct({ kind: 'line', from: p, fromId: joint(p), to: p, over: null });
    if (tool !== 'select') return setAct({ kind: 'shape', shape: tool, from: p, to: p });
    const handle = (e.target as Element).closest('[data-handle]')?.getAttribute('data-handle');
    if (handle && canEdit && chosen.length === 1) {
      const id = chosen[0]!;
      return setAct(handle === 'size' ? { kind: 'resize', id, to: p } : { kind: 'end', id, which: handle === 'from' ? 'from' : 'to', to: p, over: null });
    }
    const id = thingAt(p, items, 6 / view.k);
    if (!id) {
      if (e.pointerType === 'touch') return setAct({ kind: 'pan', from: at, view });
      if (!e.shiftKey) setSelected([]);
      return setAct({ kind: 'choose', from: p, to: p, add: e.shiftKey ? chosen : [] });
    }
    const next = e.shiftKey ? (chosen.includes(id) ? chosen.filter((c) => c !== id) : [...chosen, id]) : chosen.includes(id) ? chosen : [id];
    setSelected(next);
    if (canEdit && next.includes(id)) setAct({ kind: 'move', from: p, to: p, ids: together(next, items) });
  }
  /** What a line can hang on. */
  function joint(p: Point, not?: string | null) {
    const id = thingAt(p, Object.fromEntries(Object.entries(items).filter(([i, x]) => x.kind !== 'LINE' && x.kind !== 'DRAWING' && i !== not)), 6 / view.k);
    return id;
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    const at = placeOf(e);
    const p = toBoard(view, at);
    onPointer(p);
    if (touches.current.has(e.pointerId)) touches.current.set(e.pointerId, at);
    if (!act) return;
    switch (act.kind) {
      case 'pinch': {
        const [a, b] = [...touches.current.values()] as [Point, Point | undefined];
        if (!b) return;
        const mid = centre(boxFrom(a, b));
        const v = zoomed(act.view, Math.hypot(a.x - b.x, a.y - b.y) / Math.max(1, act.apart), act.middle);
        return setView({ ...v, x: v.x - (mid.x - act.middle.x) / v.k, y: v.y - (mid.y - act.middle.y) / v.k });
      }
      case 'pan':
        return setView({ ...act.view, x: act.view.x - (at.x - act.from.x) / act.view.k, y: act.view.y - (at.y - act.from.y) / act.view.k });
      case 'draw':
        return setAct({ ...act, points: [...act.points, p] });
      case 'line':
        return setAct({ ...act, to: p, over: joint(p, act.fromId) });
      case 'end': {
        const line = items[act.id];
        return setAct({ ...act, to: p, over: joint(p, act.which === 'from' ? line?.to : line?.from) });
      }
      default:
        return setAct({ ...act, to: p });
    }
  }
  function up(e: PointerEvent<HTMLDivElement>) {
    touches.current.delete(e.pointerId);
    if (!act) return;
    setAct(null);
    const small = 'from' in act && 'to' in act && Math.hypot(act.to.x - act.from.x, act.to.y - act.from.y) * view.k < 4;
    if (act.kind === 'choose' && !small) {
      const area = boxFrom(act.from, act.to);
      setSelected([...new Set([...act.add, ...drawn(items).filter(([, i]) => holds(area, boxOf(i, items))).map(([id]) => id)])]);
    } else if (act.kind === 'draw') {
      const drawing = drawingFrom(act.points, USUAL.DRAWING, top());
      // The pen stays in the hand.
      if (drawing) board.change([{ id: crypto.randomUUID(), item: drawing }]);
    } else if (act.kind === 'line') {
      if (small) return;
      add({ ...fresh('LINE', { x: act.from.x, y: act.from.y, w: act.to.x - act.from.x, h: act.to.y - act.from.y }), from: act.fromId, to: act.over });
    } else if (act.kind === 'shape') {
      const usual = SIZES[act.shape];
      const box = boxFrom(act.from, act.to);
      add(fresh(act.shape, small ? { x: act.from.x - usual.w / 2, y: act.from.y - usual.h / 2, ...usual } : { ...box, w: Math.max(24, box.w), h: Math.max(24, box.h) }));
    } else if (!(act.kind === 'move' && small)) board.change(changesOf(act, items));
  }

  // ---- keyboard

  function key(e: KeyboardEvent<HTMLDivElement>) {
    if (e.target !== e.currentTarget) return;
    const ctrl = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    const run = (work: () => void) => {
      e.preventDefault();
      e.stopPropagation();
      work();
    };
    if (e.key === ' ') return run(() => setHeld(true));
    if (e.key === 'Escape') return run(() => (setSelected([]), setTool('select'), setAct(null)));
    if (ctrl && k === 'a') return run(() => setSelected(Object.keys(items)));
    if (!ctrl && (k === '+' || k === '=')) return run(() => zoom(1.25));
    if (!ctrl && k === '-') return run(() => zoom(0.8));
    if (!ctrl && k === '0') return run(fit);
    const arrow = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (arrow && !(canEdit && chosen.length)) return run(() => setView({ ...view, x: view.x + (arrow[0]! * 60) / view.k, y: view.y + (arrow[1]! * 60) / view.k }));
    if (!canEdit) return;
    if (arrow) {
      const by = e.shiftKey ? 1 : 10;
      return run(() => each(together(chosen, items), (i) => moved(i, arrow[0]! * by, arrow[1]! * by)));
    }
    if (ctrl && k === 'z') return run(e.shiftKey ? again : back);
    if (ctrl && k === 'y') return run(again);
    if (ctrl && k === 'd') return run(() => chosen.length && duplicate(chosen));
    if (e.key === 'Delete' || e.key === 'Backspace') return run(() => remove(chosen));
    if (e.key === 'Enter' && chosen.length === 1 && items[chosen[0]!]!.kind !== 'DRAWING') return run(() => setEditing(chosen[0]!));
    const next = !ctrl && !e.altKey ? TOOLS.find(([, , letter]) => letter.toLowerCase() === k) : undefined;
    if (next) run(() => setTool(next[0]));
  }

  // ---- what is shown

  const shown = useMemo(() => {
    const changes = act ? changesOf(act, items) : [];
    return changes.length ? { ...items, ...Object.fromEntries(changes.map((c) => [c.id, c.item!])) } : items;
  }, [act, items]);
  const colour = chosen.length ? items[chosen[0]!]!.colour : null;
  const lines = chosen.filter((id) => items[id]!.kind === 'LINE');
  const pair = chosen.length === 2 && !lines.length ? (chosen as [string, string]) : null;
  const cursor = act?.kind === 'pan' ? 'cursor-grabbing' : tool === 'hand' || held ? 'cursor-grab' : tool === 'select' ? 'cursor-default' : 'cursor-crosshair';
  const px = 1 / view.k;
  return (
    <div className={cn('flex min-h-0 flex-col overflow-hidden rounded-lg border border-line bg-surface', large && 'fixed inset-0 z-30 rounded-none', className)}>
      <div className="flex flex-wrap items-center gap-1 border-b border-line p-1.5">
        {canEdit ? (
          <div role="toolbar" aria-label="Tools" className="flex flex-wrap gap-0.5">
            {TOOLS.map(([value, name, letter, Icon]) => (
              <button
                key={value}
                type="button"
                title={`${name} (${letter})`}
                aria-label={name}
                aria-pressed={tool === value}
                onClick={(e) => {
                  // A click without a place on the screen came from the keyboard.
                  if (e.detail === 0 && value !== 'select' && value !== 'hand' && value !== 'DRAWING') addInMiddle(value);
                  else setTool(value);
                }}
                className={cn('inline-flex size-9 items-center justify-center rounded-md hover:bg-sunken', tool === value && 'bg-primary text-on-primary hover:bg-primary-hover')}
              >
                <Icon aria-hidden className="size-4.5" />
              </button>
            ))}
          </div>
        ) : null}
        <div role="toolbar" aria-label="View" className="ml-auto flex flex-wrap items-center gap-0.5">
          {canEdit ? (
            <>
              <Small name="Undo" icon={Undo2} disabled={!undo} act={back} />
              <Small name="Redo" icon={Redo2} disabled={!redo} act={again} />
            </>
          ) : null}
          <Small name="Farther" icon={Minus} act={() => zoom(0.8)} />
          <span className="w-12 text-center text-sm tabular-nums">
            <span className="sr-only">Shown at </span>
            {Math.round(view.k * 100)}%
          </span>
          <Small name="Nearer" icon={Plus} act={() => zoom(1.25)} />
          <Small name="Show everything" icon={Scan} act={fit} />
          <Small name={large ? 'Back to the page' : 'Fill the window'} icon={large ? Minimize2 : Maximize2} act={() => setLarge(!large)} />
        </div>
      </div>
      {canEdit && chosen.length ? (
        <div role="toolbar" aria-label="What is selected" className="flex flex-wrap items-center gap-1.5 border-b border-line px-2 py-1.5">
          <span className="mr-1 text-sm text-muted">{plural(chosen.length, 'selected', 'selected')}</span>
          <div role="group" aria-label="Colour" className="flex gap-1">
            {COLOURS.map((c) => (
              <button key={c} type="button" title={COLOUR_NAMES[c]} aria-label={COLOUR_NAMES[c]} aria-pressed={colour === c} onClick={() => each(chosen, (i) => ({ ...i, colour: c }))} className={cn('size-7 rounded-full border-2', colour === c ? 'border-primary' : 'border-control/50')} style={{ backgroundColor: chosen.some((id) => ['LINE', 'DRAWING', 'TEXT'].includes(items[id]!.kind)) ? STROKES[c] : FILLS[c] }} />
            ))}
          </div>
          {chosen.length === 1 && items[chosen[0]!]!.kind !== 'DRAWING' ? <Act name="Edit words" act={() => setEditing(chosen[0]!)} /> : null}
          {pair ? <Act name="Join with a line" act={() => add({ ...fresh('LINE', { ...centre(items[pair[0]]!), w: 100, h: 0 }), from: pair[0], to: pair[1] })} /> : null}
          {lines.length ? <Act name={items[lines[0]!]!.arrow ? 'Without arrow' : 'With arrow'} act={() => each(lines, (i) => ({ ...i, arrow: !items[lines[0]!]!.arrow }))} /> : null}
          <Act name="To the front" act={() => each(chosen, (i) => ({ ...i, z: top() }))} />
          <Act name="To the back" act={() => each(chosen, (i) => ({ ...i, z: bottom() }))} />
          <Act name="Copy" act={() => duplicate(chosen)} />
          <Act name="Delete" act={() => remove(chosen)} />
          {side}
        </div>
      ) : null}
      <div
        ref={frame}
        role="application"
        tabIndex={0}
        aria-label={`Whiteboard ${title}, ${plural(Object.keys(items).length, 'thing')} on it`}
        aria-describedby="board-help"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={(e) => {
          touches.current.delete(e.pointerId);
          setAct(null);
        }}
        onDoubleClick={(e) => {
          const id = movable ? thingAt(toBoard(view, placeOf(e)), items, 6 / view.k) : null;
          if (id && items[id]!.kind !== 'DRAWING') setEditing(id);
        }}
        onKeyDown={key}
        onKeyUp={(e) => (e.key === ' ' ? setHeld(false) : undefined)}
        onBlur={() => setHeld(false)}
        className={cn('relative min-h-0 flex-1 touch-none overflow-hidden -outline-offset-2! select-none', cursor)}
        style={{ backgroundColor: PAPER }}
      >
        <svg aria-hidden className="absolute inset-0 size-full">
          <defs>
            <pattern id="board-dots" width={24 * view.k} height={24 * view.k} x={-view.x * view.k} y={-view.y * view.k} patternUnits="userSpaceOnUse">
              <circle cx={1} cy={1} r={1} fill="#cbd5e1" />
            </pattern>
          </defs>
          {view.k > 0.45 ? <rect width="100%" height="100%" fill="url(#board-dots)" /> : null}
          <g transform={`scale(${view.k}) translate(${-view.x} ${-view.y})`}>
            <g data-board>
              <Shapes items={shown} hidden={editing} />
            </g>
            {Object.entries(marks).map(([id, n]) => {
              const i = shown[id];
              if (!i) return null;
              const b = boxOf(i, shown);
              return (
                <g key={id} transform={`translate(${b.x + b.w} ${b.y}) scale(${px})`}>
                  <circle r={10} fill="#1d4ed8" stroke="#ffffff" strokeWidth={2} />
                  <text textAnchor="middle" y={4} fontSize={11} fontWeight={700} fill="#ffffff">
                    {n}
                  </text>
                </g>
              );
            })}
            {chosen.map((id) => (
              <Outline key={id} item={shown[id]!} items={shown} px={px} handles={canEdit && chosen.length === 1} />
            ))}
            {act?.kind === 'choose' ? <rect {...rect(boxFrom(act.from, act.to))} fill="#2563eb1a" stroke="#2563eb" strokeWidth={px} /> : null}
            {act?.kind === 'shape' ? <rect {...rect(boxFrom(act.from, act.to))} fill="none" stroke="#2563eb" strokeWidth={1.5 * px} strokeDasharray={`${4 * px}`} /> : null}
            {act?.kind === 'draw' ? <polyline points={act.points.map((p) => `${p.x},${p.y}`).join(' ')} fill="none" stroke={STROKES[USUAL.DRAWING]} strokeWidth={3} strokeLinecap="round" /> : null}
            {act?.kind === 'line' ? <line x1={act.from.x} y1={act.from.y} x2={act.to.x} y2={act.to.y} stroke={STROKES[USUAL.LINE]} strokeWidth={2} /> : null}
            {(act?.kind === 'line' || act?.kind === 'end') && act.over && shown[act.over] ? <rect {...rect(shown[act.over]!)} fill="none" stroke="#2563eb" strokeWidth={3 * px} /> : null}
            {guests.map((g) => (
              <g key={g.id} transform={`translate(${g.x} ${g.y}) scale(${px})`}>
                <path d="M0 0 L0 16 L4.500 12 L8 19 L11 17.500 L7.500 11 L13 11 Z" fill="#be185d" stroke="#ffffff" />
                <text x={14} y={26} fontSize={12} fontWeight={600} fill="#9d174d" stroke={PAPER} strokeWidth={3} paintOrder="stroke">
                  {g.name}
                </text>
              </g>
            ))}
          </g>
        </svg>
        {editing && items[editing] ? (
          <Editing
            key={editing}
            item={items[editing]}
            box={boxOf(items[editing], items)}
            view={view}
            done={(text) => {
              const i = items[editing];
              setEditing(null);
              frame.current?.focus({ preventScroll: true });
              if (!i || i.text === text) return;
              const next = { ...i, text };
              // It grows with its words.
              board.change([{ id: editing, item: i.kind === 'LINE' || i.kind === 'FRAME' ? next : { ...next, h: Math.max(i.h, Math.ceil(layout(next).needs)) } }]);
            }}
          />
        ) : null}
      </div>
      <p id="board-help" className="border-t border-line px-3 py-1.5 text-xs text-muted">
        {canEdit ? 'Double-click something to write in it. ' : ''}Hold the space bar or turn the wheel to move around, and hold Ctrl while turning to come nearer.
        <span className="sr-only"> With the keyboard: plus and minus come nearer or go farther, 0 shows everything, arrow keys move what is selected or the board, Enter edits, Delete deletes. Everything on the board is also in the list beside it.</span>
      </p>
      <p role="status" className="sr-only">
        {said}
      </p>
    </div>
  );
}

const rect = (b: { x: number; y: number; w: number; h: number }) => ({ x: b.x, y: b.y, width: b.w, height: b.h });

const Small = ({ name, icon: Icon, disabled, act }: { name: string; icon: LucideIcon; disabled?: boolean; act: () => void }) => (
  <button type="button" title={name} aria-label={name} disabled={disabled} onClick={act} className="inline-flex size-9 items-center justify-center rounded-md hover:bg-sunken disabled:opacity-40">
    <Icon aria-hidden className="size-4.5" />
  </button>
);
const Act = ({ name, act }: { name: string; act: () => void }) => (
  <Button size="sm" variant="secondary" onClick={act}>
    {name}
  </Button>
);

function Outline({ item: i, items, px, handles }: { item: Item; items: Items; px: number; handles: boolean }) {
  const blue = { stroke: '#2563eb', strokeWidth: 1.5 * px };
  if (i.kind === 'LINE') {
    const [a, b] = endsOf(i, items);
    return (
      <g>
        <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#2563eb" strokeOpacity={0.35} strokeWidth={8 * px} strokeLinecap="round" />
        {handles
          ? ([['from', a], ['to', b]] as const).map(([which, p]) => <circle key={which} data-handle={which} cx={p.x} cy={p.y} r={7 * px} fill="#ffffff" className="cursor-move" {...blue} />)
          : null}
      </g>
    );
  }
  return (
    <g>
      <rect x={i.x - 3 * px} y={i.y - 3 * px} width={i.w + 6 * px} height={i.h + 6 * px} fill="none" {...blue} />
      {handles ? <rect data-handle="size" x={i.x + i.w - 5 * px} y={i.y + i.h - 5 * px} width={13 * px} height={13 * px} rx={2 * px} fill="#ffffff" className="cursor-nwse-resize" {...blue} /> : null}
    </g>
  );
}

function Editing({ item: i, box, view, done }: { item: Item; box: { x: number; y: number; w: number; h: number }; view: View; done: (text: string) => void }) {
  const [text, setText] = useState(i.text);
  const line = i.kind === 'LINE';
  const w = Math.max(line ? 160 : 120, box.w * view.k);
  const h = line || i.kind === 'FRAME' ? 40 : Math.max(44, box.h * view.k);
  const left = line ? (box.x + box.w / 2 - view.x) * view.k - w / 2 : (box.x - view.x) * view.k;
  const top = line ? (box.y + box.h / 2 - view.y) * view.k - h / 2 : (box.y - view.y) * view.k;
  return (
    <textarea
      autoFocus
      aria-label={`Words of this ${KIND_NAMES[i.kind].toLowerCase()}`}
      maxLength={line || i.kind === 'FRAME' ? 200 : 2000}
      value={text}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => done(text)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey || line || i.kind === 'FRAME'))) {
          e.preventDefault();
          e.currentTarget.blur();
        }
      }}
      className="absolute resize-none rounded border-2 border-[#2563eb] bg-white p-2 leading-snug text-[#18233c] select-text"
      style={{ left, top, width: w, height: h, fontSize: Math.max(12, letters(i) * view.k) }}
    />
  );
}

/** Everything on the board in words: to find something, and for those who cannot see it. */
export function ThingList({ board, selected, setSelected }: { board: Board; selected: string[]; setSelected: (ids: string[]) => void }) {
  const { items } = useStore(board.store);
  const [term, setTerm] = useState('');
  const all = useMemo(() => drawn(items).map(([id, i]) => ({ id, i, words: describe(i, items) })), [items]);
  const found = all.filter((t) => t.words.toLowerCase().includes(term.trim().toLowerCase()));
  return (
    <div className="grid gap-3 p-4">
      <label className="grid gap-1.5 text-sm font-medium">
        Find on the board
        <input type="search" value={term} onChange={(e) => setTerm(e.target.value)} className="h-10 w-full rounded-md border border-control bg-surface px-3 font-normal" />
      </label>
      <ul aria-label="On the board" className="max-h-80 overflow-y-auto" tabIndex={0}>
        {found.slice(0, 300).map(({ id, i, words }) => (
          <li key={id}>
            <button type="button" aria-pressed={selected.includes(id)} onClick={() => setSelected([id])} className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-sm hover:bg-sunken aria-pressed:bg-primary-soft">
              <span aria-hidden className="size-3 shrink-0 rounded-sm border border-control" style={{ backgroundColor: FILLS[i.colour] }} />
              <span className="min-w-0 truncate">{words}</span>
            </button>
          </li>
        ))}
      </ul>
      {found.length ? null : <p className="text-sm text-muted">{all.length ? 'Nothing matches.' : 'The board is empty.'}</p>}
    </div>
  );
}

import type { Schemas } from '@/shared/lib/api';

export type Item = Schemas['BoardItemDto'];
export type Items = Record<string, Item>;
export interface Point {
  x: number;
  y: number;
}
export interface Box extends Point {
  w: number;
  h: number;
}

/** A board is paper: the same colours by day and by night, always with dark words on them. */
export const PAPER = '#fbfcfe';
export const INK = '#18233c';
export const FILLS: Record<Item['colour'], string> = { yellow: '#fde68a', blue: '#bfdbfe', green: '#bbf7d0', pink: '#fbcfe8', violet: '#ddd6fe', orange: '#fed7aa', grey: '#e2e8f0', white: '#ffffff' };
export const STROKES: Record<Item['colour'], string> = { yellow: '#a16207', blue: '#2563eb', green: '#15803d', pink: '#be185d', violet: '#7c3aed', orange: '#c2410c', grey: '#64748b', white: INK };

export const centre = (b: Box): Point => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** Where a line from the middle of something towards a place crosses its edge. */
export function edgeOf(i: Item, towards: Point): Point {
  const c = centre(i);
  const [dx, dy] = [towards.x - c.x, towards.y - c.y];
  if (!dx && !dy) return c;
  const [a, b] = [i.w / 2, i.h / 2];
  const t =
    i.kind === 'OVAL' ? 1 / Math.hypot(dx / a, dy / b)
    : i.kind === 'DIAMOND' ? 1 / (Math.abs(dx) / a + Math.abs(dy) / b)
    : 1 / Math.max(Math.abs(dx) / a, Math.abs(dy) / b);
  return { x: c.x + dx * t, y: c.y + dy * t };
}

/** Both ends of a line, following the things it joins. */
export function endsOf(line: Item, items: Items): [Point, Point] {
  const [from, to] = [line.from ? items[line.from] : undefined, line.to ? items[line.to] : undefined];
  const start = { x: line.x, y: line.y };
  const end = { x: line.x + line.w, y: line.y + line.h };
  return [from ? edgeOf(from, to ? centre(to) : end) : start, to ? edgeOf(to, from ? centre(from) : start) : end];
}

export function boxOf(i: Item, items: Items): Box {
  if (i.kind !== 'LINE') return i;
  const [a, b] = endsOf(i, items);
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) };
}

export function around(boxes: Box[]): Box | null {
  if (!boxes.length) return null;
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  return { x, y, w: Math.max(...boxes.map((b) => b.x + b.w)) - x, h: Math.max(...boxes.map((b) => b.y + b.h)) - y };
}

export const boxFrom = (a: Point, b: Point): Box => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) });
export const holds = (outer: Box, b: Box) => b.x >= outer.x && b.y >= outer.y && b.x + b.w <= outer.x + outer.w && b.y + b.h <= outer.y + outer.h;

/** In the order they are drawn: what lies above comes last. */
export const drawn = (items: Items): [string, Item][] => Object.entries(items).sort(([a, i], [b, j]) => i.z - j.z || (a < b ? -1 : 1));

/** What someone points at. Frames only at their edge or title, so that what is in them can be chosen. */
export function thingAt(p: Point, items: Items, slack: number): string | null {
  for (const [id, i] of drawn(items).reverse()) {
    if (i.kind === 'LINE') {
      const [a, b] = endsOf(i, items);
      if (toSegment(p, a, b) <= slack) return id;
      continue;
    }
    if (p.x < i.x - slack || p.y < i.y - slack || p.x > i.x + i.w + slack || p.y > i.y + i.h + slack) continue;
    if (i.kind === 'FRAME') {
      const inside = p.x > i.x + slack && p.x < i.x + i.w - slack && p.y > i.y + 36 && p.y < i.y + i.h - slack;
      if (inside) continue;
    }
    if (i.kind === 'DRAWING') {
      const points = pointsOf(i);
      if (!points.some((q, n) => n > 0 && toSegment(p, points[n - 1]!, q) <= slack)) continue;
    }
    return id;
  }
  return null;
}

function toSegment(p: Point, a: Point, b: Point): number {
  const long = distance(a, b) ** 2;
  if (!long) return distance(p, a);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / long));
  return distance(p, { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) });
}

export const pointsOf = (i: Item): Point[] => {
  const flat = i.points ?? [];
  return Array.from({ length: Math.floor(flat.length / 2) }, (_, n) => ({ x: i.x + flat[n * 2]!, y: i.y + flat[n * 2 + 1]! }));
};

const MOST_POINTS = 1500;
/** A hand-drawn line, without the points nobody would miss. */
export function drawingFrom(points: Point[], colour: Item['colour'], z: number): Item | null {
  let kept = points.filter((p, n) => n === 0 || distance(p, points[n - 1]!) > 0);
  for (let gap = 1.5; kept.length > MOST_POINTS || gap === 1.5; gap *= 1.5) {
    kept = kept.reduce<Point[]>((out, p, n) => (n === kept.length - 1 || !out.length || distance(p, out.at(-1)!) >= gap ? [...out, p] : out), []);
  }
  if (kept.length < 2) return null;
  const box = around(kept.map((p) => ({ ...p, w: 0, h: 0 })))!;
  return { kind: 'DRAWING', x: box.x, y: box.y, w: Math.max(1, box.w), h: Math.max(1, box.h), z, colour, text: '', points: kept.flatMap((p) => [round(p.x - box.x), round(p.y - box.y)]) };
}
const round = (n: number) => Math.round(n * 10) / 10;

/** Moved by its lower right corner, never smaller than something one can still take hold of. */
export function resized(i: Item, to: Point, least = 24): Item {
  const w = Math.max(least, to.x - i.x);
  const h = Math.max(least, to.y - i.y);
  if (i.kind !== 'DRAWING') return { ...i, w, h };
  return { ...i, w, h, points: (i.points ?? []).map((p, n) => round(p * (n % 2 ? h / i.h : w / i.w))) };
}

/** Lines that hang on something move by themselves, so only their free ends are moved. */
export const moved = (i: Item, dx: number, dy: number): Item => ({ ...i, x: i.x + dx, y: i.y + dy });

export const SIZES: Record<Item['kind'], { w: number; h: number }> = {
  NOTE: { w: 160, h: 120 },
  TEXT: { w: 240, h: 48 },
  BOX: { w: 180, h: 80 },
  OVAL: { w: 180, h: 80 },
  DIAMOND: { w: 200, h: 130 },
  FRAME: { w: 480, h: 360 },
  LINE: { w: 160, h: 0 },
  DRAWING: { w: 100, h: 100 },
};

/** The size of its words: larger where they stand alone. */
export const letters = (i: Item) => (i.kind === 'TEXT' ? 24 : i.kind === 'FRAME' ? 18 : 15);

/** Words broken into the lines that fit. `measure` tells how wide some words are. */
export function linesOf(text: string, width: number, measure: (words: string) => number): string[] {
  return text.split('\n').flatMap((paragraph) => {
    const lines: string[] = [];
    let line = '';
    for (const word of paragraph.split(' ')) {
      const longer = line ? `${line} ${word}` : word;
      if (measure(longer) <= width) {
        line = longer;
        continue;
      }
      if (line) lines.push(line);
      line = word;
      // A word wider than the space is broken, not hidden.
      while (measure(line) > width && line.length > 1) {
        let n = line.length - 1;
        while (n > 1 && measure(line.slice(0, n)) > width) n--;
        lines.push(line.slice(0, n));
        line = line.slice(n);
      }
    }
    return [...lines, line];
  });
}

export interface View {
  /** The place of the board in the upper left corner. */
  x: number;
  y: number;
  /** How many times larger than it is. */
  k: number;
}
const NEAREST = 4;
const FARTHEST = 0.1;
/** Nearer or farther, with one place staying where it is on the screen. */
export function zoomed(v: View, factor: number, at: Point): View {
  const k = Math.min(NEAREST, Math.max(FARTHEST, v.k * factor));
  return { k, x: v.x + at.x / v.k - at.x / k, y: v.y + at.y / v.k - at.y / k };
}
export function fitting(box: Box | null, width: number, height: number): View {
  if (!box) return { x: -width / 2, y: -height / 2, k: 1 };
  const k = Math.min(1.25, Math.max(FARTHEST, Math.min(width / (box.w + 80), height / (box.h + 80))));
  return { k, x: box.x + box.w / 2 - width / 2 / k, y: box.y + box.h / 2 - height / 2 / k };
}
export const toBoard = (v: View, p: Point): Point => ({ x: v.x + p.x / v.k, y: v.y + p.y / v.k });

/** The two corners and the tip of an arrow. */
export function arrowHead(from: Point, to: Point, size = 11): string {
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  const side = (turn: number) => `${round(to.x - size * Math.cos(angle + turn))},${round(to.y - size * Math.sin(angle + turn))}`;
  return `${round(to.x)},${round(to.y)} ${side(0.45)} ${side(-0.45)}`;
}

/** For lists and for people who hear the board instead of seeing it. */
export const KIND_NAMES: Record<Item['kind'], string> = { NOTE: 'Sticky note', TEXT: 'Text', BOX: 'Box', OVAL: 'Oval', DIAMOND: 'Decision', FRAME: 'Area', LINE: 'Line', DRAWING: 'Drawing' };
export function describe(i: Item, items: Items): string {
  const words = i.text.trim().replace(/\s+/g, ' ').slice(0, 60);
  if (i.kind === 'LINE') {
    const name = (id?: string | null) => (id && items[id] ? items[id].text.trim().slice(0, 30) || KIND_NAMES[items[id].kind].toLowerCase() : null);
    const [from, to] = [name(i.from), name(i.to)];
    return `Line${from ? ` from ${from}` : ''}${to ? ` to ${to}` : ''}${words ? `: ${words}` : ''}`;
  }
  return words ? `${KIND_NAMES[i.kind]}: ${words}` : `${KIND_NAMES[i.kind]}${i.kind === 'DRAWING' ? '' : ' without words'}`;
}

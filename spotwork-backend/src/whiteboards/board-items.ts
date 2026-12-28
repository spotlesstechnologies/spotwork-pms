import { randomUUID } from 'node:crypto';
import { badRequest } from '../common/errors.js';

export const ITEM_KINDS = ['NOTE', 'TEXT', 'BOX', 'OVAL', 'DIAMOND', 'FRAME', 'LINE', 'DRAWING'] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];
export const ITEM_COLOURS = ['yellow', 'blue', 'green', 'pink', 'violet', 'orange', 'grey', 'white'] as const;
export type ItemColour = (typeof ITEM_COLOURS)[number];

/** One thing on a whiteboard. Lines run between two things, or between two places. */
export interface BoardItem {
  kind: ItemKind;
  x: number;
  y: number;
  w: number;
  h: number;
  /** What lies above has the greater number. */
  z: number;
  colour: ItemColour;
  text: string;
  /** For a LINE: the things it joins, if any. */
  from?: string | null;
  to?: string | null;
  /** For a LINE: with an arrow at its end. */
  arrow?: boolean;
  /** For a DRAWING: x and y in turn, from its corner. */
  points?: number[];
}

const FAR = 100_000;
const invalid = () => badRequest('INVALID_ITEM', 'Something on the board could not be read. Load it again.');

/** Only what is known is kept, within what a board can show. */
export function cleanItem(input: unknown): BoardItem {
  if (typeof input !== 'object' || input === null) throw invalid();
  const i = input as Record<string, unknown>;
  const number = (value: unknown, least: number, most: number) => {
    if (typeof value !== 'number' || !Number.isFinite(value) || value < least || value > most) throw invalid();
    return Math.round(value * 10) / 10;
  };
  const kind = ITEM_KINDS.find((k) => k === i.kind);
  const colour = ITEM_COLOURS.find((c) => c === i.colour);
  if (!kind || !colour || typeof i.text !== 'string' || i.text.length > 2000) throw invalid();
  // A line may run up or to the left.
  const least = kind === 'LINE' ? -FAR : 1;
  const item: BoardItem = { kind, x: number(i.x, -FAR, FAR), y: number(i.y, -FAR, FAR), w: number(i.w, least, FAR), h: number(i.h, least, FAR), z: Math.round(number(i.z, -FAR, 1e9)), colour, text: i.text };
  if (kind === 'LINE') {
    const end = (value: unknown) => {
      if (value === null || value === undefined) return null;
      if (typeof value !== 'string' || !/^[0-9a-f-]{36}$/.test(value)) throw invalid();
      return value;
    };
    Object.assign(item, { from: end(i.from), to: end(i.to), arrow: i.arrow === true });
  }
  if (kind === 'DRAWING') {
    if (!Array.isArray(i.points) || i.points.length < 4 || i.points.length > 4000 || i.points.length % 2) throw invalid();
    item.points = i.points.map((p) => number(p, -FAR, FAR));
  }
  return item;
}

// ---- templates

export interface BoardTemplate {
  key: string;
  name: string;
  about: string;
  build: () => { id: string; item: BoardItem }[];
}

type Placed = { id: string; item: BoardItem };
const at = (kind: ItemKind, x: number, y: number, w: number, h: number, text = '', colour: ItemColour = 'white', z = 1): Placed => ({ id: randomUUID(), item: { kind, x, y, w, h, z, colour, text } });
const frame = (x: number, y: number, w: number, h: number, text: string) => at('FRAME', x, y, w, h, text, 'grey', 0);
const note = (x: number, y: number, text = '', colour: ItemColour = 'yellow') => at('NOTE', x, y, 160, 120, text, colour, 2);
const join = (a: Placed, b: Placed, text = ''): Placed => ({ id: randomUUID(), item: { kind: 'LINE', x: a.item.x, y: a.item.y, w: 100, h: 0, z: 1, colour: 'grey', text, from: a.id, to: b.id, arrow: true } });
const columns = (names: string[], colours: ItemColour[], hint = '') => names.flatMap((name, i) => [frame(i * 340, 0, 320, 560, name), note(i * 340 + 20, 60, hint, colours[i % colours.length])]);

export const BOARD_TEMPLATES: BoardTemplate[] = [
  { key: 'brainstorm', name: 'Brainstorm', about: 'One question, and room for many ideas', build: () => [at('TEXT', 0, 0, 640, 60, 'What is the question?'), ...(['yellow', 'blue', 'green', 'pink'] as const).map((c, i) => note(i * 180, 100, '', c))] },
  {
    key: 'mind-map',
    name: 'Mind map',
    about: 'Thoughts that grow out of one subject',
    build: () => {
      const middle = at('OVAL', 300, 200, 220, 100, 'Subject', 'violet', 2);
      const around = [[0, 40], [620, 40], [0, 380], [620, 380]].map(([x, y], i) => at('BOX', x!, y!, 180, 70, `Branch ${i + 1}`, 'blue', 2));
      return [middle, ...around, ...around.map((b) => ({ ...join(middle, b), item: { ...join(middle, b).item, arrow: false } }))];
    },
  },
  {
    key: 'flowchart',
    name: 'Flowchart',
    about: 'Steps and decisions in order',
    build: () => {
      const start = at('OVAL', 0, 0, 180, 70, 'Start', 'green', 2);
      const step = at('BOX', 0, 130, 180, 80, 'Step', 'blue', 2);
      const ask = at('DIAMOND', -10, 270, 200, 130, 'Decision?', 'yellow', 2);
      const end = at('OVAL', 0, 470, 180, 70, 'End', 'pink', 2);
      const other = at('BOX', 300, 295, 180, 80, 'Other step', 'blue', 2);
      return [start, step, ask, end, other, join(start, step), join(step, ask), join(ask, end, 'Yes'), join(ask, other, 'No')];
    },
  },
  {
    key: 'journey',
    name: 'User journey',
    about: 'What a customer does, thinks and feels, stage by stage',
    build: () => ['Stage', 'What they do', 'What they think', 'How they feel', 'What we could do better'].flatMap((row, r) => [at('TEXT', 0, r * 150 + 40, 180, 50, row), ...['Hears of us', 'Tries it', 'Buys', 'Comes back'].map((s, c) => note(200 + c * 180, r * 150, r ? '' : s, (['violet', 'blue', 'green', 'pink', 'yellow'] as const)[r]))]),
  },
  { key: 'planning', name: 'Product planning', about: 'What comes now, next and later', build: () => columns(['Now', 'Next', 'Later'], ['green', 'blue', 'grey']) },
  {
    key: 'architecture',
    name: 'Architecture',
    about: 'The parts of a system and how they speak to each other',
    build: () => {
      const people = at('OVAL', 0, 100, 160, 80, 'People', 'yellow', 2);
      const web = at('BOX', 260, 100, 180, 80, 'Web app', 'blue', 2);
      const api = at('BOX', 540, 100, 180, 80, 'API', 'violet', 2);
      const data = at('BOX', 820, 30, 180, 80, 'Database', 'green', 2);
      const others = at('BOX', 820, 170, 180, 80, 'Other services', 'grey', 2);
      return [frame(230, 0, 800, 300, 'Our system'), people, web, api, data, others, join(people, web), join(web, api), join(api, data), join(api, others)];
    },
  },
  { key: 'retrospective', name: 'Sprint retrospective', about: 'What went well, what did not, and what to try', build: () => columns(['Went well', 'Could be better', 'To try next'], ['green', 'pink', 'blue']) },
];

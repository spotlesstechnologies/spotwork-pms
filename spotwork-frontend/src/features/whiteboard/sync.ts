import { createStore, type StoreApi } from 'zustand';
import { ApiError } from '@/shared/lib/api';
import type { Item, Items } from './geometry';

export interface Change {
  id: string;
  /** Null when it is taken away. */
  item: Item | null;
}
export interface Changes {
  seq: number;
  items: Change[];
}
export interface BoardState {
  items: Items;
  /** 'refused' when the server would not take a change; then the board is loaded again. */
  state: 'saved' | 'saving' | 'failed' | 'refused' | 'closed';
  undo: number;
  redo: number;
}
export interface Server {
  pull: (since: number) => Promise<Changes>;
  push: (since: number, changes: Change[]) => Promise<Changes>;
}
type Step = { id: string; before: Item | null; after: Item | null }[];
const MOST_AT_ONCE = 400;
const MOST_STEPS = 200;

export interface Board {
  store: StoreApi<BoardState>;
  /** Shows a change at once and sends it. `silent` ones cannot be undone. */
  change: (changes: Change[], silent?: boolean) => void;
  undo: () => string[];
  redo: () => string[];
  /** Something newer exists, or may exist. */
  behind: (seq?: number) => void;
  /** Sends what is waiting. True when nothing is left. */
  flush: () => Promise<boolean>;
  unsent: () => boolean;
  stop: () => void;
}

/**
 * Keeps the board on this screen the same as the one on the server. One request
 * at a time; what was changed here and is not stored yet wins over what arrives.
 */
export function createBoard(start: Changes, server: Server, wait = 250, retry = 5000): Board {
  const store = createStore<BoardState>(() => ({ items: Object.fromEntries(start.items.flatMap(({ id, item }) => (item ? [[id, item]] : []))), state: 'saved', undo: 0, redo: 0 }));
  let seq = start.seq;
  let known = start.seq;
  let asked = false;
  let waiting = new Map<string, Item | null>();
  let sending = new Map<string, Item | null>();
  let running: Promise<void> | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  const past: Step[] = [];
  const future: Step[] = [];

  const show = (changes: Change[]) => {
    const items = { ...store.getState().items };
    for (const { id, item } of changes) {
      if (item) items[id] = item;
      else delete items[id];
    }
    store.setState({ items, undo: past.length, redo: future.length });
  };
  const receive = (got: Changes) => {
    seq = Math.max(seq, got.seq);
    known = Math.max(known, seq);
    show(got.items.filter((c) => !waiting.has(c.id)));
  };
  const later = (ms: number) => {
    clearTimeout(timer);
    if (!stopped) timer = setTimeout(() => void work(), ms);
  };
  async function rounds() {
    while (waiting.size || asked || known > seq) {
      try {
        if (waiting.size) {
          const all = [...waiting];
          sending = new Map(all.slice(0, MOST_AT_ONCE));
          waiting = new Map(all.slice(MOST_AT_ONCE));
          store.setState({ state: 'saving' });
          const got = await server.push(seq, [...sending].map(([id, item]) => ({ id, item })));
          sending = new Map();
          receive(got);
        } else {
          asked = false;
          receive(await server.pull(seq));
        }
      } catch (error) {
        waiting = new Map([...sending, ...waiting]);
        sending = new Map();
        const status = error instanceof ApiError ? error.status : 0;
        if (status === 403 || status === 404) store.setState({ state: 'closed' });
        else if (status >= 400 && status < 500 && status !== 429 && status !== 401) store.setState({ state: 'refused' });
        else {
          asked = true;
          store.setState({ state: 'failed' });
          later(retry);
        }
        return;
      }
    }
    store.setState({ state: 'saved' });
  }
  const over = () => ['refused', 'closed'].includes(store.getState().state);
  const work = async () => {
    clearTimeout(timer);
    if (over()) return;
    running ??= rounds().finally(() => (running = null));
    await running;
  };
  const send = (changes: Change[]) => {
    for (const { id, item } of changes) waiting.set(id, item);
    show(changes);
    if (over()) return;
    store.setState({ state: 'saving' });
    later(wait);
  };
  const step = (from: Step[], to: Step[], pick: (s: Step[number]) => Item | null) => {
    const last = from.pop();
    if (!last) return [];
    to.push(last);
    send(last.map((s) => ({ id: s.id, item: pick(s) })));
    return last.filter((s) => pick(s)).map((s) => s.id);
  };
  return {
    store,
    change: (changes, silent) => {
      if (!changes.length) return;
      const { items } = store.getState();
      if (!silent) {
        past.push(changes.map(({ id, item }) => ({ id, before: items[id] ?? null, after: item })));
        if (past.length > MOST_STEPS) past.shift();
        future.length = 0;
      }
      send(changes);
    },
    undo: () => step(past, future, (s) => s.before),
    redo: () => step(future, past, (s) => s.after),
    behind: (to) => {
      if (to === undefined) asked = true;
      else known = Math.max(known, to);
      if (!running) void work();
    },
    flush: async () => {
      await work();
      return !waiting.size && !sending.size;
    },
    unsent: () => waiting.size > 0 || sending.size > 0,
    stop: () => {
      stopped = true;
      clearTimeout(timer);
    },
  };
}

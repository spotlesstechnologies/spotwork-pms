import type { Schemas } from '@/shared/lib/api';

type Category = Schemas['StatusCategory'];

export interface DraftStatus {
  key: string;
  name: string;
  category: Category;
  next: string[];
  /** Tasks it holds, or will hold once saved. */
  tasks: number;
}

export interface Draft {
  version: number;
  statuses: DraftStatus[];
  /** Saved statuses that will be deleted, and where their tasks go. */
  removed: { from: string; to?: string }[];
}

export const CATEGORIES: [Category, string][] = [
  ['BACKLOG', 'Not planned yet'],
  ['TODO', 'Ready to start'],
  ['ACTIVE', 'Being worked on'],
  ['DONE', 'Finished'],
  ['CANCELLED', 'Cancelled'],
];
const isOpen = (c: Category) => c !== 'DONE' && c !== 'CANCELLED';
/** The API refuses changes that would finish, cancel or reopen tasks, so the screen does not offer them. */
export const sameOutcome = (a: Category, b: Category) => a === b || (isOpen(a) && isOpen(b));

export const toDraft = (p: Schemas['ProjectDto']): Draft => ({
  version: p.workflowVersion,
  statuses: p.statuses.map((s) => ({ key: s.id, name: s.name, category: s.category, next: s.nextIds, tasks: s.taskCount })),
  removed: [],
});

const edit = (d: Draft, key: string, change: Partial<DraftStatus>): Draft => ({
  ...d,
  statuses: d.statuses.map((s) => (s.key === key ? { ...s, ...change } : s)),
});

export const rename = (d: Draft, key: string, name: string) => edit(d, key, { name });
export const recategorise = (d: Draft, key: string, category: Category) => edit(d, key, { category });

export function setMove(d: Draft, from: string, to: string, allowed: boolean): Draft {
  const next = d.statuses.find((s) => s.key === from)?.next ?? [];
  return edit(d, from, { next: allowed ? [...next.filter((k) => k !== to), to] : next.filter((k) => k !== to) });
}

export function reorder(d: Draft, key: string, by: -1 | 1): Draft {
  const statuses = [...d.statuses];
  const at = statuses.findIndex((s) => s.key === key);
  const other = statuses[at + by];
  if (at < 0 || !other) return d;
  statuses[at + by] = statuses[at]!;
  statuses[at] = other;
  return { ...d, statuses };
}

/** Before the first finished status, joined both ways to all other open work. Tick less to be stricter. */
export function add(d: Draft, key: string, name: string, category: Category): Draft {
  const open = d.statuses.filter((s) => isOpen(s.category)).map((s) => s.key);
  const linked = d.statuses.map((s) => (open.includes(s.key) ? { ...s, next: [...s.next, key] } : s));
  const next = isOpen(category) ? open : [];
  const at = isOpen(category) ? linked.findIndex((s) => !isOpen(s.category)) : linked.length;
  return { ...d, statuses: linked.toSpliced(at < 0 ? linked.length : at, 0, { key, name, category, next, tasks: 0 }) };
}

/** `to` receives its tasks, and those of statuses deleted earlier that were heading for it. */
export function remove(d: Draft, key: string, to?: string): Draft {
  const gone = d.statuses.find((s) => s.key === key);
  if (!gone) return d;
  const removed = d.removed.map((r) => (r.to === key ? { ...r, to } : r));
  return {
    ...d,
    removed: gone.key.startsWith('new-') ? removed : [...removed, { from: key, to }],
    statuses: d.statuses
      .filter((s) => s.key !== key)
      .map((s) => ({ ...s, next: s.next.filter((k) => k !== key), tasks: s.key === to ? s.tasks + gone.tasks : s.tasks })),
  };
}

export const toBody = (d: Draft): Schemas['SaveWorkflowDto'] => ({
  version: d.version,
  statuses: d.statuses.map(({ key, name, category, next }) => ({ key, name: name.trim(), category, next })),
  replacements: d.removed.flatMap(({ from, to }) => (to ? [{ from, to }] : [])),
});

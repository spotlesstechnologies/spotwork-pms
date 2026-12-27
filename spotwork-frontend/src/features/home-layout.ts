/** The panels of the dashboard in their usual order, and the room each takes on a wide screen, which has three columns. */
export const PANELS = [
  ['projects', 'Projects', ''],
  ['status', 'Task Overview', ''],
  ['schedule', 'My Schedule', ''],
  ['tasks', 'My Tasks', ''],
  ['activity', 'Recent Activity', ''],
  ['meetings', 'Upcoming Meetings', ''],
  ['actions', 'Quick Actions', 'md:col-span-2'],
  ['mentions', 'Mentions', ''],
  ['team', 'Your Team', 'xl:col-span-2'],
  ['calendar', 'Calendar', ''],
  ['line', 'Reporting Line', ''],
  ['places', 'Where You Work', ''],
] as const;
export type PanelName = (typeof PANELS)[number][0];
export interface Layout {
  order: string[];
  hidden: string[];
}

const NAMES: PanelName[] = PANELS.map(([name]) => name);
const known = (name: string): name is PanelName => (NAMES as string[]).includes(name);

/** Chosen ones first, then any added to SpotWork since. Names that no longer exist are passed over. */
export function arranged({ order }: Pick<Layout, 'order'>): PanelName[] {
  const chosen = order.filter(known);
  return [...chosen, ...NAMES.filter((n) => !chosen.includes(n))];
}

export function moved(names: PanelName[], name: PanelName, by: -1 | 1): PanelName[] {
  const from = names.indexOf(name);
  const to = from + by;
  if (to < 0 || to >= names.length) return names;
  const next = [...names];
  [next[from], next[to]] = [next[to]!, next[from]!];
  return next;
}

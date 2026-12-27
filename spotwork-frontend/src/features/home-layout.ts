/** The panels of Home in their usual order, and how many of twelve columns each takes on a wide screen. */
export const PANELS = [
  ['projects', 'Projects', 'xl:col-span-5'],
  ['status', 'Tasks by status', 'xl:col-span-4'],
  ['calendar', 'Calendar', 'xl:col-span-3'],
  ['tasks', 'My tasks', 'xl:col-span-5'],
  ['activity', 'Recent activity', 'xl:col-span-4'],
  ['meetings', 'Coming up', 'xl:col-span-3'],
  ['actions', 'Quick actions', 'xl:col-span-5'],
  ['mentions', 'Mentions', 'xl:col-span-4'],
  ['line', 'Reporting line', 'xl:col-span-3'],
  ['places', 'Where you work', 'xl:col-span-5'],
  ['team', 'Your team', 'xl:col-span-7'],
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

import { shiftDay } from '../lib/format';

/** Calendar days between two dates such as 2027-01-31. */
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
const mondayOf = (day: string) => shiftDay(day, -((new Date(day).getUTCDay() + 6) % 7));
const LONGEST = 3 * 366;

/** Whole weeks around everything shown and today, so nothing touches the edge. At most three years. */
export function timelineRange(days: string[], today: string): { from: string; to: string } {
  const sorted = [...days, today].sort();
  let from = mondayOf(shiftDay(sorted[0]!, -7));
  let to = shiftDay(mondayOf(shiftDay(sorted.at(-1)!, 14)), 6);
  // A mistyped year must not stretch the page out of use. Today always stays.
  if (daysBetween(from, to) > LONGEST) {
    const earliest = mondayOf(shiftDay(today, -366));
    if (from < earliest) from = earliest;
    const latest = shiftDay(from, LONGEST);
    if (to > latest) to = latest;
  }
  return { from, to };
}

/** Months, or parts of months, with the days each one covers. */
export function monthsIn(from: string, to: string): { month: string; days: number }[] {
  const months: { month: string; days: number }[] = [];
  for (let day = from; day <= to; ) {
    const [year, month] = day.split('-').map(Number) as [number, number];
    const next = new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10);
    const end = next > to ? shiftDay(to, 1) : next;
    months.push({ month: day.slice(0, 7), days: daysBetween(day, end) });
    day = end;
  }
  return months;
}

export const mondaysIn = (from: string, to: string): string[] =>
  Array.from({ length: Math.floor(daysBetween(mondayOf(from), to) / 7) + 1 }, (_, i) => shiftDay(mondayOf(from), i * 7)).filter((d) => d >= from && d <= to);

interface Planned {
  id: string;
  startDate: string | null;
  dueDate: string | null;
  parentRef: string | null;
  ref: string;
}
const begins = (t: Planned) => (t.startDate ?? t.dueDate ?? '9999').slice(0, 10);

/** Earliest first and undated last, with subtasks under their main task. */
export function inOrder<T extends Planned>(tasks: T[]): T[] {
  const sorted = tasks.toSorted((a, b) => begins(a).localeCompare(begins(b)));
  const refs = new Set(tasks.map((t) => t.ref));
  return sorted
    .filter((t) => !t.parentRef || !refs.has(t.parentRef))
    .flatMap((t) => [t, ...sorted.filter((s) => s.parentRef === t.ref)]);
}

/** A task planned to be under way before the one it waits for is due. */
export function tooSoon(task: Planned, blocker: Planned): boolean {
  const start = (task.startDate ?? task.dueDate)?.slice(0, 10);
  const ready = (blocker.dueDate ?? blocker.startDate)?.slice(0, 10);
  return Boolean(start && ready && start < ready);
}

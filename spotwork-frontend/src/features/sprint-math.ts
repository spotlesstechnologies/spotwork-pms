import { plural, shiftDay } from '@/shared/lib/format';

const days = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
const isWorkingDay = (day: string) => ![0, 6].includes(new Date(day).getUTCDay());

/** What would be left after each day at an even pace, resting at weekends. The first value is the start. */
export function evenPace(total: number, start: string, end: string): number[] {
  const all = Array.from({ length: days(start, end) + 1 }, (_, i) => shiftDay(start, i));
  const working = all.filter(isWorkingDay);
  const counted = working.length ? working : all;
  return [total, ...all.map((day) => total * (1 - counted.filter((d) => d <= day).length / counted.length))];
}

/** Whole numbers from 0 to at least `max`, in at most five steps. */
export function ticks(max: number): number[] {
  const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000].find((s) => max / s <= 5) ?? Math.ceil(max / 4);
  return Array.from({ length: Math.max(1, Math.ceil(max / step)) + 1 }, (_, i) => i * step);
}

export function timeLeft(end: string, today: string): string {
  const left = days(today, end.slice(0, 10));
  if (left < 0) return `Ended ${plural(-left, 'day')} ago`;
  return left ? `Ends in ${plural(left, 'day')}` : 'Ends today';
}

/** The next free number, and two weeks after everything already planned. */
export function suggestSprint(sprints: { name: string; endDate: string; state: string }[], today: string) {
  const used = sprints.map((s) => Number(/(\d+)$/.exec(s.name)?.[1] ?? 0));
  const lastDay = sprints
    .filter((s) => s.state !== 'COMPLETED')
    .map((s) => s.endDate.slice(0, 10))
    .sort()
    .at(-1);
  const startDate = lastDay && lastDay >= today ? shiftDay(lastDay, 1) : today;
  return { name: `Sprint ${Math.max(0, ...used) + 1}`, startDate, endDate: shiftDay(startDate, 13) };
}

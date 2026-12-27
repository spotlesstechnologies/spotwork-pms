import { addDays, DAY, dayOf } from '../common/company-day.js';
import type { Frequency } from '../generated/prisma/client.js';
import { onOrAfter } from '../projects/recurrence.js';

export interface Timing {
  startsAt: Date;
  endsAt: Date;
  /** Null when it happens once. */
  frequency: Frequency | null;
  every: number;
  /** The last day it may start on. */
  until: Date | null;
}
export interface Occurrence {
  /** The company's date it starts on, which tells it from the others. */
  day: Date;
  start: Date;
  end: Date;
}

/** Those that are going on at some moment between two instants, in order. */
export function occurrences({ startsAt, endsAt, frequency, every, until }: Timing, from: Date, to: Date): Occurrence[] {
  const first = dayOf(startsAt);
  const length = endsAt.getTime() - startsAt.getTime();
  const on = (day: Date): Occurrence => {
    const start = new Date(day.getTime() + startsAt.getTime() - first.getTime());
    return { day, start, end: new Date(start.getTime() + length) };
  };
  if (!frequency) return startsAt < to && endsAt > from ? [on(first)] : [];
  const rule = { frequency, every, startDate: first };
  const found: Occurrence[] = [];
  let day = onOrAfter(rule, new Date(dayOf(from).getTime() - Math.ceil(length / DAY) * DAY));
  for (; !until || day <= until; day = onOrAfter(rule, addDays(day, 1))) {
    const one = on(day);
    if (one.start >= to) break;
    if (one.end > from) found.push(one);
  }
  return found;
}

import { addDays, DAY } from '../common/company-day.js';
import type { Frequency } from '../generated/prisma/client.js';

export interface Rule {
  frequency: Frequency;
  /** Every 2 weeks, for instance. Always 1 for WEEKDAYS. */
  every: number;
  /** The first day. Later ones are counted from it, so a monthly rule on the 31st never drifts. */
  startDate: Date;
}

const days = (from: Date, to: Date) => Math.round((to.getTime() - from.getTime()) / DAY);

/** The first day of the rule that is not before `from`. */
export function onOrAfter({ frequency, every, startDate }: Rule, from: Date): Date {
  if (frequency === 'WEEKDAYS') {
    const day = from > startDate ? from : startDate;
    const weekday = day.getUTCDay();
    return addDays(day, weekday === 6 ? 2 : weekday === 0 ? 1 : 0);
  }
  if (from <= startDate) return startDate;
  if (frequency === 'MONTHLY') {
    const months = (from.getUTCFullYear() - startDate.getUTCFullYear()) * 12 + from.getUTCMonth() - startDate.getUTCMonth();
    const steps = Math.floor(months / every);
    const day = addMonths(startDate, steps * every);
    return day >= from ? day : addMonths(startDate, (steps + 1) * every);
  }
  const step = every * (frequency === 'WEEKLY' ? 7 : 1);
  return addDays(startDate, Math.ceil(days(startDate, from) / step) * step);
}

/** The same day of a later month, or its last day when it is shorter. */
function addMonths(date: Date, months: number): Date {
  const [year, month] = [date.getUTCFullYear(), date.getUTCMonth() + months];
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(date.getUTCDate(), last)));
}

/**
 * What to do when `next` has arrived: the latest day that has come, and the one
 * after it. Days missed while the server was off give one task, not a pile of them.
 */
export function advance(rule: Rule, next: Date, until: Date): { day: Date; next: Date } {
  let day = next;
  let after = onOrAfter(rule, addDays(day, 1));
  while (after <= until) {
    day = after;
    after = onOrAfter(rule, addDays(day, 1));
  }
  return { day, next: after };
}

import { addDays, today } from '../common/company-day.js';
import { badRequest } from '../common/errors.js';

export const PERIODS = ['THIS_WEEK', 'LAST_WEEK', 'THIS_MONTH', 'LAST_MONTH', 'THIS_QUARTER', 'LAST_QUARTER', 'THIS_YEAR', 'LAST_30_DAYS', 'LAST_12_WEEKS', 'CUSTOM'] as const;
export type Period = (typeof PERIODS)[number];
export type Step = 'WEEK' | 'MONTH';
const LONGEST = 2 * 366;

const month = (day: Date, shift = 0) => new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth() + shift, 1));
/** The first day of the week or month that a day is in. */
export const startOfStep = (day: Date, by: Step) => (by === 'WEEK' ? addDays(day, -((day.getUTCDay() + 6) % 7)) : month(day));
export const shiftStep = (start: Date, by: Step, steps: number) => (by === 'WEEK' ? addDays(start, 7 * steps) : month(start, steps));

/** First and last day. A period that has begun runs until today. */
export function daysOf(period: Period, from?: string | null, to?: string | null, now = today()): [Date, Date] {
  const monday = startOfStep(now, 'WEEK');
  const quarter = month(now, -(now.getUTCMonth() % 3));
  switch (period) {
    case 'THIS_WEEK':
      return [monday, now];
    case 'LAST_WEEK':
      return [addDays(monday, -7), addDays(monday, -1)];
    case 'THIS_MONTH':
      return [month(now), now];
    case 'LAST_MONTH':
      return [month(now, -1), addDays(month(now), -1)];
    case 'THIS_QUARTER':
      return [quarter, now];
    case 'LAST_QUARTER':
      return [month(quarter, -3), addDays(quarter, -1)];
    case 'THIS_YEAR':
      return [new Date(Date.UTC(now.getUTCFullYear(), 0, 1)), now];
    case 'LAST_30_DAYS':
      return [addDays(now, -29), now];
    case 'LAST_12_WEEKS':
      return [addDays(monday, -77), now];
    case 'CUSTOM': {
      if (!from || !to) throw badRequest('INVALID_DATES', 'Choose the first and the last day.');
      const [start, end] = [new Date(from), new Date(to)];
      if (end < start || end > addDays(start, LONGEST)) throw badRequest('INVALID_DATES', 'Choose up to two years, with the last day after the first.');
      return [start, end];
    }
  }
}

/** The weeks or months that a period touches, by their first day. */
export function stepsIn(by: Step, from: Date, to: Date): Date[] {
  const starts: Date[] = [];
  for (let start = startOfStep(from, by); start <= to; start = shiftStep(start, by, 1)) starts.push(start);
  return starts;
}

import { DAY } from '../common/company-day.js';

export interface ShiftTimes {
  day: Date;
  startMinute: number;
  endMinute: number;
}
/** Hours between two shifts below which the planner is warned. */
export const REST_MINUTES = 11 * 60;
export const LONGEST_SHIFT = 16 * 60;

const at = (s: ShiftTimes) => {
  const midnight = s.day.getTime() / 60_000;
  return [midnight + s.startMinute, midnight + s.endMinute] as const;
};
export function overlaps(a: ShiftTimes, b: ShiftTimes): boolean {
  const [[a0, a1], [b0, b1]] = [at(a), at(b)];
  return a0 < b1 && b0 < a1;
}
export function tooClose(a: ShiftTimes, b: ShiftTimes): boolean {
  const [[a0, a1], [b0, b1]] = [at(a), at(b)];
  const gap = Math.max(a0, b0) - Math.min(a1, b1);
  return gap >= 0 && gap < REST_MINUTES;
}
/** The Monday of its week. */
export const mondayOf = (day: Date) => new Date(day.getTime() - ((day.getUTCDay() + 6) % 7) * DAY);

import { DAY } from '../common/company-day.js';

export const GOAL_PACES = ['DONE', 'ON_TRACK', 'AT_RISK', 'BEHIND'] as const;
export type GoalPace = (typeof GOAL_PACES)[number];

/** How far from the start to the target, from 0 to 100. Works just as well when a smaller number is better. */
export function progressOf(start: number, target: number, current: number): number {
  if (start === target) return current === target ? 100 : 0;
  return Math.round(Math.min(1, Math.max(0, (current - start) / (target - start))) * 100);
}

/** The share of the time that has passed, from 0 to 100. */
export function elapsed(startDate: Date, endDate: Date, day: Date): number {
  const length = endDate.getTime() - startDate.getTime() + DAY;
  return Math.round(Math.min(1, Math.max(0, (day.getTime() - startDate.getTime() + DAY) / length)) * 100);
}

/** Compares progress with the time that has passed: up to 10 points behind is on track, up to 30 is at risk. */
export function paceOf(progress: number, passed: number): GoalPace {
  if (progress >= 100) return 'DONE';
  const gap = passed - progress;
  return gap <= 10 ? 'ON_TRACK' : gap <= 30 ? 'AT_RISK' : 'BEHIND';
}

export const mean = (values: number[]) => (values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : 0);

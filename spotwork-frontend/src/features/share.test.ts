import { describe, expect, it } from 'vitest';
import { percentages, weekNumber } from '@/shared/lib/share';

describe('percentages', () => {
  it('always add up to 100', () => {
    expect(percentages([1, 1, 1])).toEqual([34, 33, 33]);
    expect(percentages([5, 0, 3]).reduce((a, b) => a + b)).toBe(100);
    expect(percentages([7])).toEqual([100]);
  });
  it('are nothing when there is nothing', () => expect(percentages([0, 0])).toEqual([0, 0]));
});

describe('the week of the year', () => {
  it.each([
    ['2027-01-01', 53],
    ['2027-01-04', 1],
    ['2026-12-27', 52],
    ['2026-12-28', 53],
    ['2024-12-30', 1],
  ])('%s is in week %i', (day, week) => expect(weekNumber(day)).toBe(week));
});

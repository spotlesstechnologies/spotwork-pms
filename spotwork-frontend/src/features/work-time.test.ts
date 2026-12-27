import { describe, expect, it } from 'vitest';
import { dayNames, days, formatMinutes, formatTime, fromClock, toClock, weekOf } from '@/shared/work/work-time';

describe('hours of work', () => {
  it('says how long in hours and minutes', () => {
    expect([0, 45, 60, 450].map(formatMinutes)).toEqual(['0 h', '45 min', '1 h', '7 h 30 min']);
    expect([days(1), days(0.5), days(20)]).toEqual(['1 day', '0.5 days', '20 days']);
  });
  it('writes times in the company time, wherever the reader is', () => {
    expect(formatTime('2027-01-04T07:05:00.000Z')).toBe('08:05');
    expect(fromClock(toClock(485))).toBe(485);
    expect(toClock(1440)).toBe('23:59');
  });
  it('starts a week on Monday', () => {
    expect(['2027-01-04', '2027-01-10', '2027-01-11'].map((d) => weekOf(d))).toEqual(['2027-01-04', '2027-01-04', '2027-01-11']);
    expect(weekOf('2027-01-10', 1)).toBe('2027-01-10');
  });
  it('names the days of a schedule', () => {
    expect(dayNames([1, 2, 3, 4, 5])).toBe('Monday to Friday');
    expect(dayNames([0, 6, 5])).toBe('Friday to Sunday');
    expect(dayNames([3, 1])).toBe('Monday, Wednesday');
  });
});

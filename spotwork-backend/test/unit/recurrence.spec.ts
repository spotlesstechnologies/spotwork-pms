import { describe, expect, it } from 'vitest';
import { advance, onOrAfter, type Rule } from '../../src/projects/recurrence.js';

const day = (text: string) => new Date(text);
const rule = (frequency: Rule['frequency'], every: number, start: string): Rule => ({ frequency, every, startDate: day(start) });
/** The first few days of a rule. */
function days(r: Rule, count: number): string[] {
  const found: string[] = [];
  let from = r.startDate;
  while (found.length < count) {
    const next = onOrAfter(r, from);
    found.push(next.toISOString().slice(0, 10));
    from = new Date(next.getTime() + 86_400_000);
  }
  return found;
}

describe('repeating days', () => {
  it('counts days and weeks from the first one', () => {
    expect(days(rule('DAILY', 3, '2027-01-30'), 3)).toEqual(['2027-01-30', '2027-02-02', '2027-02-05']);
    expect(days(rule('WEEKLY', 2, '2027-01-04'), 3)).toEqual(['2027-01-04', '2027-01-18', '2027-02-01']);
    expect(onOrAfter(rule('WEEKLY', 2, '2027-01-04'), day('2027-01-11'))).toEqual(day('2027-01-18'));
  });

  it('leaves out weekends, even when it starts on one', () => {
    expect(days(rule('WEEKDAYS', 1, '2027-01-02'), 6)).toEqual(['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08', '2027-01-11']);
  });

  it('uses the last day of a short month, and returns to the 31st afterwards', () => {
    expect(days(rule('MONTHLY', 1, '2027-12-31'), 5)).toEqual(['2027-12-31', '2028-01-31', '2028-02-29', '2028-03-31', '2028-04-30']);
    expect(days(rule('MONTHLY', 5, '2027-01-15'), 3)).toEqual(['2027-01-15', '2027-06-15', '2027-11-15']);
  });

  it('gives the latest day only, after several were missed', () => {
    const weekly = rule('WEEKLY', 1, '2027-01-04');
    expect(advance(weekly, day('2027-01-04'), day('2027-01-04'))).toEqual({ day: day('2027-01-04'), next: day('2027-01-11') });
    expect(advance(weekly, day('2027-01-11'), day('2027-02-03'))).toEqual({ day: day('2027-02-01'), next: day('2027-02-08') });
  });
});

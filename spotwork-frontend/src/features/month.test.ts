import { describe, expect, it } from 'vitest';
import { latestWorkingDay } from '@/shared/lib/format';
import { shiftMonth, weeksOf } from '@/shared/work/month';

describe('shiftMonth', () => {
  it.each([
    ['2026-12', 1, '2027-01'],
    ['2027-01', -1, '2026-12'],
    ['2027-01', 1, '2027-02'],
  ])('%s moved by %i is %s', (month, by, result) => expect(shiftMonth(month, by)).toBe(result));
});

describe('weeksOf', () => {
  it('starts on Monday and covers the whole month', () => {
    const weeks = weeksOf('2027-01');
    expect(weeks).toHaveLength(5);
    expect(weeks[0]![0]).toBe('2026-12-28');
    expect(weeks.at(-1)![6]).toBe('2027-01-31');
  });

  it('takes four weeks or six when the month needs them', () => {
    expect(weeksOf('2027-02')).toHaveLength(4);
    expect(weeksOf('2027-05')).toHaveLength(6);
  });

  it('includes 29 February', () => {
    expect(weeksOf('2028-02').flat()).toContain('2028-02-29');
  });
});

describe('latestWorkingDay', () => {
  it.each([
    ['2027-01-01', '2027-01-01'],
    ['2027-01-02', '2027-01-01'],
    ['2027-01-03', '2027-01-01'],
    ['2027-01-04', '2027-01-04'],
  ])('on %s it is %s', (day, result) => expect(latestWorkingDay(day)).toBe(result));
});

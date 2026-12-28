import { expect, it } from 'vitest';
import { describeRepeat } from '@/shared/work/repeat';

it('puts a repeating rule into words', () => {
  const say = (frequency: 'DAILY' | 'WEEKDAYS' | 'WEEKLY' | 'MONTHLY', every: number, startDate: string) => describeRepeat({ frequency, every, startDate });
  expect(say('DAILY', 1, '2027-01-04')).toBe('Every day');
  expect(say('WEEKDAYS', 1, '2027-01-04')).toBe('Every weekday');
  expect(say('WEEKLY', 2, '2027-01-04T00:00:00.000Z')).toBe('Every 2 weeks on Monday');
  expect(say('MONTHLY', 1, '2027-01-15')).toBe('Every month on day 15');
  expect(say('MONTHLY', 3, '2027-01-31')).toBe('Every 3 months on day 31, or the last day');
});

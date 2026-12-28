import { expect, it } from 'vitest';
import { shiftEnds, shiftHours, shiftStarts } from '@/shared/work/work-time';

it('says when a shift ends on the next day', () => {
  expect(shiftHours({ startMinute: 480, endMinute: 990 })).toBe('08:00 to 16:30');
  expect(shiftHours({ startMinute: 1320, endMinute: 1800 })).toBe('22:00 to 06:00, next day');
  expect(shiftHours({ startMinute: 960, endMinute: 1440 })).toBe('16:00 to 00:00');
});

it('a shift begins and ends by the clock of the company', () => {
  const night = { day: '2027-03-01T00:00:00.000Z', startMinute: 1320, endMinute: 1800 };
  expect(new Date(shiftStarts(night)).toISOString()).toBe('2027-03-01T21:00:00.000Z');
  expect(new Date(shiftEnds(night)).toISOString()).toBe('2027-03-02T05:00:00.000Z');
});

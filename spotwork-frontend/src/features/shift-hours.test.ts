import { expect, it } from 'vitest';
import { shiftHours } from '@/shared/work/work-time';

it('says when a shift ends on the next day', () => {
  expect(shiftHours({ startMinute: 480, endMinute: 990 })).toBe('08:00 to 16:30');
  expect(shiftHours({ startMinute: 1320, endMinute: 1800 })).toBe('22:00 to 06:00, next day');
  expect(shiftHours({ startMinute: 960, endMinute: 1440 })).toBe('16:00 to 00:00');
});

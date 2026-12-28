import { expect, it } from 'vitest';
import { mondayOf, overlaps, tooClose } from '../../src/shifts/shift-rules.js';

const shift = (day: string, from: number, to: number) => ({ day: new Date(day), startMinute: from * 60, endMinute: to * 60 });

it('knows a night shift reaches into the next day', () => {
  const night = shift('2027-01-04', 22, 30);
  expect(overlaps(night, shift('2027-01-05', 5, 9))).toBe(true);
  expect(overlaps(night, shift('2027-01-05', 6, 14))).toBe(false);
  expect(tooClose(night, shift('2027-01-05', 6, 14))).toBe(true);
  expect(tooClose(night, shift('2027-01-05', 17, 23))).toBe(false);
  expect(tooClose(shift('2027-01-05', 17, 23), night)).toBe(false);
});

it('finds the Monday of a week, from Sunday too', () => {
  expect(mondayOf(new Date('2027-01-10')).toISOString()).toContain('2027-01-04');
  expect(mondayOf(new Date('2027-01-04')).toISOString()).toContain('2027-01-04');
});

import { describe, expect, it } from 'vitest';
import { daysOf, elsewhere, fromThere, whenOf } from '@/shared/work/event-time';

const event = (start: string, end: string, allDay = false) => ({ start, end, allDay });

describe('event times', () => {
  it('reads and writes the Lagos clock', () => {
    expect(fromThere('2027-03-01', '00:30')).toBe('2027-02-28T23:30:00.000Z');
    expect(whenOf(event('2027-02-28T23:30:00Z', '2027-03-01T00:30:00Z'))).toBe('Monday 1 March, 00:30 to 01:30');
  });

  it('gives a whole day one day, not two', () => {
    const closed = event('2027-02-28T23:00:00Z', '2027-03-01T23:00:00Z', true);
    expect(daysOf(closed)).toEqual(['2027-03-01']);
    expect(whenOf(closed)).toBe('Monday 1 March, all day');
    expect(whenOf({ ...closed, end: '2027-03-03T23:00:00Z' })).toBe('Monday 1 March to Wednesday 3 March');
  });

  it('shows one that passes midnight on both days', () => {
    const night = event('2027-03-01T21:00:00Z', '2027-03-02T05:00:00Z');
    expect(daysOf(night)).toEqual(['2027-03-01', '2027-03-02']);
    expect(whenOf(night)).toBe('Monday 1 March, 22:00 to Tuesday 2 March, 06:00');
  });

  it('notices a reader in another time zone', () => {
    expect(elsewhere({ getTimezoneOffset: () => -60 } as Date)).toBe(false);
    expect(elsewhere({ getTimezoneOffset: () => 0 } as Date)).toBe(true);
  });
});

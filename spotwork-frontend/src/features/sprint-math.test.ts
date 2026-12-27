import { describe, expect, it } from 'vitest';
import { ticks } from '@/shared/lib/ticks';
import { evenPace, suggestSprint, timeLeft } from './sprint-math';

describe('evenPace', () => {
  it('falls on working days and rests at the weekend', () => {
    // 2027-01-07 is a Thursday.
    expect(evenPace(8, '2027-01-07', '2027-01-12')).toEqual([8, 6, 4, 4, 4, 2, 0]);
  });
  it('still reaches zero when every day is a weekend', () => {
    expect(evenPace(4, '2027-01-09', '2027-01-10')).toEqual([4, 2, 0]);
  });
});

describe('ticks', () => {
  it.each([
    [0, [0, 1]],
    [3, [0, 1, 2, 3]],
    [24, [0, 5, 10, 15, 20, 25]],
    [130, [0, 50, 100, 150]],
  ])('cover %i', (max, expected) => expect(ticks(max)).toEqual(expected));
});

describe('timeLeft', () => {
  it.each([
    ['2027-01-10T00:00:00.000Z', 'Ends in 3 days'],
    ['2027-01-08', 'Ends in 1 day'],
    ['2027-01-07', 'Ends today'],
    ['2027-01-05', 'Ended 2 days ago'],
  ])('of a sprint ending %s', (end, text) => expect(timeLeft(end, '2027-01-07')).toBe(text));
});

describe('suggestSprint', () => {
  it('follows the last planned sprint', () => {
    const sprints = [
      { name: 'Sprint 9', endDate: '2027-01-20T00:00:00.000Z', state: 'PLANNED' },
      { name: 'Launch', endDate: '2027-03-01T00:00:00.000Z', state: 'COMPLETED' },
    ];
    expect(suggestSprint(sprints, '2027-01-07')).toEqual({ name: 'Sprint 10', startDate: '2027-01-21', endDate: '2027-02-03' });
  });
  it('begins today when nothing is planned, or the plan is behind', () => {
    expect(suggestSprint([], '2027-01-07')).toEqual({ name: 'Sprint 1', startDate: '2027-01-07', endDate: '2027-01-20' });
    expect(suggestSprint([{ name: 'Sprint 1', endDate: '2027-01-02', state: 'ACTIVE' }], '2027-01-07').startDate).toBe('2027-01-07');
  });
});

import { describe, expect, it } from 'vitest';
import { daysBetween, inOrder, mondaysIn, monthsIn, timelineRange, tooSoon } from '@/shared/work/timeline-math';

describe('timelineRange', () => {
  it('covers whole weeks around the work and today', () => {
    // 2027-01-07 is a Thursday.
    expect(timelineRange(['2027-01-20'], '2027-01-07')).toEqual({ from: '2026-12-28', to: '2027-02-07' });
    expect(timelineRange([], '2027-01-07')).toEqual({ from: '2026-12-28', to: '2027-01-24' });
  });
  it('keeps today in view when a year is mistyped', () => {
    for (const wrong of ['2207-01-20', '1927-01-20']) {
      const { from, to } = timelineRange([wrong, '2027-01-20'], '2027-01-07');
      expect(from <= '2027-01-07' && to >= '2027-01-07').toBe(true);
      expect(daysBetween(from, to)).toBeLessThanOrEqual(3 * 366);
    }
  });
});

describe('the scale', () => {
  it('splits into months that add up to the whole', () => {
    const months = monthsIn('2026-12-28', '2027-02-07');
    expect(months).toEqual([{ month: '2026-12', days: 4 }, { month: '2027-01', days: 31 }, { month: '2027-02', days: 7 }]);
    expect(months.reduce((n, m) => n + m.days, 0)).toBe(daysBetween('2026-12-28', '2027-02-07') + 1);
  });
  it('marks each Monday', () => {
    expect(mondaysIn('2026-12-30', '2027-01-11')).toEqual(['2027-01-04', '2027-01-11']);
  });
});

describe('tasks on the timeline', () => {
  const task = (ref: string, startDate: string | null, dueDate: string | null, parentRef: string | null = null) => ({ id: ref, ref, startDate, dueDate, parentRef });
  it('run earliest first, with subtasks under their main task', () => {
    const tasks = [
      task('A-1', null, null),
      task('A-2', '2027-01-10', '2027-01-20'),
      task('A-3', '2027-01-01', '2027-01-02', 'A-2'),
      task('A-4', null, '2027-01-05'),
      // Its main task is not shown, so it stands by itself.
      task('A-5', '2027-01-03', null, 'A-9'),
    ];
    expect(inOrder(tasks).map((t) => t.ref)).toEqual(['A-5', 'A-4', 'A-2', 'A-3', 'A-1']);
  });
  it('clash when one starts before the task it waits for is due', () => {
    const blocker = task('B', '2027-01-01', '2027-01-10T00:00:00.000Z');
    expect(tooSoon(task('T', '2027-01-09', '2027-01-20'), blocker)).toBe(true);
    expect(tooSoon(task('T', '2027-01-10', '2027-01-20'), blocker)).toBe(false);
    expect(tooSoon(task('T', null, null), blocker)).toBe(false);
    expect(tooSoon(task('T', '2027-01-09', null), task('B', null, null))).toBe(false);
  });
});

import { describe, expect, it } from 'vitest';
import { occurrences, type Timing } from '../../src/events/occurrences.js';

const at = (text: string) => new Date(`${text}+01:00`);
const event = (start: string, end: string, rest: Partial<Timing> = {}): Timing => ({ startsAt: at(start), endsAt: at(end), frequency: null, every: 1, until: null, ...rest });
const days = (e: Timing, from: string, to: string) => occurrences(e, at(from), at(to)).map((o) => o.day.toISOString().slice(0, 10));

describe('occurrences', () => {
  it('finds a single event only while it is going on', () => {
    const e = event('2027-01-04T10:00', '2027-01-04T11:00');
    expect(days(e, '2027-01-04T10:59', '2027-01-05T00:00')).toEqual(['2027-01-04']);
    // Touching is not overlapping.
    expect(days(e, '2027-01-04T11:00', '2027-01-05T00:00')).toEqual([]);
    expect(days(e, '2027-01-03T00:00', '2027-01-04T10:00')).toEqual([]);
  });

  it('repeats on the company date, also just after midnight in Lagos', () => {
    const e = event('2027-01-04T00:30', '2027-01-04T01:00', { frequency: 'WEEKLY' });
    const found = occurrences(e, at('2027-01-04T00:00'), at('2027-01-26T00:00'));
    expect(found.map((o) => o.day.toISOString().slice(0, 10))).toEqual(['2027-01-04', '2027-01-11', '2027-01-18', '2027-01-25']);
    expect(found[1]!.start).toEqual(at('2027-01-11T00:30'));
  });

  it('includes one that began the evening before', () => {
    const e = event('2027-01-04T22:00', '2027-01-05T06:00', { frequency: 'DAILY', until: new Date('2027-01-06') });
    expect(days(e, '2027-01-06T00:00', '2027-01-09T00:00')).toEqual(['2027-01-05', '2027-01-06']);
  });

  it('leaves out weekends, keeps to every second week, and uses the last day of a short month', () => {
    expect(days(event('2027-01-07T09:00', '2027-01-07T09:15', { frequency: 'WEEKDAYS' }), '2027-01-07T00:00', '2027-01-13T00:00')).toEqual(['2027-01-07', '2027-01-08', '2027-01-11', '2027-01-12']);
    expect(days(event('2027-01-04T09:00', '2027-01-04T10:00', { frequency: 'WEEKLY', every: 2 }), '2027-01-05T00:00', '2027-02-10T00:00')).toEqual(['2027-01-18', '2027-02-01']);
    expect(days(event('2027-01-31T09:00', '2027-01-31T10:00', { frequency: 'MONTHLY' }), '2027-02-01T00:00', '2027-04-01T00:00')).toEqual(['2027-02-28', '2027-03-31']);
  });
});

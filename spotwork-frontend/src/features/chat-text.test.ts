import { describe, expect, it } from 'vitest';
import type { Schemas } from '@/shared/lib/api';
import { continues, dayLabel, merge, nameList, parts } from '@/shared/chat/chat-text';

const seun = { id: 'u1', firstName: 'Seun', lastName: 'Alabi', jobTitle: '' };
const message = (seq: number, rest: Partial<Schemas['MessageDto']> = {}) =>
  ({ id: `m${seq}`, seq, author: seun, body: `Line ${seq}`, createdAt: '2027-01-04T10:00:00Z', deleted: false, forwarded: null, ...rest }) as Schemas['MessageDto'];

describe('chat text', () => {
  it('keeps one copy of each message, in order, and takes the newer version', () => {
    const all = merge([message(1), message(3)], [message(3, { body: 'Edited' }), message(2)]);
    expect(all.map((m) => m.seq)).toEqual([1, 2, 3]);
    expect(all[2]!.body).toBe('Edited');
  });

  it('finds links without the punctuation after them, and never opens anything but web addresses', () => {
    expect(parts('See https://spotwork.example/a?b=1, or (http://x.example/y).', [])).toEqual([
      { kind: 'text', text: 'See ' },
      { kind: 'link', text: 'https://spotwork.example/a?b=1' },
      { kind: 'text', text: ', or (' },
      { kind: 'link', text: 'http://x.example/y' },
      { kind: 'text', text: ').' },
    ]);
    expect(parts('javascript:alert(1) data:text/html,x', []).every((p) => p.kind === 'text')).toBe(true);
    expect(parts('Hi @Seun Alabi', [seun])).toEqual([{ kind: 'text', text: 'Hi ' }, { kind: 'mention', text: '@Seun Alabi' }]);
  });

  it('groups what one person writes within a few minutes', () => {
    const first = message(1);
    expect(continues(first, message(2, { createdAt: '2027-01-04T10:04:00Z' }))).toBe(true);
    expect(continues(first, message(2, { createdAt: '2027-01-04T10:06:00Z' }))).toBe(false);
    expect(continues(first, message(2, { author: { ...seun, id: 'u2' } }))).toBe(false);
    expect(continues(undefined, first)).toBe(false);
  });

  it('names days and people as someone would say them', () => {
    const now = new Date('2027-01-04T12:00:00');
    expect(dayLabel('2027-01-04T08:00:00', now)).toBe('Today');
    expect(dayLabel('2027-01-03T08:00:00', now)).toBe('Yesterday');
    expect(dayLabel('2026-12-01T08:00:00', now)).toBe('1 December 2026');
    expect(nameList(['A', 'B', 'C', 'D', 'E'])).toBe('A, B and 3 others');
    expect(nameList(['A', 'B', 'C'])).toBe('A, B and C');
  });
});

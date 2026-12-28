import { describe, expect, it } from 'vitest';
import { mentionAt, mentioned, pieces, suggest } from '@/shared/work/mention';

const people = [
  { id: '1', firstName: 'Seun', lastName: 'Bello' },
  { id: '2', firstName: 'Ann', lastName: 'Lee' },
  { id: '3', firstName: 'Ann', lastName: 'Lee-Cole (QA)' },
];

describe('mentions', () => {
  it('start at an @ that begins a word', () => {
    expect(mentionAt('Ask @Se', 7)).toEqual({ start: 4, query: 'Se' });
    expect(mentionAt('@', 1)).toEqual({ start: 0, query: '' });
    expect(mentionAt('(@Ann Le', 8)).toEqual({ start: 1, query: 'Ann Le' });
    // The caret decides, not the end of the text.
    expect(mentionAt('@Se then more', 3)).toEqual({ start: 0, query: 'Se' });
    for (const text of ['me@example.com', 'no at sign', '@ alone', '@Seun\nnext']) expect(mentionAt(text, text.length)).toBeNull();
  });

  it('suggest by first or last name, and stop once the name is complete', () => {
    expect(suggest(people, 'ann').map((p) => p.id)).toEqual(['2', '3']);
    expect(suggest(people, 'BEL').map((p) => p.id)).toEqual(['1']);
    expect(suggest(people, 'Seun Bello ')).toEqual([]);
  });

  it('are found in the text and set apart, longest name first', () => {
    expect(mentioned('Thanks @Seun Bello!', people).map((p) => p.id)).toEqual(['1']);
    expect(pieces('Hi @Ann Lee-Cole (QA), and @Ann Lee.', people)).toEqual([
      { text: 'Hi ', mention: false },
      { text: '@Ann Lee-Cole (QA)', mention: true },
      { text: ', and ', mention: false },
      { text: '@Ann Lee', mention: true },
      { text: '.', mention: false },
    ]);
    expect(pieces('Nobody here', [])).toEqual([{ text: 'Nobody here', mention: false }]);
  });
});

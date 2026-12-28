import { describe, expect, it } from 'vitest';
import { blocks, inline } from './markdown';

const words = (text: string) => [{ kind: 'text', text }];

describe('answers', () => {
  it('link only to pages of SpotWork, and show other addresses in full', () => {
    expect(inline('See [EAT-4](/tasks/EAT-4).')).toEqual([{ kind: 'text', text: 'See ' }, { kind: 'link', text: 'EAT-4', href: '/tasks/EAT-4' }, { kind: 'text', text: '.' }]);
    expect(inline('[Sign in](https://evil.example)')).toEqual(words('Sign in (https://evil.example)'));
    for (const href of ['//evil.example', '/\\evil.example', 'javascript:alert`1`', 'data:text/html,x']) expect(inline(`[a](${href})`).some((p) => p.kind === 'link'), href).toBe(false);
  });

  it('never load a picture, which could carry something out in its address', () => {
    expect(inline('![x](https://evil.example/?q=secret)')).toEqual(words('x (https://evil.example/?q=secret)'));
    expect(inline('![x](/files/1)')).toEqual(words('x (/files/1)'));
  });

  it('keep HTML as words', () => {
    expect(blocks('<img src=x onerror=alert(1)>')).toEqual([{ kind: 'paragraph', content: words('<img src=x onerror=alert(1)>') }]);
  });

  it('know bold, italic and code, but not a star in the middle of a sum', () => {
    expect(inline('**Late:** *two* of `npm test`').map((p) => p.kind)).toEqual(['strong', 'text', 'em', 'text', 'code']);
    expect(inline('2*3*4 and 5 * 6')).toEqual(words('2*3*4 and 5 * 6'));
  });

  it('know headings, lists inside lists, code and tables', () => {
    const all = blocks('## Plan\n\n1. First\n   - inside\n   - too\n2. Second\n\nDone.\n\n```js\na\n\nb\n```\n| A | B |\n|---|---|\n| 1 | 2 |');
    expect(all.map((b) => b.kind)).toEqual(['heading', 'list', 'paragraph', 'code', 'table']);
    expect(all[1]).toMatchObject({ ordered: true, start: 1, items: [{ content: words('First'), inside: [{ kind: 'list', ordered: false, items: [{}, {}] }] }, { content: words('Second'), inside: [] }] });
    expect(all[3]).toEqual({ kind: 'code', text: 'a\n\nb' });
    expect(all[4]).toMatchObject({ head: [words('A'), words('B')], rows: [[words('1'), words('2')]] });
  });

  it('keep one list when its items have an empty line between them', () => {
    expect(blocks('- a\n\n- b\n\n- c')).toMatchObject([{ kind: 'list', items: [{}, {}, {}] }]);
  });

  it('can be shown at any moment while they are written', () => {
    const answer = '# A\n\n- **b** `c`\n  1. d\n\n| x | y |\n|---|---|\n| 1 | [z](/tasks/Z-1) |\n\n```\ne\n```\n> f';
    for (let n = 0; n <= answer.length; n++) expect(() => blocks(answer.slice(0, n))).not.toThrow();
  });
});

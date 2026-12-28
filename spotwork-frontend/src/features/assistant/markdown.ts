/**
 * The little of Markdown that answers use, as data rather than HTML. Nothing an
 * answer contains can therefore become a script, a picture or a form.
 */
export type Inline = { kind: 'text' | 'strong' | 'em' | 'code'; text: string } | { kind: 'link'; text: string; href: string };
export type Block =
  | { kind: 'heading' | 'paragraph' | 'quote'; content: Inline[] }
  | { kind: 'code'; text: string }
  | { kind: 'list'; ordered: boolean; start: number; items: { content: Inline[]; inside: Block[] }[] }
  | { kind: 'table'; head: Inline[][]; rows: Inline[][][] };

const INLINE = /`([^`\n]+)`|\*\*(.+?)\*\*|(?<![\w*])\*([^*\n]+)\*(?![\w*])|!?\[([^\]\n]*)\]\(([^()\s]+)\)/g;
/** Only pages of SpotWork are links. "//elsewhere" and "/\elsewhere" would leave it. */
const isHere = (href: string) => /^\/(?![/\\])/.test(href);

export function inline(text: string): Inline[] {
  const parts: Inline[] = [];
  const plain = (t: string) => {
    if (!t) return;
    const last = parts.at(-1);
    if (last?.kind === 'text') last.text += t;
    else parts.push({ kind: 'text', text: t });
  };
  let at = 0;
  for (const m of text.matchAll(INLINE)) {
    plain(text.slice(at, m.index));
    at = m.index + m[0].length;
    const [, code, strong, em, name, href] = m;
    if (code !== undefined) parts.push({ kind: 'code', text: code });
    else if (strong !== undefined) parts.push({ kind: 'strong', text: strong.replace(/`/g, '') });
    else if (em !== undefined) parts.push({ kind: 'em', text: em });
    else if (href && !m[0].startsWith('!') && isHere(href)) parts.push({ kind: 'link', text: name || href, href });
    // Shown in full, so that nobody is led somewhere they did not choose.
    else plain(name && name !== href ? `${name} (${href})` : (href ?? ''));
  }
  plain(text.slice(at));
  return parts;
}

const ITEM = /^(\s*)([-*+]|(\d{1,4})[.)])\s+(.*)$/;
const FENCE = /^\s*```/;
const HEADING = /^#{1,6}\s+(.*?)\s*#*$/;
const DIVIDER = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;
const cells = (line: string) => line.trim().replace(/^\||\|$/g, '').split('|').map((c) => inline(c.trim()));

export function blocks(source: string): Block[] {
  return read(source.replace(/\r\n/g, '\n').split('\n'));
}

function read(lines: string[]): Block[] {
  const found: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    if (!line.trim() || /^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      i++;
      continue;
    }
    if (FENCE.test(line)) {
      const end = lines.findIndex((l, n) => n > i && FENCE.test(l));
      // Still being written: everything so far belongs to it.
      const stop = end < 0 ? lines.length : end;
      found.push({ kind: 'code', text: lines.slice(i + 1, stop).join('\n') });
      i = stop + 1;
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      found.push({ kind: 'heading', content: inline(heading[1]!.replace(/\*\*/g, '')) });
      i++;
      continue;
    }
    if (line.includes('|') && DIVIDER.test(lines[i + 1] ?? '') && lines[i + 1]!.includes('-')) {
      const head = cells(line);
      const rows: Inline[][][] = [];
      for (i += 2; i < lines.length && lines[i]!.includes('|'); i++) rows.push(cells(lines[i]!));
      found.push({ kind: 'table', head, rows });
      continue;
    }
    const first = ITEM.exec(line);
    if (first) {
      const indent = first[1]!.length;
      const ordered = first[3] !== undefined;
      const items: { content: Inline[]; inside: Block[] }[] = [];
      while (i < lines.length) {
        const item = ITEM.exec(lines[i]!);
        if (!item || item[1]!.length > indent + 1 || item[1]!.length < indent || (item[3] !== undefined) !== ordered) break;
        const inside: string[] = [];
        // What is written further in belongs to this item. An empty line only does when more of it follows.
        for (i++; i < lines.length; i++) {
          const next = lines[i]!;
          const further = /^\s*/.exec(next)![0].length > indent + 1;
          if (next.trim() ? !further : !/^\s{2,}\S/.test(lines[i + 1] ?? '') || /^\s*/.exec(lines[i + 1]!)![0].length <= indent + 1) break;
          inside.push(next);
        }
        items.push({ content: inline(item[4]!), inside: read(outdent(inside)) });
        // Items are often written with an empty line between them.
        const after = lines[i]?.trim() === '' ? ITEM.exec(lines[i + 1] ?? '') : null;
        if (after && after[1]!.length === indent && (after[3] !== undefined) === ordered) i++;
      }
      found.push({ kind: 'list', ordered, start: Number(first[3] ?? 1), items });
      continue;
    }
    const quote = /^\s*>/.test(line);
    const words: string[] = [];
    for (; i < lines.length; i++) {
      const next = lines[i]!;
      if (!next.trim() || quote !== /^\s*>/.test(next) || (words.length && (ITEM.test(next) || FENCE.test(next) || HEADING.test(next)))) break;
      words.push(next.replace(/^\s*>\s?/, '').trim());
    }
    found.push({ kind: quote ? 'quote' : 'paragraph', content: inline(words.join('\n')) });
  }
  return found;
}

function outdent(lines: string[]): string[] {
  const least = Math.min(...lines.filter((l) => l.trim()).map((l) => /^\s*/.exec(l)![0].length));
  return lines.map((l) => l.slice(Number.isFinite(least) ? least : 0));
}

import { badRequest } from './errors.js';

/**
 * The words of a page or note, as the editor in the workspace writes them. Only
 * what is listed here is kept, so nothing that a browser could run is ever stored.
 */
export interface RichNode {
  type: string;
  text?: string;
  attrs?: Record<string, string | number | boolean | null>;
  marks?: { type: string; attrs?: Record<string, string> }[];
  content?: RichNode[];
}

const DEEPEST = 24;
const MOST_NODES = 20_000;
const MOST_TEXT = 200_000;

type Attrs = (a: Record<string, unknown>) => NonNullable<RichNode['attrs']>;
const none: Attrs = () => ({});
const whole = (value: unknown, least: number, most: number, usual: number) => (typeof value === 'number' && Number.isInteger(value) && value >= least && value <= most ? value : usual);
const cell: Attrs = (a) => ({ colspan: whole(a.colspan, 1, 20, 1), rowspan: whole(a.rowspan, 1, 100, 1) });

/** Each kind of node, with what may be said about it. */
const NODES: Record<string, Attrs> = {
  paragraph: none,
  heading: (a) => ({ level: whole(a.level, 2, 4, 2) }),
  bulletList: none,
  orderedList: (a) => ({ start: whole(a.start, 0, 9999, 1) }),
  listItem: none,
  taskList: none,
  taskItem: (a) => ({ checked: a.checked === true }),
  blockquote: none,
  codeBlock: (a) => ({ language: typeof a.language === 'string' && /^[a-z0-9+#-]{1,20}$/.test(a.language) ? a.language : null }),
  horizontalRule: none,
  hardBreak: none,
  table: none,
  tableRow: none,
  tableCell: cell,
  tableHeader: cell,
  /** A picture among the files of the page. Never one from another website, which could follow its readers. */
  picture: (a) => {
    if (typeof a.fileId !== 'string' || !/^[0-9a-f-]{36}$/.test(a.fileId)) throw invalid();
    return { fileId: a.fileId, alt: typeof a.alt === 'string' ? a.alt.slice(0, 300) : '' };
  },
};
const PLAIN_MARKS = ['bold', 'italic', 'strike', 'underline', 'code'];
/** After these a new line begins when only the words are wanted. */
const LINES = new Set(['paragraph', 'heading', 'codeBlock', 'tableRow', 'hardBreak']);

const invalid = () => badRequest('INVALID_CONTENT', 'Part of this text could not be read. Undo the last change and try again.');

/** An address that opens a page, writes an email or leads to a place in SpotWork. */
export function safeLink(href: unknown): string | null {
  if (typeof href !== 'string' || href.length > 2000) return null;
  if (/^\/(?![/\\])[^\s]*$/.test(href)) return href;
  try {
    return ['https:', 'http:', 'mailto:'].includes(new URL(href).protocol) ? href : null;
  } catch {
    return null;
  }
}

export interface RichText {
  content: RichNode;
  /** Only the words, to search and to show the start of. */
  text: string;
  /** The ids of its pictures. */
  pictures: string[];
}

export function cleanRichText(input: unknown): RichText {
  let nodes = 0;
  let text = '';
  const pictures = new Set<string>();
  const walk = (value: unknown, depth: number): RichNode => {
    if (typeof value !== 'object' || value === null || depth > DEEPEST || ++nodes > MOST_NODES) throw invalid();
    const n = value as RichNode;
    if (n.type === 'text') {
      if (typeof n.text !== 'string' || !n.text) throw invalid();
      text += n.text;
      if (text.length > MOST_TEXT) throw badRequest('TOO_LONG', 'This text is too long. Divide it over several pages.');
      const marks = (Array.isArray(n.marks) ? n.marks : []).flatMap((m) => {
        if (PLAIN_MARKS.includes(m.type)) return [{ type: m.type }];
        const href = m.type === 'link' ? safeLink(m.attrs?.href) : null;
        return href ? [{ type: 'link', attrs: { href } }] : [];
      });
      return { type: 'text', text: n.text, ...(marks.length ? { marks } : {}) };
    }
    const attrsOf = Object.hasOwn(NODES, n.type) ? NODES[n.type] : undefined;
    if (!attrsOf) throw invalid();
    const attrs = attrsOf(typeof n.attrs === 'object' && n.attrs !== null ? n.attrs : {});
    if (n.type === 'picture') pictures.add(attrs.fileId as string);
    const content = Array.isArray(n.content) ? n.content.map((c) => walk(c, depth + 1)) : [];
    if (LINES.has(n.type)) text += '\n';
    else if (n.type === 'tableCell' || n.type === 'tableHeader') text += ' ';
    return { type: n.type, ...(Object.keys(attrs).length ? { attrs } : {}), ...(content.length ? { content } : {}) };
  };
  const root = input as RichNode | null;
  if (typeof root !== 'object' || root?.type !== 'doc' || !Array.isArray(root.content)) throw invalid();
  const content = root.content.map((c) => walk(c, 1));
  return { content: { type: 'doc', content: content.length ? content : [{ type: 'paragraph' }] }, text: text.replace(/[ \t]*\n\s*/g, '\n').trim(), pictures: [...pictures] };
}

export const EMPTY_TEXT: RichNode = { type: 'doc', content: [{ type: 'paragraph' }] };

/** The words around the first place where something was found, or the beginning. */
export function excerpt(text: string, term = '', length = 180): string {
  const at = term ? text.toLowerCase().indexOf(term.toLowerCase()) : -1;
  const start = Math.max(0, at - 60);
  const part = text.slice(start, start + length).replace(/\s+/g, ' ').trim();
  return `${start ? '… ' : ''}${part}${text.length > start + length ? ' …' : ''}`;
}

// ---- to write templates with

export const words = (text: string): RichNode => ({ type: 'paragraph', ...(text ? { content: [{ type: 'text', text }] } : {}) });
export const title = (text: string, level = 2): RichNode => ({ type: 'heading', attrs: { level }, content: [{ type: 'text', text }] });
export const bullets = (...items: string[]): RichNode => ({ type: 'bulletList', content: items.map((i) => ({ type: 'listItem', content: [words(i)] })) });
export const steps = (...items: string[]): RichNode => ({ type: 'orderedList', attrs: { start: 1 }, content: items.map((i) => ({ type: 'listItem', content: [words(i)] })) });
export const checks = (...items: string[]): RichNode => ({ type: 'taskList', content: items.map((i) => ({ type: 'taskItem', attrs: { checked: false }, content: [words(i)] })) });
export const grid = (...rows: string[][]): RichNode => ({
  type: 'table',
  content: rows.map((row, r) => ({ type: 'tableRow', content: row.map((text) => ({ type: r ? 'tableCell' : 'tableHeader', attrs: { colspan: 1, rowspan: 1 }, content: [words(text)] })) })),
});
export const doc = (...content: RichNode[]): RichNode => ({ type: 'doc', content });

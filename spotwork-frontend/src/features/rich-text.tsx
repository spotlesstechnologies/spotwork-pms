'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { Fragment, type ReactNode, useCallback } from 'react';
import { download } from '@/shared/lib/api';
import { cn } from '@/shared/lib/cn';

/** The same as RichNode in spotwork-backend/src/common/rich-text.ts. */
export type RichNode = {
  type: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: { type: string; attrs?: Record<string, unknown> }[];
  content?: RichNode[];
};

/** How written text looks, both while reading and while writing. */
export const prose = cn(
  'break-words [&>*+*]:mt-3.5 [&_:is(h2,h3,h4)]:font-semibold [&_:is(h2,h3,h4)]:tracking-tight [&_h2]:text-xl [&>h2]:mt-7 [&>h2:first-child]:mt-0 [&_h3]:text-lg [&_h4]:text-base',
  '[&_ul:not([data-type])]:list-disc [&_ol]:list-decimal [&_:is(ul,ol):not([data-type])]:pl-6 [&_li+li]:mt-1 [&_li>*+*]:mt-1',
  '[&_ul[data-type]_li]:flex [&_ul[data-type]_li]:gap-2 [&_ul[data-type]_li>label]:leading-none [&_ul[data-type]_li>div]:mt-0 [&_ul[data-type]_li>div]:min-w-0 [&_ul[data-type]_li>div]:flex-1 [&_input[type=checkbox]]:size-[24px] [&_input[type=checkbox]]:accent-primary',
  '[&_a]:text-primary [&_a]:py-[4px] [&_a]:underline [&_a]:underline-offset-2 [&_blockquote]:border-l-3 [&_blockquote]:border-control [&_blockquote]:pl-4 [&_blockquote]:text-muted',
  '[&_:not(pre)>code]:rounded [&_:not(pre)>code]:bg-sunken [&_:not(pre)>code]:px-1.5 [&_:not(pre)>code]:py-0.5 [&_code]:font-mono [&_code]:text-[0.92em] [&_pre]:overflow-x-auto [&_pre]:rounded-md [&_pre]:bg-sunken [&_pre]:p-4 [&_hr]:my-6 [&_hr]:border-line',
  '[&_table]:w-full [&_table]:border-collapse [&_:is(td,th)]:min-w-24 [&_:is(td,th)]:border [&_:is(td,th)]:border-line [&_:is(td,th)]:px-3 [&_:is(td,th)]:py-2 [&_:is(td,th)]:text-left [&_:is(td,th)]:align-top [&_th]:bg-sunken',
);

export const wordsOf = (node: RichNode): string => node.text ?? (node.content ?? []).map(wordsOf).join('');

/** The headings of a page, to jump to. */
export const headingsOf = (doc: RichNode) =>
  (doc.content ?? []).flatMap((n, i) => {
    const text = n.type === 'heading' ? wordsOf(n).trim() : '';
    return text ? [{ id: `part-${i}`, text, level: Number(n.attrs?.level ?? 2) }] : [];
  });

/** Lines of checklists that are not done, in the order they stand. */
export function openChecks(node: RichNode): string[] {
  const own = node.type === 'taskItem' && !node.attrs?.checked ? [(node.content ?? []).filter((c) => c.type === 'paragraph').map(wordsOf).join(' ').trim()].filter(Boolean) : [];
  return [...own, ...(node.content ?? []).flatMap(openChecks)];
}

/** Built from what the API stored, node by node, so no markup from elsewhere can get in. */
export function RichText({ doc, label }: { doc: RichNode; label?: string }) {
  return (
    <div className={prose} role={label ? 'group' : undefined} aria-label={label}>
      {(doc.content ?? []).map((n, i) => (
        <Block key={i} node={n} id={n.type === 'heading' ? `part-${i}` : undefined} />
      ))}
    </div>
  );
}

const Inside = ({ node }: { node: RichNode }) => (node.content ?? []).map((n, i) => <Block key={i} node={n} />);

function Block({ node: n, id }: { node: RichNode; id?: string }): ReactNode {
  const inside = <Inside node={n} />;
  const span = { colSpan: Number(n.attrs?.colspan ?? 1), rowSpan: Number(n.attrs?.rowspan ?? 1) };
  switch (n.type) {
    case 'text':
      return <Marked text={n.text ?? ''} marks={n.marks ?? []} />;
    case 'paragraph':
      // An empty line stays a line.
      return <p>{n.content?.length ? inside : <br />}</p>;
    case 'heading': {
      const Tag = (['h2', 'h3', 'h4'] as const)[Number(n.attrs?.level) - 2] ?? 'h2';
      return <Tag id={id}>{inside}</Tag>;
    }
    case 'bulletList':
      return <ul>{inside}</ul>;
    case 'orderedList':
      return <ol start={Number(n.attrs?.start ?? 1)}>{inside}</ol>;
    case 'listItem':
      return <li>{inside}</li>;
    case 'taskList':
      return <ul data-type="taskList">{inside}</ul>;
    case 'taskItem':
      return (
        <li>
          <label>
            <input type="checkbox" checked={Boolean(n.attrs?.checked)} disabled readOnly aria-label={wordsOf(n) || 'Empty line'} />
          </label>
          <div className={n.attrs?.checked ? 'text-muted line-through' : undefined}>{inside}</div>
        </li>
      );
    case 'blockquote':
      return <blockquote>{inside}</blockquote>;
    case 'codeBlock':
      return (
        <pre tabIndex={0} role="region" aria-label={typeof n.attrs?.language === 'string' ? `Code, ${n.attrs.language}` : 'Code'}>
          <code>{wordsOf(n)}</code>
        </pre>
      );
    case 'horizontalRule':
      return <hr />;
    case 'hardBreak':
      return <br />;
    case 'table':
      return (
        <div className="relative overflow-x-auto" tabIndex={0} role="region" aria-label="Table">
          <table>
            <tbody>{inside}</tbody>
          </table>
        </div>
      );
    case 'tableRow':
      return <tr>{inside}</tr>;
    case 'tableHeader':
      return <th {...span}>{inside}</th>;
    case 'tableCell':
      return <td {...span}>{inside}</td>;
    case 'picture':
      return <PagePicture fileId={String(n.attrs?.fileId)} alt={typeof n.attrs?.alt === 'string' ? n.attrs.alt : ''} />;
    default:
      return inside;
  }
}

const TAGS: Record<string, 'strong' | 'em' | 's' | 'u' | 'code'> = { bold: 'strong', italic: 'em', strike: 's', underline: 'u', code: 'code' };

function Marked({ text, marks }: { text: string; marks: NonNullable<RichNode['marks']> }) {
  return marks.reduce<ReactNode>((inner, m) => {
    const Tag = TAGS[m.type];
    if (Tag) return <Tag>{inner}</Tag>;
    const href = m.type === 'link' ? safeHref(m.attrs?.href) : null;
    if (!href) return inner;
    return href.startsWith('/') ? (
      <Link href={href}>{inner}</Link>
    ) : (
      <a href={href} target="_blank" rel="noopener noreferrer">
        {inner}
      </a>
    );
  }, <Fragment>{text}</Fragment>);
}

/** The API stores no other links. Checked here too, because an address can carry a script. */
export function safeHref(href: unknown): string | null {
  if (typeof href !== 'string') return null;
  if (/^\/(?![/\\])/.test(href)) return href;
  return /^(https?:|mailto:)/i.test(href) ? href : null;
}

/** What someone typed as a link, made complete. Null when it leads nowhere safe. */
export function completeHref(typed: string): string | null {
  const t = typed.trim();
  if (/\s/.test(t) || !t) return null;
  if (typeof window !== 'undefined' && t.startsWith(`${window.location.origin}/`)) return t.slice(window.location.origin.length);
  if (safeHref(t)) return t;
  if (/^[^@/]+@[^@/]+\.[^@/]+$/.test(t)) return `mailto:${t}`;
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+([/?#].*)?$/i.test(t) ? `https://${t}` : null;
}

export function PagePicture({ fileId, alt }: { fileId: string; alt: string }) {
  const { data, isError } = useQuery({ queryKey: ['file', fileId], queryFn: () => download(`/files/${fileId}/content`), staleTime: Infinity, gcTime: 5 * 60_000 });
  const source = useCallback(
    (el: HTMLImageElement | null) => {
      if (!el || !data) return;
      const url = URL.createObjectURL(data);
      el.src = url;
      return () => URL.revokeObjectURL(url);
    },
    [data],
  );
  if (isError) return <p className="rounded-md bg-sunken p-4 text-sm text-muted">This picture could not be loaded{alt ? `: ${alt}` : '.'}</p>;
  if (!data) return <p className="rounded-md bg-sunken p-10 text-center text-sm text-muted">Loading picture</p>;
  return <img ref={source} alt={alt} className="max-h-[70dvh] max-w-full rounded-md border border-line" />;
}

import Link from 'next/link';
import type { ReactNode } from 'react';
import { type Block, blocks, type Inline } from './markdown';

const Words = ({ of }: { of: Inline[] }): ReactNode =>
  of.map((p, i) =>
    p.kind === 'link' ? (
      <Link key={i} href={p.href} className="font-medium text-primary underline underline-offset-2">
        {p.text}
      </Link>
    ) : p.kind === 'strong' ? (
      <strong key={i}>{p.text}</strong>
    ) : p.kind === 'em' ? (
      <em key={i}>{p.text}</em>
    ) : p.kind === 'code' ? (
      <code key={i} className="rounded bg-sunken px-1 py-0.5 font-mono text-[0.9em]">
        {p.text}
      </code>
    ) : (
      p.text
    ),
  );

const Blocks = ({ of }: { of: Block[] }): ReactNode =>
  of.map((b, i) => {
    switch (b.kind) {
      case 'heading':
        return (
          <h3 key={i} className="mt-1 font-semibold">
            <Words of={b.content} />
          </h3>
        );
      case 'paragraph':
        return (
          <p key={i} className="whitespace-pre-line">
            <Words of={b.content} />
          </p>
        );
      case 'quote':
        return (
          <blockquote key={i} className="border-l-2 border-line pl-3 whitespace-pre-line text-muted">
            <Words of={b.content} />
          </blockquote>
        );
      case 'code':
        return (
          <pre key={i} tabIndex={0} aria-label="Code" className="overflow-x-auto rounded-md bg-sunken p-3 font-mono text-sm">
            {b.text}
          </pre>
        );
      case 'list': {
        const items = b.items.map((item, n) => (
          <li key={n}>
            <Words of={item.content} />
            {item.inside.length ? (
              <div className="mt-1 grid gap-1">
                <Blocks of={item.inside} />
              </div>
            ) : null}
          </li>
        ));
        return b.ordered ? (
          <ol key={i} start={b.start} className="grid list-decimal gap-1 pl-6">
            {items}
          </ol>
        ) : (
          <ul key={i} className="grid list-disc gap-1 pl-5">
            {items}
          </ul>
        );
      }
      case 'table':
        return (
          <div key={i} tabIndex={0} role="group" aria-label="Table" className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-line">
                  {b.head.map((c, n) => (
                    <th key={n} scope="col" className="py-1.5 pr-4 font-semibold">
                      <Words of={c} />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {b.rows.map((row, r) => (
                  <tr key={r}>
                    {row.map((c, n) => (
                      <td key={n} className="py-1.5 pr-4 align-top">
                        <Words of={c} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
    }
  });

export const AnswerText = ({ text }: { text: string }) => (
  <div className="grid min-w-0 gap-3 leading-relaxed break-words">
    <Blocks of={blocks(text)} />
  </div>
);

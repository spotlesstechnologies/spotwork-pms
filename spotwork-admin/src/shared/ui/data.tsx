'use client';

import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { ApiError } from '../lib/api';
import { plural } from '../lib/format';
import { Button } from './primitives';

export function Loading({ rows = 4, label = 'Loading' }: { rows?: number; label?: string }) {
  return (
    <div role="status" className="grid gap-3 p-5">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} aria-hidden className="h-9 animate-pulse rounded bg-sunken" />
      ))}
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const denied = error instanceof ApiError && error.status === 403;
  return (
    <div role="alert" className="grid justify-items-start gap-3 p-5">
      <p>{error instanceof Error ? error.message : 'This could not be loaded.'}</p>
      {onRetry && !denied ? (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          Try again
        </Button>
      ) : null}
    </div>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="grid justify-items-start gap-1 p-5">
      <p className="font-medium">{title}</p>
      {children ? <div className="text-muted">{children}</div> : null}
    </div>
  );
}

/** Loading, error and loaded states for one query. */
export function QueryView<T>({ query, rows, children }: {
  query: UseQueryResult<T>;
  rows?: number;
  children: (data: T) => ReactNode;
}) {
  if (query.data !== undefined) return children(query.data);
  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  return <Loading rows={rows} />;
}

/**
 * Scrolls inside itself on narrow screens, so the page never scrolls sideways.
 * `relative` keeps screen-reader-only text, which is absolutely positioned, inside too.
 */
export function Table({ caption, head, children }: { caption: string; head: (string | { name: string; cell: ReactNode })[]; children: ReactNode }) {
  return (
    <div className="relative overflow-x-auto first:rounded-t-[inherit]" tabIndex={0} role="region" aria-label={caption}>
      <table className="w-full border-collapse text-left">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-line bg-canvas">
            {head.map((h) => (
              <th key={typeof h === 'string' ? h : h.name} scope="col" className="px-4 py-2.5 text-xs font-semibold tracking-wide whitespace-nowrap text-muted uppercase">
                {typeof h === 'string' ? h : h.cell}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="[&>tr]:border-b [&>tr]:border-line [&>tr:last-child]:border-0 [&>tr:hover]:bg-canvas [&_td]:px-4 [&_td]:py-3 [&_td]:align-middle">
          {children}
        </tbody>
      </table>
    </div>
  );
}

export function Pager({ page, pageSize, total, onPage, noun }: {
  page: number;
  pageSize: number;
  total: number;
  onPage: (page: number) => void;
  noun: [one: string, many: string];
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-3 text-sm">
      <p className="text-muted" role="status">
        {plural(total, ...noun)}
        {pages > 1 ? `, page ${page} of ${pages}` : ''}
      </p>
      {pages > 1 ? (
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>
            Previous
          </Button>
          <Button variant="secondary" size="sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>
            Next
          </Button>
        </div>
      ) : null}
    </div>
  );
}

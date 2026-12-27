'use client';

import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { api, type Schemas } from '../lib/api';
import { cn } from '../lib/cn';
import { plural } from '../lib/format';
import { percentages } from '../lib/share';
import { EmptyState, QueryView } from '../ui/data';
import { Panel, type Tone } from '../ui/primitives';

type Group = Schemas['TaskGroup'];

export const taskSummary = (scope: { organisationId?: string; assigneeId?: string }) => ({
  queryKey: ['tasks', 'summary', scope],
  queryFn: () => api<Schemas['TaskSummaryDto']>('/tasks/summary', { query: scope }),
});
export const useTaskSummary = (scope: { organisationId?: string; assigneeId?: string }) => useQuery(taskSummary(scope));
export const groupCount = (s: Schemas['TaskSummaryDto'] | undefined, group: Group) => s && (s.items.find((g) => g.group === group)?.count ?? 0);

const ICON: Record<Tone, string> = {
  neutral: 'bg-sunken text-ink',
  good: 'bg-good-soft text-good',
  warn: 'bg-warn-soft text-warn',
  bad: 'bg-bad-soft text-bad',
  primary: 'bg-primary-soft text-primary',
  violet: 'bg-violet-soft text-violet',
};

/** One figure that opens the list it counts. */
export function StatCard({ name, value, note, href, icon: Icon, tone = 'primary' }: {
  name: string;
  /** Undefined while it loads, null when it could not be loaded. */
  value: number | null | undefined;
  note?: string;
  href: string;
  icon: LucideIcon;
  tone?: Tone;
}) {
  return (
    <Link href={href} className="group relative flex min-w-0 items-center gap-3.5 rounded-lg border border-line bg-surface p-3.5 sm:p-4 shadow-card hover:border-primary">
      <span className={cn('flex size-11 shrink-0 items-center justify-center rounded-lg max-sm:hidden', ICON[tone])}>
        <Icon aria-hidden className="size-5" />
      </span>
      <span className="grid min-w-0">
        <span className="truncate text-sm font-medium text-muted">{name}</span>
        <span className="text-2xl leading-tight font-bold tracking-tight tabular-nums">
          {value === undefined ? <span className="my-1.5 block h-5 w-10 animate-pulse rounded bg-sunken"><span className="sr-only">Loading</span></span> : value === null ? <span className="text-base font-medium">Not available</span> : value.toLocaleString('en-GB')}
        </span>
        {note ? <span className="text-xs text-muted">{note}</span> : null}
      </span>
      <ArrowUpRight aria-hidden className="absolute top-3 right-3 size-4 text-muted opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100" />
    </Link>
  );
}

const GROUPS: { group: Group; name: string; stroke: string; swatch: string }[] = [
  { group: 'COMPLETED', name: 'Completed', stroke: 'stroke-(--work-completed)', swatch: 'bg-(--work-completed)' },
  { group: 'PENDING', name: 'Pending', stroke: 'stroke-(--work-pending)', swatch: 'bg-(--work-pending)' },
  { group: 'IN_PROGRESS', name: 'In progress', stroke: 'stroke-(--work-progress)', swatch: 'bg-(--work-progress)' },
  { group: 'BLOCKED', name: 'Blocked', stroke: 'stroke-(--work-blocked)', swatch: 'bg-(--work-blocked)' },
];
const RADIUS = 56;
const AROUND = 2 * Math.PI * RADIUS;
const GAP = 3;

/** Each task counts once. The names and numbers beside the ring say everything the ring does. */
export function WorkStatus({ title, note, scope, href }: {
  title: string;
  note?: string;
  scope: { organisationId?: string; assigneeId?: string };
  /** The list with only the tasks of one group. */
  href: (group: Group) => string;
}) {
  const summary = useTaskSummary(scope);
  const [over, setOver] = useState<Group | null>(null);
  return (
    <Panel title={title} note={note}>
      <QueryView query={summary} rows={4}>
        {(s) => {
          if (!s.total) return <EmptyState title="There are no tasks to show yet." />;
          const counts = GROUPS.map((g) => groupCount(s, g.group)!);
          const shares = percentages(counts);
          const parts = GROUPS.map((g, i) => ({
            ...g,
            count: counts[i]!,
            share: shares[i]!,
            from: (counts.slice(0, i).reduce((sum, n) => sum + n, 0) / s.total) * AROUND,
            length: (counts[i]! / s.total) * AROUND,
          }));
          const alone = parts.filter((p) => p.count).length === 1;
          const shown = parts.find((p) => p.group === over);
          return (
            <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-4 p-5">
              <div className="relative size-40 shrink-0">
                <svg viewBox="0 0 140 140" className="size-full -rotate-90" role="img" aria-label={`${plural(s.total, 'task')}: ${parts.map((p) => `${p.name.toLowerCase()} ${p.count}`).join(', ')}.`}>
                  {parts.map((p) =>
                    p.count ? (
                      <circle
                        key={p.group}
                        cx={70}
                        cy={70}
                        r={RADIUS}
                        fill="none"
                        strokeWidth={over === p.group ? 22 : 18}
                        strokeDasharray={alone ? undefined : `${Math.max(1, p.length - GAP)} ${AROUND}`}
                        strokeDashoffset={alone ? undefined : -(p.from + GAP / 2)}
                        className={cn('transition-[stroke-width]', p.stroke)}
                        onPointerEnter={() => setOver(p.group)}
                        onPointerLeave={() => setOver(null)}
                      />
                    ) : null,
                  )}
                </svg>
                <p aria-hidden className="pointer-events-none absolute inset-0 grid place-content-center text-center">
                  <span className="text-2xl leading-tight font-bold tabular-nums">{(shown?.count ?? s.total).toLocaleString('en-GB')}</span>
                  <span className="text-xs text-muted">{shown ? shown.name : s.total === 1 ? 'task' : 'tasks'}</span>
                </p>
              </div>
              <ul aria-label="Tasks by status" className="grid min-w-44 flex-1 gap-0.5">
                {parts.map((p) => (
                  <li key={p.group}>
                    <Link
                      href={href(p.group)}
                      className={cn('flex min-h-9 items-center gap-2.5 rounded-md px-2 text-sm hover:bg-sunken', over === p.group && 'bg-sunken')}
                      onPointerEnter={() => setOver(p.group)}
                      onPointerLeave={() => setOver(null)}
                    >
                      <span aria-hidden className={cn('size-2.5 shrink-0 rounded-sm', p.swatch)} />
                      <span className="flex-1">{p.name}</span>
                      <span className="font-semibold tabular-nums">{p.count}</span>
                      <span className="w-10 text-right text-muted tabular-nums">{p.share}%</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          );
        }}
      </QueryView>
    </Panel>
  );
}

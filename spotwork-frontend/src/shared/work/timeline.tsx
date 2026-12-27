'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { api, type Schemas } from '../lib/api';
import { cn } from '../lib/cn';
import { companyToday, formatDate, label, shiftDay } from '../lib/format';
import { EmptyState, QueryView } from '../ui/data';
import { Select } from '../ui/form';
import { Notice, Panel } from '../ui/primitives';
import { daysBetween, mondaysIn, monthsIn, timelineRange } from './timeline-math';

type Tone = 'normal' | 'done' | 'late' | 'band';
export interface Bar {
  id: string;
  /** Dates such as 2027-01-31. Both days are included. */
  start: string;
  end: string;
  tone: Tone;
  /** Written inside the bar, when there is room. */
  text?: string;
  /** Everything the bar shows, in words. */
  says: string;
  onClick?: () => void;
}
export interface Row {
  id: string;
  name: ReactNode;
  detail?: ReactNode;
  indent?: boolean;
  bars: Bar[];
  /** Milestones. */
  flags?: { id: string; day: string; says: string; done: boolean; late: boolean }[];
  /** In place of bars, such as a button that sets the dates. */
  instead?: ReactNode;
}
/** An arrow from the end of one row's bar to the start of another's. */
export interface Arrow {
  from: string;
  to: string;
  clash: boolean;
}

const ZOOMS = [['Weeks', 24], ['Months', 9], ['Quarters', 3]] as const;
const ROW = 48;
const HEAD = 52;
const monthName = new Intl.DateTimeFormat('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });
const FILL: Record<Tone, string> = {
  normal: 'bg-primary text-on-primary',
  done: 'border border-control bg-sunken text-ink',
  late: 'bg-bad text-surface',
  band: 'bg-primary-soft text-ink',
};

export function TimelineChart({ title, rows, arrows = [], actions }: { title: string; rows: Row[]; arrows?: Arrow[]; actions?: ReactNode }) {
  const [px, setPx] = useState<number>(9);
  const scroller = useRef<HTMLDivElement>(null);
  const today = companyToday();
  const { from, to } = timelineRange(rows.flatMap((r) => [...r.bars.flatMap((b) => [b.start, b.end]), ...(r.flags ?? []).map((f) => f.day)]), today);
  const days = daysBetween(from, to) + 1;
  const width = days * px;
  const x = (day: string) => Math.min(days, Math.max(0, daysBetween(from, day))) * px;
  const now = x(today);
  useEffect(() => {
    // Opens a little before today, however far back the project goes.
    scroller.current?.scrollTo({ left: now - 80 });
  }, [now]);

  const at = new Map(rows.map((r, i) => [r.id, { bar: r.bars[0], y: i * ROW + ROW / 2 }]));
  const lines = arrows.flatMap((a) => {
    const [one, two] = [at.get(a.from), at.get(a.to)];
    if (!one?.bar || !two?.bar) return [];
    const [x1, x2] = [x(shiftDay(one.bar.end, 1)), x(two.bar.start)];
    // Out of the first bar, down or up between the rows, and into the second.
    const middle = one.y + (two.y > one.y ? ROW / 2 : -ROW / 2);
    const out = x1 + 6;
    const into = x2 - 8;
    return [{ ...a, d: `M${x1},${one.y}H${out}V${middle}H${into}V${two.y}H${x2 - 2}` }];
  });

  return (
    <Panel
      title={title}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          {actions}
          <Select aria-label="Zoom" className="h-8 w-32 py-0 text-sm" value={px} onChange={(e) => setPx(Number(e.target.value))}>
            {ZOOMS.map(([name, size]) => (
              <option key={name} value={size}>
                {name}
              </option>
            ))}
          </Select>
        </div>
      }
    >
      <div
        ref={scroller}
        role="region"
        aria-label={title}
        tabIndex={0}
        className="relative overflow-x-auto [--name:9.5rem] sm:[--name:19rem]"
      >
        <div className="relative" style={{ width: `calc(var(--name) + ${width}px)` }}>
          <div aria-hidden className="flex border-b border-line text-sm text-muted" style={{ height: HEAD }}>
            <div className="sticky left-0 z-20 w-(--name) shrink-0 border-r border-line bg-surface" />
            <div className="relative" style={{ width }}>
              <div className="flex h-1/2">
                {monthsIn(from, to).map((m) => (
                  <span key={m.month} className="overflow-hidden border-l border-line px-1.5 pt-1 whitespace-nowrap first:border-l-0" style={{ width: m.days * px }}>
                    {m.days * px >= 72 ? monthName.format(new Date(`${m.month}-01`)) : ''}
                  </span>
                ))}
              </div>
              {px < 6
                ? null
                : mondaysIn(from, to).map((day) => (
                    <span key={day} className="absolute top-1/2 border-l border-line pt-0.5 pl-1.5 tabular-nums" style={{ left: x(day) }}>
                      {Number(day.slice(8))}
                    </span>
                  ))}
            </div>
          </div>

          <div aria-hidden className="pointer-events-none absolute left-(--name)" style={{ top: HEAD, width, height: rows.length * ROW }}>
            <svg width={width} height={rows.length * ROW} className="absolute inset-0">
              <defs>
                {(['muted', 'bad'] as const).map((c) => (
                  <marker key={c} id={`arrow-${c}`} viewBox="0 0 8 8" refX="6" refY="4" markerWidth="7" markerHeight="7" orient="auto">
                    <path d="M0,0L8,4L0,8Z" className={c === 'bad' ? 'fill-bad' : 'fill-muted'} />
                  </marker>
                ))}
              </defs>
              {lines.map((l) => (
                <path
                  key={`${l.from}-${l.to}`}
                  d={l.d}
                  fill="none"
                  strokeWidth={1.5}
                  strokeDasharray={l.clash ? '4 3' : undefined}
                  markerEnd={`url(#arrow-${l.clash ? 'bad' : 'muted'})`}
                  className={l.clash ? 'stroke-bad' : 'stroke-muted'}
                />
              ))}
            </svg>
            <span className="absolute top-0 h-full border-l-2 border-spot" style={{ left: now }} />
          </div>

          <ul aria-label={title}>
            {rows.map((r) => (
              <li key={r.id} className="flex border-b border-line last:border-b-0" style={{ height: ROW }}>
                <div className={cn('sticky left-0 z-20 grid w-(--name) shrink-0 content-center border-r border-line bg-surface px-3 text-sm sm:px-5', r.indent && 'pl-6 sm:pl-10')}>
                  <span className="truncate font-medium">{r.name}</span>
                  {r.detail ? <span className="truncate text-muted">{r.detail}</span> : null}
                </div>
                <div className="relative" style={{ width }}>
                  {r.bars.map((b) => {
                    const left = x(b.start);
                    const wide = Math.max(8, x(shiftDay(b.end, 1)) - left);
                    const style = { left, width: wide };
                    const look = cn('absolute top-3 z-10 h-6 rounded text-left text-sm', FILL[b.tone]);
                    const inside = (
                      <>
                        <span className="sr-only">{b.says}</span>
                        {b.text && wide > 56 ? (
                          <span aria-hidden className="block truncate px-2 leading-6">
                            {b.text}
                          </span>
                        ) : null}
                      </>
                    );
                    return b.onClick ? (
                      <button key={b.id} type="button" title={b.says} style={style} className={cn(look, 'hover:opacity-85')} onClick={b.onClick}>
                        {inside}
                      </button>
                    ) : (
                      <span key={b.id} title={b.says} style={style} className={look}>
                        {inside}
                      </span>
                    );
                  })}
                  {(r.flags ?? []).map((f) => (
                    <span key={f.id} title={f.says} className="absolute top-3 z-10 grid size-6 -translate-x-1/2 place-items-center" style={{ left: x(f.day) + px / 2 }}>
                      <span
                        aria-hidden
                        className={cn('size-3.5 rotate-45 rounded-[2px] ring-2 ring-surface', f.late ? 'bg-bad' : f.done ? 'border-2 border-control bg-surface' : 'bg-ink')}
                      />
                      <span className="sr-only">{f.says}</span>
                    </span>
                  ))}
                  {r.instead ? <div className="sticky left-[calc(var(--name)+0.75rem)] z-10 inline-flex h-full items-center text-sm text-muted">{r.instead}</div> : null}
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <ul aria-label="Key" className="flex flex-wrap gap-x-5 gap-y-1.5 border-t border-line px-5 py-3 text-sm text-muted">
        <Key look="bg-primary">Open</Key>
        <Key look="border border-control bg-sunken">Finished</Key>
        <Key look="bg-bad">Overdue</Key>
        <li className="inline-flex items-center gap-2">
          <span aria-hidden className="size-2.5 rotate-45 rounded-[2px] bg-ink" /> Milestone
        </li>
        <li className="inline-flex items-center gap-2">
          <span aria-hidden className="h-4 border-l-2 border-spot" /> Today
        </li>
        {arrows.length ? (
          <li className="inline-flex items-center gap-2">
            <span aria-hidden className="w-5 border-t-2 border-dashed border-bad" /> Starts before the task it waits for is due
          </li>
        ) : null}
      </ul>
    </Panel>
  );
}

const Key = ({ look, children }: { look: string; children: string }) => (
  <li className="inline-flex items-center gap-2">
    <span aria-hidden className={cn('h-3 w-5 rounded-sm', look)} /> {children}
  </li>
);

/** "2 Jan 2027 to 5 Jan 2027", or one date when only one is set. */
export const span = (start: string | null, end: string | null) =>
  start && end && start.slice(0, 10) !== end.slice(0, 10) ? `${formatDate(start)} to ${formatDate(end)}` : formatDate((end ?? start)!);

export const toFlags = (milestones: Schemas['TimelineMilestoneDto'][]): NonNullable<Row['flags']> =>
  milestones.map((m) => ({
    id: m.id,
    day: m.dueDate.slice(0, 10),
    done: m.completed,
    late: m.overdue,
    says: `Milestone: ${m.name}, ${formatDate(m.dueDate)}${m.completed ? ' (done)' : m.overdue ? ' (overdue)' : ''}`,
  }));

/** Every open project the viewer can see, from its start to its due date. */
export function PortfolioTimeline({ organisationId, href }: { organisationId: string; href: (project: { id: string }) => string }) {
  const timeline = useQuery({
    queryKey: ['projects', 'timeline', { organisationId }],
    queryFn: () => api<Schemas['PortfolioTimelineDto']>('/projects/timeline', { query: { organisationId } }),
  });
  const today = companyToday();
  return (
    <QueryView query={timeline} rows={6}>
      {({ items, total }) =>
        items.length ? (
          <div className="grid gap-4">
            {total > items.length ? <Notice tone="warn">Showing {items.length} of {total} projects. Choose one organisation to see the rest.</Notice> : null}
            <TimelineChart
              title="Open projects"
              rows={items.map((p) => {
                const late = p.dueDate !== null && p.dueDate.slice(0, 10) < today;
                return {
                  id: p.id,
                  name: (
                    <Link href={href(p)} className="hover:underline">
                      {p.name}
                    </Link>
                  ),
                  detail: `${p.organisation.name}, ${label(p.health).toLowerCase()}`,
                  bars:
                    p.startDate ?? p.dueDate
                      ? [{
                          id: p.id,
                          start: (p.startDate ?? p.dueDate)!.slice(0, 10),
                          end: (p.dueDate ?? p.startDate)!.slice(0, 10),
                          tone: late ? ('late' as const) : ('normal' as const),
                          says: `${p.name}, ${span(p.startDate, p.dueDate)}${late ? ' (overdue)' : ''}`,
                        }]
                      : [],
                  flags: toFlags(p.milestones),
                  instead: p.startDate ?? p.dueDate ?? p.milestones.length ? undefined : 'No dates set',
                };
              })}
            />
          </div>
        ) : (
          <Panel>
            <EmptyState title="There are no open projects here." />
          </Panel>
        )
      }
    </QueryView>
  );
}

/** Links between two ways of showing the same projects. */
export function ViewSwitch({ views, current }: { views: { name: string; href: string }[]; current: string }) {
  return (
    <nav aria-label="View" className="flex max-w-full gap-1 overflow-x-auto rounded-md border border-control bg-surface p-0.5 text-sm">
      {views.map((v) => (
        <Link
          key={v.name}
          href={v.href}
          aria-current={v.name === current ? 'page' : undefined}
          className={cn('rounded px-3 py-1 font-medium whitespace-nowrap -outline-offset-2!', v.name === current ? 'bg-primary text-on-primary' : 'text-muted hover:text-ink')}
        >
          {v.name}
        </Link>
      ))}
    </nav>
  );
}

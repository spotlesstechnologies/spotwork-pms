'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Flag } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { api, type Schemas } from '@/shared/lib/api';
import { cn } from '@/shared/lib/cn';
import { companyToday, formatDay } from '@/shared/lib/format';
import { useOrganisationFilter } from '@/shared/shell/app-shell';
import { EmptyState, QueryView } from '@/shared/ui/data';
import { Dialog } from '@/shared/ui/dialog';
import { Select } from '@/shared/ui/form';
import { Button, Notice, PageHeader, Panel, Spot } from '@/shared/ui/primitives';
import { shiftMonth, weeksOf } from './month';

type Entry =
  | { kind: 'milestone'; day: string; item: Schemas['CalendarMilestoneDto'] }
  | { kind: 'task'; day: string; item: Schemas['TaskCardDto'] };

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const ROOM = 3;
const monthName = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });

export function CalendarPage() {
  const organisationId = useOrganisationFilter();
  const [mine, setMine] = useState(true);
  return (
    <>
      <PageHeader
        title="Calendar"
        description="Tasks on the day they are due, and project milestones."
        actions={
          <Select aria-label="Show" className="w-56" value={mine ? 'mine' : 'all'} onChange={(e) => setMine(e.target.value === 'mine')}>
            <option value="mine">My work</option>
            <option value="all">Every project I can see</option>
          </Select>
        }
      />
      <Calendar organisationId={organisationId} mine={mine} />
    </>
  );
}

export function Calendar({ projectId, organisationId, mine }: { projectId?: string; organisationId?: string; mine?: boolean }) {
  const today = companyToday();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [openDay, setOpenDay] = useState<string | null>(null);
  const weeks = weeksOf(month);
  const range = { from: weeks[0]![0]!, to: weeks.at(-1)![6]! };
  const calendar = useQuery({
    queryKey: ['calendar', { projectId, organisationId, mine, ...range }],
    queryFn: () => api<Schemas['CalendarDto']>('/calendar', { query: { projectId, organisationId, mine, ...range } }),
    placeholderData: keepPreviousData,
  });
  const title = monthName.format(new Date(`${month}-01`));
  return (
    <Panel>
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-5 py-3">
        <h2 className="mr-auto text-lg font-semibold" aria-live="polite">
          {title}
        </h2>
        <Button variant="secondary" size="sm" onClick={() => setMonth(today.slice(0, 7))}>
          Today
        </Button>
        <Button variant="secondary" size="sm" aria-label="Previous month" onClick={() => setMonth(shiftMonth(month, -1))}>
          <ChevronLeft aria-hidden />
        </Button>
        <Button variant="secondary" size="sm" aria-label="Next month" onClick={() => setMonth(shiftMonth(month, 1))}>
          <ChevronRight aria-hidden />
        </Button>
      </div>
      <QueryView query={calendar} rows={6}>
        {(data) => {
          const entries: Entry[] = [
            ...data.milestones.map((item) => ({ kind: 'milestone' as const, day: item.dueDate.slice(0, 10), item })),
            ...data.tasks.map((item) => ({ kind: 'task' as const, day: item.dueDate!.slice(0, 10), item })),
          ];
          const on = (day: string) => entries.filter((e) => e.day === day);
          const busy = weeks.flat().filter((d) => d.startsWith(month) && on(d).length);
          return (
            <>
              {data.truncated ? (
                <div className="p-5 pb-0">
                  <Notice tone="warn">There are too many tasks to show them all. Choose one organisation or project.</Notice>
                </div>
              ) : null}
              <table className="hidden w-full table-fixed border-collapse md:table">
                <caption className="sr-only">{title}</caption>
                <thead>
                  <tr>
                    {WEEKDAYS.map((name) => (
                      <th key={name} scope="col" className="border-b border-line px-2.5 py-2 text-left text-sm font-medium text-muted">
                        <abbr title={name} className="no-underline">
                          {name.slice(0, 3)}
                        </abbr>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {weeks.map((week) => (
                    <tr key={week[0]}>
                      {week.map((day) => {
                        const all = on(day);
                        // A lone fourth entry takes no more room than "1 more" would.
                        const visible = all.length > ROOM + 1 ? all.slice(0, ROOM) : all;
                        return (
                          <td
                            key={day}
                            className={cn(
                              'h-28 border-r border-b border-line p-1.5 align-top last:border-r-0 [tr:last-child>&]:border-b-0',
                              !day.startsWith(month) && 'bg-sunken',
                            )}
                          >
                            <DayNumber day={day} today={day === today} />
                            <ul className="mt-1 grid grid-cols-1 gap-1">
                              {visible.map((e) => (
                                <li key={e.item.id}>
                                  <EntryLink entry={e} showProject={!projectId} />
                                </li>
                              ))}
                            </ul>
                            {all.length > visible.length ? (
                              <button
                                type="button"
                                className="mt-1 rounded px-1 text-sm font-medium text-primary underline"
                                onClick={() => setOpenDay(day)}
                              >
                                {all.length - visible.length} more<span className="sr-only"> on {formatDay(day)}</span>
                              </button>
                            ) : null}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="md:hidden">
                {busy.length ? (
                  <ol className="divide-y divide-line">
                    {busy.map((day) => (
                      <li key={day} className="px-5 py-3.5">
                        <h3 className={cn('text-sm font-semibold', day === today ? 'text-primary' : 'text-muted')}>
                          {formatDay(day)}
                          {day === today ? ', today' : ''}
                        </h3>
                        <Agenda entries={on(day)} showProject={!projectId} />
                      </li>
                    ))}
                  </ol>
                ) : (
                  <EmptyState title="Nothing is due this month." />
                )}
              </div>
              <Dialog open={openDay !== null} onOpenChange={(open) => (open ? undefined : setOpenDay(null))} title={openDay ? formatDay(openDay) : ''}>
                <Agenda entries={openDay ? on(openDay) : []} showProject={!projectId} />
              </Dialog>
            </>
          );
        }}
      </QueryView>
    </Panel>
  );
}

function DayNumber({ day, today }: { day: string; today: boolean }) {
  return (
    <time
      dateTime={day}
      aria-current={today ? 'date' : undefined}
      className={cn(
        'inline-flex size-6 items-center justify-center rounded-full text-sm tabular-nums',
        today ? 'bg-primary font-semibold text-on-primary' : 'text-muted',
      )}
    >
      {Number(day.slice(8))}
    </time>
  );
}

function Agenda({ entries, showProject }: { entries: Entry[]; showProject: boolean }) {
  return (
    <ul className="mt-1.5 grid grid-cols-1 gap-1.5">
      {entries.map((e) => (
        <li key={e.item.id}>
          <EntryLink entry={e} showProject={showProject} roomy />
        </li>
      ))}
    </ul>
  );
}

/** Says in words everything its icon, colour and line-through say. */
function EntryLink({ entry, showProject, roomy }: { entry: Entry; showProject: boolean; roomy?: boolean }) {
  const milestone = entry.kind === 'milestone';
  const { item } = entry;
  const name = milestone ? entry.item.name : entry.item.title;
  const done = milestone ? entry.item.completed : entry.item.status.category === 'DONE';
  return (
    <Link
      href={milestone ? `/projects/${item.project.id}?view=milestones` : `/tasks/${entry.item.ref}`}
      title={roomy ? undefined : `${name}, ${item.project.name}`}
      className={cn(
        'flex items-center gap-1.5 rounded px-1.5 py-0.5 text-sm hover:underline',
        milestone ? 'bg-primary-soft font-semibold' : 'border border-line bg-surface',
        item.overdue && 'text-bad',
        done && 'text-muted',
      )}
    >
      {milestone ? <Flag aria-hidden className="size-3.5 shrink-0" /> : showProject ? <Spot colour={item.project.colour} className="size-2" /> : null}
      <span className="sr-only">{milestone ? 'Milestone: ' : `${entry.item.ref} `}</span>
      <span className={cn(roomy ? 'break-words' : 'truncate', done && 'line-through')}>{name}</span>
      <span className="sr-only">{done ? '(done)' : item.overdue ? '(overdue)' : ''}</span>
      {roomy && showProject ? <span className="ml-auto pl-2 text-right font-normal text-muted">{item.project.name}</span> : null}
    </Link>
  );
}

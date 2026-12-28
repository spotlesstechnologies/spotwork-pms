'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { CalendarClock, CalendarDays, ChevronLeft, ChevronRight, Flag } from 'lucide-react';
import Link from 'next/link';
import { type KeyboardEvent, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { api, type Schemas } from '../lib/api';
import { cn } from '../lib/cn';
import { companyToday, formatDay, plural, shiftDay } from '../lib/format';
import { useMe } from '../lib/session';
import { useOrganisationFilter } from '../shell/organisation';
import { EmptyState, QueryView } from '../ui/data';
import { Dialog } from '../ui/dialog';
import { Select } from '../ui/form';
import { Button, Notice, PageHeader, Panel, Spot } from '../ui/primitives';
import { clockThere, dayThere, daysOf } from './event-time';
import { eventsBetween, NewEvent } from './events';
import { shiftMonth, weeksOf } from './month';
import { shiftEnds, shiftHours, toClock } from './work-time';

type Entry =
  | { kind: 'milestone'; day: string; item: Schemas['CalendarMilestoneDto'] }
  | { kind: 'task'; day: string; item: Schemas['TaskCardDto'] }
  | { kind: 'event'; day: string; item: Schemas['EventDto'] }
  | { kind: 'shift'; day: string; item: Schemas['ShiftDto'] };

/** A repeating event has one id for all its days. */
const keyOf = (e: Entry) => (e.kind === 'event' ? `${e.item.id}${e.item.start}` : e.item.id);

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
        description="Events, your shifts, tasks on the day they are due, and project milestones."
        actions={
          <>
          <Select aria-label="Show" className="w-56" value={mine ? 'mine' : 'all'} onChange={(e) => setMine(e.target.value === 'mine')}>
            <option value="mine">My work</option>
            <option value="all">Every project I can see</option>
          </Select>
          <NewEvent />
          </>
        }
      />
      <Calendar organisationId={organisationId} mine={mine} withEvents />
    </>
  );
}

const entriesOf = (work: Schemas['CalendarDto'], events: Schemas['EventDto'][], shifts: Schemas['ShiftDto'][]): Entry[] => [
  ...shifts.map((item) => ({ kind: 'shift' as const, day: item.day.slice(0, 10), item })),
  ...work.milestones.map((item) => ({ kind: 'milestone' as const, day: item.dueDate.slice(0, 10), item })),
  ...events.flatMap((item) => daysOf(item).map((day) => ({ kind: 'event' as const, day, item }))),
  ...work.tasks.map((item) => ({ kind: 'task' as const, day: item.dueDate!.slice(0, 10), item })),
];
const useWork = (query: { projectId?: string; organisationId?: string; mine?: boolean; from: string; to: string }) =>
  useQuery({ queryKey: ['calendar', query], queryFn: () => api<Schemas['CalendarDto']>('/calendar', { query }), placeholderData: keepPreviousData });

/** One's own, once published. A night belongs to the day on which it begins. */
const shiftsBetween = (from: string, to: string) => ({ queryKey: ['shifts', 'calendar', { from, to }], queryFn: () => api<Schemas['ShiftListDto']>('/shifts/calendar', { query: { from, to } }) });

const EDGE = { shift: 'border-l-(--work-completed)', event: 'border-l-(--work-progress)', milestone: 'border-l-violet', task: 'border-l-(--work-pending)' };

const RANK = { shift: 0, event: 1, milestone: 2, task: 3 };
/** What comes next for one person: shifts, events, tasks on the day they are due, and milestones of their projects. */
export function SchedulePanel({ organisationId }: { organisationId: string }) {
  const me = useMe();
  const today = companyToday();
  const to = shiftDay(today, 7);
  const work = useWork({ organisationId, mine: true, from: today, to });
  const events = useQuery(eventsBetween(today, to));
  const shifts = useQuery(shiftsBetween(today, to));
  return (
    <Panel
      title="My Schedule"
      icon={CalendarDays}
      actions={
        <Link href="/calendar" className="text-sm font-semibold text-primary underline-offset-2 hover:underline">
          Calendar <span aria-hidden>→</span>
        </Link>
      }
    >
      <QueryView query={work} rows={4}>
        {(data) => {
          const ahead = entriesOf(data, events.data?.items ?? [], shifts.data?.items ?? [])
            .filter((e) => e.day >= today && (e.kind === 'event' ? Date.parse(e.item.end) > Date.now() : e.kind === 'shift' ? shiftEnds(e.item) > Date.now() : e.kind === 'milestone' ? !e.item.completed : e.item.status.category !== 'DONE'))
            .sort((a, b) => a.day.localeCompare(b.day) || RANK[a.kind] - RANK[b.kind])
            // Something that repeats or lasts for days is shown once.
            .filter((e, i, all) => all.findIndex((x) => x.item.id === e.item.id) === i);
          return ahead.length ? (
            <ul aria-label={`Schedule of ${me.firstName}`} className="grid grid-cols-1 gap-2 p-4">
              {ahead.slice(0, 4).map((e) => {
                const [name, href] =
                  e.kind === 'event' ? [e.item.title, `/calendar/${e.item.id}`] : e.kind === 'shift' ? [e.item.name, '/shifts'] : e.kind === 'milestone' ? [e.item.name, `/projects/${e.item.project.id}?view=milestones`] : [e.item.title, `/tasks/${e.item.ref}`];
                const when = e.day === today ? 'Today' : formatDay(e.day);
                return (
                  <li key={keyOf(e)} className={cn('rounded-md border-l-3 bg-canvas px-3 py-2', EDGE[e.kind])}>
                    <Link href={href} className="block truncate text-sm font-semibold hover:underline">
                      {name}
                    </Link>
                    <p className="text-xs text-muted">
                      {when}
                      {e.kind === 'event' ? (e.item.allDay ? ', all day' : `, ${clockThere(e.item.start)}`) : e.kind === 'shift' ? `, shift, ${shiftHours(e.item)}` : e.kind === 'milestone' ? ', milestone' : ', task due'}
                    </p>
                  </li>
                );
              })}
              {ahead.length > 4 ? <li className="text-xs text-muted">And {ahead.length - 4} more this week</li> : null}
            </ul>
          ) : (
            <EmptyState title="Nothing in the next week." />
          );
        }}
      </QueryView>
    </Panel>
  );
}

/** A month at a glance. The arrow keys move between days; the chosen day is listed below. */
export function MiniCalendar({ organisationId, mine }: { organisationId: string; mine: boolean }) {
  const today = companyToday();
  const [day, setDay] = useState(today);
  const [month, setMonth] = useState(today.slice(0, 7));
  const grid = useRef<HTMLTableSectionElement>(null);
  const weeks = weeksOf(month);
  const range = { from: weeks[0]![0]!, to: weeks.at(-1)![6]! };
  const work = useWork({ organisationId, mine, ...range });
  const events = useQuery({ ...eventsBetween(range.from, range.to), placeholderData: keepPreviousData });
  const shifts = useQuery({ ...shiftsBetween(range.from, range.to), placeholderData: keepPreviousData });
  const title = monthName.format(new Date(`${month}-01`));
  const goTo = (next: string) => {
    setDay(next);
    setMonth(next.slice(0, 7));
  };
  const turn = (by: number) => {
    const next = shiftMonth(month, by);
    goTo(today.startsWith(next) ? today : `${next}-01`);
  };
  const press = (event: KeyboardEvent) => {
    const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
    if (!by) return;
    event.preventDefault();
    flushSync(() => goTo(shiftDay(day, by)));
    grid.current?.querySelector<HTMLElement>('[aria-pressed=true]')?.focus();
  };
  return (
    <Panel
      title="Calendar"
      actions={
        <Link href="/calendar" className="text-sm font-medium text-primary underline-offset-2 hover:underline">
          Open
        </Link>
      }
    >
      <QueryView query={work} rows={5}>
        {(data) => {
          const entries = entriesOf(data, events.data?.items ?? [], shifts.data?.items ?? []);
          const on = (d: string) => entries.filter((e) => e.day === d);
          const chosen = on(day);
          return (
            <div className="p-4">
              <div className="mb-2 flex items-center justify-between">
                <Button variant="ghost" size="icon" className="size-8" aria-label="Previous month" onClick={() => turn(-1)}>
                  <ChevronLeft aria-hidden />
                </Button>
                <h3 className="text-sm font-semibold" aria-live="polite">
                  {title}
                </h3>
                <Button variant="ghost" size="icon" className="size-8" aria-label="Next month" onClick={() => turn(1)}>
                  <ChevronRight aria-hidden />
                </Button>
              </div>
              <table className="w-full table-fixed text-center">
                <caption className="sr-only">{title}</caption>
                <thead>
                  <tr>
                    {WEEKDAYS.map((name) => (
                      <th key={name} scope="col" className="pb-1 text-xs font-medium text-muted">
                        <abbr title={name} className="no-underline">
                          {name.slice(0, 2)}
                        </abbr>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody ref={grid} onKeyDown={press}>
                  {weeks.map((week) => (
                    <tr key={week[0]}>
                      {week.map((d) => {
                        const n = on(d).length;
                        return (
                          <td key={d} className="p-0.5">
                            <button
                              type="button"
                              tabIndex={d === day ? 0 : -1}
                              aria-pressed={d === day}
                              aria-current={d === today ? 'date' : undefined}
                              aria-label={`${formatDay(d)}${n ? `, ${plural(n, 'entry', 'entries')}` : ''}`}
                              onClick={() => goTo(d)}
                              className={cn(
                                'relative mx-auto flex size-8 items-center justify-center rounded-full text-sm tabular-nums',
                                d === day ? 'bg-primary font-semibold text-on-primary' : d === today ? 'font-bold text-primary ring-1 ring-primary' : 'hover:bg-sunken',
                                d !== day && !d.startsWith(month) && 'text-muted',
                              )}
                            >
                              {Number(d.slice(8))}
                              {n ? <span aria-hidden className={cn('absolute bottom-0.5 size-1 rounded-full', d === day ? 'bg-on-primary' : 'bg-(--work-blocked)')} /> : null}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="mt-3 border-t border-line pt-3">
                <h3 className="text-sm font-semibold">{day === today ? 'Today' : formatDay(day)}</h3>
                {events.isError || shifts.isError ? <p className="mt-1 text-sm text-bad">Events or shifts could not be loaded.</p> : null}
                {chosen.length ? <Agenda entries={chosen.slice(0, 4)} showProject={false} /> : <p className="mt-1 text-sm text-muted">Nothing on this day.</p>}
                {chosen.length > 4 ? <p className="mt-1.5 text-sm text-muted">And {chosen.length - 4} more</p> : null}
              </div>
            </div>
          );
        }}
      </QueryView>
    </Panel>
  );
}

export function Calendar({ projectId, organisationId, mine, withEvents = false }: { projectId?: string; organisationId?: string; mine?: boolean; withEvents?: boolean }) {
  const today = companyToday();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [openDay, setOpenDay] = useState<string | null>(null);
  const weeks = weeksOf(month);
  const range = { from: weeks[0]![0]!, to: weeks.at(-1)![6]! };
  const calendar = useWork({ projectId, organisationId, mine, ...range });
  const events = useQuery({ ...eventsBetween(range.from, range.to), enabled: withEvents, placeholderData: keepPreviousData });
  const shifts = useQuery({ ...shiftsBetween(range.from, range.to), enabled: withEvents, placeholderData: keepPreviousData });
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
          const entries = entriesOf(data, events.data?.items ?? [], shifts.data?.items ?? []);
          const on = (day: string) => entries.filter((e) => e.day === day);
          const busy = weeks.flat().filter((d) => d.startsWith(month) && on(d).length);
          return (
            <>
              {events.isError || shifts.isError ? (
                <div className="p-5 pb-0">
                  <Notice tone="bad">Events or shifts could not be loaded, so some may be missing here.</Notice>
                </div>
              ) : null}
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
                                <li key={keyOf(e)}>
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
                  <EmptyState title={withEvents ? 'Nothing this month.' : 'Nothing is due this month.'} />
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
        <li key={keyOf(e)}>
          <EntryLink entry={e} showProject={showProject} roomy />
        </li>
      ))}
    </ul>
  );
}

/** Says in words everything its icon, colour and line-through say. */
function EntryLink({ entry, showProject, roomy }: { entry: Entry; showProject: boolean; roomy?: boolean }) {
  if (entry.kind === 'shift') return <ShiftLink shift={entry.item} roomy={roomy} />;
  if (entry.kind === 'event') return <EventLink event={entry.item} day={entry.day} roomy={roomy} />;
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

function ShiftLink({ shift: s, roomy }: { shift: Schemas['ShiftDto']; roomy?: boolean }) {
  return (
    <Link href="/shifts" title={roomy ? undefined : `${shiftHours(s)}, ${s.name}`} className="flex items-center gap-1.5 rounded border border-l-4 border-line border-l-(--work-completed) bg-surface px-1.5 py-0.5 text-sm hover:underline">
      <CalendarClock aria-hidden className="size-3.5 shrink-0 text-muted" />
      <span className="sr-only">Shift: </span>
      <span className="shrink-0 text-muted tabular-nums">{roomy ? shiftHours(s) : toClock(s.startMinute)}</span>
      <span className={roomy ? 'break-words' : 'truncate'}>{s.name}</span>
      {roomy ? <span className="ml-auto pl-2 text-right text-muted">{s.department ?? s.organisation}</span> : null}
    </Link>
  );
}

/** An event starts with its time. On the later days of a long one, the time would mislead. */
function EventLink({ event: e, day, roomy }: { event: Schemas['EventDto']; day: string; roomy?: boolean }) {
  const time = !e.allDay && day === dayThere(e.start) ? clockThere(e.start) : '';
  const waiting = e.reply === 'WAITING';
  return (
    <Link
      href={`/calendar/${e.id}`}
      title={roomy ? undefined : `${time ? `${time} ` : ''}${e.title}`}
      className={cn('flex items-center gap-1.5 rounded border border-l-4 border-line border-l-primary bg-surface px-1.5 py-0.5 text-sm hover:underline', waiting && 'border-dashed')}
    >
      <span className="sr-only">Event: </span>
      {time ? <span className="shrink-0 text-muted tabular-nums">{time}</span> : null}
      <span className={roomy ? 'break-words' : 'truncate'}>{e.title}</span>
      {waiting ? <span className={roomy ? 'ml-auto pl-2 text-right text-muted' : 'sr-only'}>(waiting for your answer)</span> : null}
    </Link>
  );
}

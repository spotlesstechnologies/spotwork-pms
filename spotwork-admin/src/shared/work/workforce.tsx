'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { type ReactNode, useState } from 'react';
import { api, type Schemas } from '../lib/api';
import { companyToday, formatDate, formatDay, fullName, label, shiftDay } from '../lib/format';
import { EmptyState, Pager, QueryView, Table } from '../ui/data';
import { Input } from '../ui/form';
import { Avatar, Badge, Button, Panel, type Tone } from '../ui/primitives';
import { days, formatMinutes, formatTime, weekOf } from './work-time';

type Person = Schemas['PersonRefDto'];
type State = Schemas['AttendanceState'];

const STATES: Record<State, [name: string, tone: Tone]> = {
  IN: ['Clocked in', 'good'],
  OUT: ['Clocked out', 'neutral'],
  LEAVE: ['On leave', 'primary'],
  HOLIDAY: ['Public holiday', 'primary'],
  DAY_OFF: ['Day off', 'neutral'],
  NOT_CLOCKED_IN: ['Not clocked in', 'neutral'],
};
export const SHEETS: Record<Schemas['SheetState'], [name: string, tone: Tone]> = {
  OPEN: ['Not sent', 'neutral'],
  SENT: ['Waiting', 'primary'],
  CHANGES: ['Changes asked for', 'warn'],
  APPROVED: ['Approved', 'good'],
};
export const SheetBadge = ({ state }: { state: Schemas['SheetState'] }) => <Badge tone={SHEETS[state][1]}>{SHEETS[state][0]}</Badge>;

const Who = ({ person }: { person: Person }) => (
  <span className="flex min-w-44 items-center gap-2.5">
    <Avatar person={person} tinted className="size-8 text-xs" />
    <span className="font-medium">{fullName(person)}</span>
  </span>
);

/** The page of a list, back at the first when what it lists changes. */
function usePage(key: string) {
  const [at, setAt] = useState({ key, page: 1 });
  return [at.key === key ? at.page : 1, (page: number) => setAt({ key, page })] as const;
}

/** Goes back and forth by a day or a week, never past today. */
export function Steps({ day, by, onDay, children }: { day: string; by: 1 | 7; onDay: (day: string) => void; children?: ReactNode }) {
  const noun = by === 1 ? 'day' : 'week';
  const today = companyToday();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button size="sm" variant="secondary" aria-label={`Earlier ${noun}`} onClick={() => onDay(shiftDay(day, -by))}>
        Earlier
      </Button>
      <Input type="date" aria-label={by === 1 ? 'Day' : 'Week with this day'} className="h-8 w-40 text-sm" max={today} value={day} onChange={(e) => (e.target.value ? onDay(e.target.value) : undefined)} />
      <Button size="sm" variant="secondary" aria-label={`Later ${noun}`} disabled={shiftDay(weekOf(day, by), by) > today} onClick={() => onDay(shiftDay(day, by))}>
        Later
      </Button>
      {children}
    </div>
  );
}

/** What people recorded themselves. It says nothing about how anyone works. */
export function TeamAttendance({ organisationId, actions }: { organisationId?: string; actions?: (day: string) => ReactNode }) {
  const [date, setDate] = useState(companyToday);
  const [page, setPage] = usePage(`${date}|${organisationId}`);
  const people = useQuery({
    queryKey: ['attendance', 'team', { date, organisationId, page }],
    queryFn: () => api<Schemas['PersonAttendancePageDto']>('/attendance/team', { query: { date, organisationId, page } }),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  });
  return (
    <Panel title="Attendance" note={formatDay(date)} actions={<Steps day={date} by={1} onDay={setDate}>{actions?.(date)}</Steps>}>
      <QueryView query={people} rows={5}>
        {(data) =>
          data.items.length ? (
            <>
              <Table caption="Attendance" head={['Person', 'State', 'Where', 'First clocked in', 'Recorded']}>
                {data.items.map((p) => (
                  <tr key={p.person.id}>
                    <td>
                      <Who person={p.person} />
                    </td>
                    <td>
                      <Badge tone={STATES[p.state][1]}>{STATES[p.state][0]}</Badge>
                    </td>
                    <td className="whitespace-nowrap">{p.mode ? label(p.mode) : ''}</td>
                    <td className="tabular-nums">{p.firstIn ? formatTime(p.firstIn) : ''}</td>
                    <td className="whitespace-nowrap tabular-nums">{p.minutes ? formatMinutes(p.minutes) : ''}</td>
                  </tr>
                ))}
              </Table>
              <Pager {...data} noun={['person', 'people']} onPage={setPage} />
            </>
          ) : (
            <EmptyState title="There is nobody to show.">People appear here once they report to you, or you look after them.</EmptyState>
          )
        }
      </QueryView>
    </Panel>
  );
}

export function TeamTimesheets({ organisationId, requestHref, actions, sheetHref }: {
  organisationId?: string;
  requestHref?: (id: string) => string;
  /** The hours of one person in a week. */
  sheetHref?: (person: Person, day: string) => string;
  actions?: (day: string) => ReactNode;
}) {
  const [date, setDate] = useState(companyToday);
  const [page, setPage] = usePage(`${date}|${organisationId}`);
  const monday = weekOf(date);
  const people = useQuery({
    queryKey: ['timesheets', 'team', { date: monday, organisationId, page }],
    queryFn: () => api<Schemas['PersonTimesheetPageDto']>('/timesheets/team', { query: { date: monday, organisationId, page } }),
    placeholderData: keepPreviousData,
  });
  return (
    <Panel
      title="Timesheets"
      note={`Week of ${formatDate(monday)}`}
      actions={
        <Steps day={date} by={7} onDay={setDate}>
          {actions?.(monday)}
        </Steps>
      }
    >
      <QueryView query={people} rows={5}>
        {(data) =>
          data.items.length ? (
            <>
              <Table caption="Timesheets" head={['Person', 'State', 'Hours', 'Approval']}>
                {data.items.map((p) => (
                  <tr key={p.person.id}>
                    <td>
                      {sheetHref ? (
                        <Link href={sheetHref(p.person, monday)} className="hover:underline">
                          <Who person={p.person} />
                        </Link>
                      ) : (
                        <Who person={p.person} />
                      )}
                    </td>
                    <td>
                      <SheetBadge state={p.state} />
                    </td>
                    <td className="whitespace-nowrap tabular-nums">{formatMinutes(p.minutes)}</td>
                    <td>
                      {p.requestId && requestHref ? (
                        <Link href={requestHref(p.requestId)} aria-label={`Open the request of ${fullName(p.person)}`} className="font-medium text-primary underline">
                          Open
                        </Link>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </Table>
              <Pager {...data} noun={['person', 'people']} onPage={setPage} />
            </>
          ) : (
            <EmptyState title="There is nobody to show.">People appear here once they report to you, or you look after them.</EmptyState>
          )
        }
      </QueryView>
    </Panel>
  );
}

/** Days left of each kind of leave that has a limit. */
export function PeopleLeave({ organisationId, action }: { organisationId?: string; action?: (person: Schemas['PersonLeaveDto'], year: number) => ReactNode }) {
  const now = Number(companyToday().slice(0, 4));
  const [year, setYear] = useState(now);
  const [page, setPage] = usePage(`${year}|${organisationId}`);
  const people = useQuery({
    queryKey: ['leave', 'people', { year, organisationId, page }],
    queryFn: () => api<Schemas['PersonLeavePageDto']>('/leave/people', { query: { year, organisationId, page } }),
    placeholderData: keepPreviousData,
  });
  return (
    <Panel title="Leave" note={String(year)} actions={<Years year={year} onYear={setYear} />}>
      <QueryView query={people} rows={5}>
        {(data) => {
          if (!data.items.length) return <EmptyState title="There is nobody to show.">People appear here once they report to you, or you look after them.</EmptyState>;
          // Those with a limit are the same for everyone, apart from archived ones.
          const types = [...new Map(data.items.flatMap((p) => p.balances.filter((b) => b.allowance !== null).map((b) => [b.type.id, b.type]))).values()];
          return (
            <>
              <Table caption="Leave" head={['Person', ...types.map((t) => t.name), ...(action ? [{ name: 'Change', cell: <span className="sr-only">Change</span> }] : [])]}>
                {data.items.map((p) => (
                  <tr key={p.person.id}>
                    <td>
                      <Who person={p.person} />
                    </td>
                    {types.map((t) => {
                      const b = p.balances.find((x) => x.type.id === t.id);
                      return (
                        <td key={t.id} className="whitespace-nowrap">
                          {b ? (
                            <>
                              {days(b.left ?? 0)} left
                              <span className="block text-xs text-muted">
                                {b.taken} taken{b.pending ? `, ${b.pending} waiting` : ''}
                              </span>
                            </>
                          ) : null}
                        </td>
                      );
                    })}
                    {action ? <td className="text-right">{action(p, year)}</td> : null}
                  </tr>
                ))}
              </Table>
              <Pager {...data} noun={['person', 'people']} onPage={setPage} />
            </>
          );
        }}
      </QueryView>
    </Panel>
  );
}

export function Years({ year, onYear }: { year: number; onYear: (year: number) => void }) {
  const now = Number(companyToday().slice(0, 4));
  return (
    <div className="flex gap-2">
      <Button size="sm" variant="secondary" disabled={year <= now - 3} onClick={() => onYear(year - 1)}>
        {year - 1}
      </Button>
      <Button size="sm" variant="secondary" disabled={year > now} onClick={() => onYear(year + 1)}>
        {year + 1}
      </Button>
    </div>
  );
}

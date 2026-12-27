'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LogIn, LogOut, Plus, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { api, type Schemas } from '@/shared/lib/api';
import { companyToday, formatDate, formatDay, label, shiftDay } from '@/shared/lib/format';
import { useOrganisationFilter } from '@/shared/shell/app-shell';
import { EmptyState, QueryView, Table } from '@/shared/ui/data';
import { Field, FormError, Input, Select, Textarea } from '@/shared/ui/form';
import { FormDialog } from '@/shared/ui/form-dialog';
import { Badge, Button, PageHeader, Panel } from '@/shared/ui/primitives';
import { toast } from '@/shared/ui/toast';
import { ViewSwitch } from '@/shared/work/timeline';
import { formatMinutes, formatTime, fromClock, toClock } from '@/shared/work/work-time';
import { TeamAttendance, TeamTimesheets } from '@/shared/work/workforce';
import { Timesheet } from './timesheet';
import type { TimeView } from './workforce-views';

type Day = Schemas['AttendanceDayDto'];
type Mode = 'ONSITE' | 'REMOTE';

const VIEWS: Record<TimeView, { name: string; href: string; about: string }> = {
  attendance: { name: 'My attendance', href: '/attendance', about: 'When you began and finished work, as you recorded it yourself.' },
  timesheet: { name: 'My timesheet', href: '/attendance?view=timesheet', about: 'What your time went into, sent for approval by the week.' },
  people: { name: 'My people', href: '/attendance?view=people', about: 'What those who report to you, or whom you look after, recorded. A record of hours, never a score.' },
  sheets: { name: 'Their timesheets', href: '/attendance?view=sheets', about: 'Hours by the week, and which are waiting for approval.' },
};

export function TimePage({ view, personId, day }: { view: TimeView; personId?: string; day?: string }) {
  const organisationId = useOrganisationFilter();
  return (
    <>
      <PageHeader title="Attendance and timesheets" description={VIEWS[view].about} actions={<ViewSwitch views={Object.values(VIEWS)} current={VIEWS[view].name} />} />
      {view === 'attendance' ? (
        <MyAttendance />
      ) : view === 'timesheet' ? (
        <Timesheet />
      ) : view === 'people' ? (
        <TeamAttendance organisationId={organisationId} />
      ) : personId ? (
        <Timesheet key={`${personId}|${day}`} personId={personId} day={day} />
      ) : (
        <TeamTimesheets organisationId={organisationId} requestHref={(id) => `/requests/${id}`} sheetHref={(p, d) => `/attendance?view=sheets&person=${p.id}&day=${d}`} />
      )}
    </>
  );
}

const useMine = (from: string, to: string) =>
  useQuery({ queryKey: ['attendance', 'mine', { from, to }], queryFn: () => api<Schemas['MyAttendanceDto']>('/attendance/mine', { query: { from, to } }) });

function MyAttendance() {
  const queries = useQueryClient();
  const today = companyToday();
  const [month, setMonth] = useState(today.slice(0, 7));
  const first = `${month}-01`;
  const last = shiftDay(`${shiftDay(first, 31).slice(0, 7)}-01`, -1);
  const mine = useMine(first, last < today ? last : today);
  // Always of today, whatever month is shown.
  const now = useMine(today, today);
  const refresh = () => Promise.all([queries.invalidateQueries({ queryKey: ['attendance'] }), queries.invalidateQueries({ queryKey: ['timesheets'] }), queries.invalidateQueries({ queryKey: ['requests'] })]);
  const clock = useMutation({
    mutationFn: (mode: Mode | null) => (mode ? api('/attendance/clock-in', { method: 'POST', body: { mode } }) : api('/attendance/clock-out', { method: 'POST' })),
    onSettled: refresh,
  });
  return (
    <div className="grid grid-cols-1 gap-5">
      <Panel title="Today" note={formatDay(today)}>
        <FormError error={clock.error} />
        <QueryView query={now} rows={1}>
          {({ running, days: [day] }) => (
            <div className="flex flex-wrap items-center justify-between gap-4 p-5">
              <div role="status">
                <p className="text-lg font-semibold">
                  {running ? `At work since ${formatTime(running.startedAt)}, ${running.mode === 'REMOTE' ? 'remotely' : 'on site'}` : day?.entries.length ? 'You have clocked out' : 'You have not clocked in today'}
                </p>
                <p className="text-muted">
                  {day?.holiday ?? (day?.onLeave ? 'You are on leave' : day?.expectedMinutes ? `${formatMinutes(day.expectedMinutes)} planned` : 'Not a working day for you')}
                  {day?.minutes ? `, ${formatMinutes(day.minutes)} recorded` : ''}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {running ? (
                  <Button busy={clock.isPending} onClick={() => clock.mutate(null)}>
                    <LogOut aria-hidden /> Clock out
                  </Button>
                ) : (
                  <>
                    <Button busy={clock.isPending} onClick={() => clock.mutate('ONSITE')}>
                      <LogIn aria-hidden /> Clock in on site
                    </Button>
                    <Button variant="secondary" busy={clock.isPending} onClick={() => clock.mutate('REMOTE')}>
                      Clock in remotely
                    </Button>
                  </>
                )}
              </div>
            </div>
          )}
        </QueryView>
        <p className="border-t border-line px-5 py-3 text-sm text-muted">Only these times are kept. Your place, your screen and what you type are never recorded.</p>
      </Panel>
      <Panel
        title="Recorded days"
        actions={<Input type="month" aria-label="Month" className="h-8 w-44 text-sm" max={today.slice(0, 7)} value={month} onChange={(e) => (/^\d{4}-\d{2}$/.test(e.target.value) ? setMonth(e.target.value) : undefined)} />}
      >
        <QueryView query={mine} rows={5}>
          {({ days }) =>
            days.length ? (
              <Table caption="Recorded days" head={['Day', 'Times', 'Recorded', 'Planned', { name: 'Correct', cell: <span className="sr-only">Correct</span> }]}>
                {days.map((d) => (
                  <tr key={d.date}>
                    <td className="whitespace-nowrap">{formatDay(d.date)}</td>
                    <td className="min-w-48">
                      {d.entries.map((e) => (
                        <span key={e.id} className="block tabular-nums">
                          {formatTime(e.startedAt)} to {e.endedAt ? formatTime(e.endedAt) : d.unfinished ? 'not recorded' : 'now'}
                          <span className="text-muted">, {label(e.mode).toLowerCase()}</span>
                        </span>
                      ))}
                      {d.unfinished ? <Badge tone="warn">You did not clock out</Badge> : null}
                      {d.holiday ? <span className="text-muted">{d.holiday}</span> : null}
                      {d.onLeave ? <Badge tone="primary">On leave</Badge> : null}
                    </td>
                    <td className="whitespace-nowrap tabular-nums">{d.minutes ? formatMinutes(d.minutes) : ''}</td>
                    <td className="whitespace-nowrap text-muted tabular-nums">{d.expectedMinutes ? formatMinutes(d.expectedMinutes) : ''}</td>
                    <td className="text-right whitespace-nowrap">
                      {d.correctionId ? (
                        <Link href={`/requests/${d.correctionId}`} aria-label={`Correction waiting for ${formatDate(d.date)}`} className="font-medium text-primary underline">
                          Correction waiting
                        </Link>
                      ) : d.date.slice(0, 10) >= shiftDay(today, -60) ? (
                        <Correct day={d} refresh={refresh} />
                      ) : null}
                    </td>
                  </tr>
                ))}
              </Table>
            ) : (
              <EmptyState title="Nothing in this month yet." />
            )
          }
        </QueryView>
      </Panel>
    </div>
  );
}

function Correct({ day: d, refresh }: { day: Day; refresh: () => Promise<unknown> }) {
  return (
    <FormDialog
      trigger="Correct"
      variant="ghost"
      label={`Correct ${formatDate(d.date)}`}
      title={`Correct ${formatDate(d.date)}`}
      description="Say when you worked that day. It replaces what is recorded once your approver agrees, and both are kept."
      submit="Send for approval"
      onSubmit={async ({ reason }, data) => {
        const [starts, ends, modes] = ['start', 'end', 'mode'].map((name) => data.getAll(name) as string[]) as [string[], string[], string[]];
        const entries = starts.map((start, i) => ({ startMinute: fromClock(start), endMinute: fromClock(ends[i]!), mode: modes[i] }));
        await api('/attendance/corrections', { method: 'POST', body: { date: d.date.slice(0, 10), entries, reason } });
        await refresh();
        toast('Sent for approval');
      }}
    >
      <Times day={d} />
      <Field label="Why?">
        <Textarea name="reason" required minLength={3} maxLength={1000} rows={2} />
      </Field>
    </FormDialog>
  );
}

const minuteOf = (iso: string) => fromClock(formatTime(iso));
interface TimeRow {
  key: number;
  start: string;
  end: string;
  mode: Mode;
}
function Times({ day: d }: { day: Day }) {
  const [rows, setRows] = useState((): TimeRow[] => {
    const known = d.entries.map((e, key): TimeRow => ({ key, start: toClock(minuteOf(e.startedAt)), end: e.endedAt ? toClock(minuteOf(e.endedAt)) : '', mode: e.mode === 'REMOTE' ? 'REMOTE' : 'ONSITE' }));
    return known.length ? known : [{ key: 0, start: '', end: '', mode: 'ONSITE' }];
  });
  const [next, setNext] = useState(rows.length);
  return (
    <fieldset className="grid gap-3">
      <legend className="mb-2 text-sm font-medium">Times you worked</legend>
      {rows.map((r, i) => (
        <div key={r.key} role="group" aria-label={`Time ${i + 1}`} className="flex flex-wrap items-end gap-3">
          <Field label="From">
            <Input type="time" name="start" required defaultValue={r.start} />
          </Field>
          <Field label="Until">
            <Input type="time" name="end" required defaultValue={r.end} />
          </Field>
          <Field label="Where">
            <Select name="mode" defaultValue={r.mode}>
              <option value="ONSITE">On site</option>
              <option value="REMOTE">Remote</option>
            </Select>
          </Field>
          <Button variant="ghost" size="icon" aria-label={`Remove time ${i + 1}`} onClick={() => setRows(rows.filter((x) => x !== r))}>
            <Trash2 aria-hidden />
          </Button>
        </div>
      ))}
      {rows.length ? null : <p className="text-muted">You did not work that day.</p>}
      {rows.length < 10 ? (
        <Button
          size="sm"
          variant="secondary"
          className="justify-self-start"
          onClick={() => {
            setRows([...rows, { key: next, start: '', end: '', mode: 'ONSITE' }]);
            setNext(next + 1);
          }}
        >
          <Plus aria-hidden /> Add a time
        </Button>
      ) : null}
    </fieldset>
  );
}

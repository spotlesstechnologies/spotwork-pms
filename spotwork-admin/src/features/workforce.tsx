'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Plus } from 'lucide-react';
import { useState } from 'react';
import { api, download, type Schemas } from '@/shared/lib/api';
import { companyToday, formatDay, fullName, plural, shiftDay } from '@/shared/lib/format';
import { saveFile } from '@/shared/lib/save-file';
import { useOrganisationFilter } from '@/shared/shell/app-shell';
import { EmptyState, QueryView } from '@/shared/ui/data';
import { ConfirmButton } from '@/shared/ui/dialog';
import { Checkbox, Field, Input, Select } from '@/shared/ui/form';
import { FormDialog, type FormValues } from '@/shared/ui/form-dialog';
import { PersonPicker } from '@/shared/ui/person-picker';
import { Badge, PageHeader, Panel } from '@/shared/ui/primitives';
import { toast } from '@/shared/ui/toast';
import { ViewSwitch } from '@/shared/work/timeline';
import { dayNames, days, formatMinutes, fromClock, toClock, WEEKDAYS } from '@/shared/work/work-time';
import { PeopleLeave, TeamAttendance, TeamTimesheets } from '@/shared/work/workforce';
import type { WorkforceView } from './workforce-views';

type Setup = Schemas['WorkforceSetupDto'];
type LeaveType = Schemas['LeaveTypeDto'];
type Schedule = Schemas['WorkScheduleDto'];
type Save = (path: string, method: 'POST' | 'PATCH' | 'DELETE', body: object | undefined, done: string) => Promise<void>;

const VIEWS: Record<WorkforceView, { name: string; href: string; about: string }> = {
  leave: { name: 'Leave', href: '/workforce', about: 'Days left for the people you look after.' },
  attendance: { name: 'Attendance', href: '/workforce?view=attendance', about: 'What people recorded themselves. A record of hours, never a score.' },
  timesheets: { name: 'Timesheets', href: '/workforce?view=timesheets', about: 'Hours by the week. Approved ones can be handed to payroll.' },
  setup: { name: 'Settings', href: '/workforce?view=setup', about: 'Kinds of leave, public holidays and hours of work, for every company of the group.' },
};

export function Workforce({ view }: { view: WorkforceView }) {
  const organisationId = useOrganisationFilter();
  return (
    <>
      <PageHeader title="Attendance & Leave" description={VIEWS[view].about} actions={<ViewSwitch views={Object.values(VIEWS)} current={VIEWS[view].name} />} />
      {view === 'leave' ? (
        <PeopleLeave organisationId={organisationId} action={(person, year) => <Adjust person={person} year={year} />} />
      ) : view === 'attendance' ? (
        <TeamAttendance
          organisationId={organisationId}
          actions={(day) => (
            <DownloadDays
              key={day}
              trigger="Export"
              title="Attendance, for a spreadsheet"
              description={`One line for each person and day, up to 62 days, for ${organisationId ? 'the company chosen' : 'everyone you look after'}. It says when someone was on leave, never which kind. The audit log keeps who took it.`}
              path="/attendance/export"
              query={organisationId ? { organisationId } : {}}
              name="attendance"
              labels={['From', 'Until']}
              from={`${day.slice(0, 8)}01`}
              to={day}
              max={companyToday()}
            />
          )}
        />
      ) : view === 'timesheets' ? (
        <TeamTimesheets organisationId={organisationId} actions={(monday) => (
            <DownloadDays
              key={monday}
              trigger="For payroll"
              title="Approved hours, for payroll"
              description="A file for a spreadsheet or a payroll system, with one line for each person and week. Only approved timesheets are in it, and the audit log keeps who took it."
              path="/timesheets/export"
              name="timesheets"
              labels={['Weeks beginning from', 'Until']}
              from={shiftDay(monday, -21)}
              to={shiftDay(monday, 6)}
            />
          )}
        />
      ) : (
        <SetupView />
      )}
    </>
  );
}

/** Kept with its reason, and read by the person it is about. */
function Adjust({ person: p, year }: { person: Schemas['PersonLeaveDto']; year: number }) {
  const queries = useQueryClient();
  const limited = p.balances.filter((b) => b.allowance !== null);
  if (!limited.length) return null;
  return (
    <FormDialog
      trigger="Add or take away"
      variant="ghost"
      label={`Add or take away days of ${fullName(p.person)}`}
      title={`Days of ${fullName(p.person)}, ${year}`}
      description="Such as days brought over from last year. It is kept in the audit log, and they see it with their own leave."
      submit="Save"
      onSubmit={async (v) => {
        await api('/leave/adjustments', { method: 'POST', body: { userId: p.person.id, typeId: v.typeId, year, days: Number(v.days), reason: v.reason } });
        await queries.invalidateQueries({ queryKey: ['leave'] });
        toast('Days changed');
      }}
    >
      <Field label="Kind of leave">
        <Select name="typeId">
          {limited.map((b) => (
            <option key={b.type.id} value={b.type.id}>
              {b.type.name}, {days(b.left ?? 0)} left
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Days" hint="Below zero to take days away.">
        <Input type="number" name="days" required min={-366} max={366} step={0.5} />
      </Field>
      <Field label="Reason">
        <Input name="reason" required minLength={3} maxLength={300} />
      </Field>
    </FormDialog>
  );
}

/** Asks for the first and last day, then hands over the file the API makes of them. */
function DownloadDays({ trigger, title, description, path, query, name, labels, from, to, max }: {
  trigger: string;
  title: string;
  description: string;
  path: string;
  query?: Record<string, string>;
  /** What the file is called, before its days. */
  name: string;
  labels: [from: string, to: string];
  from: string;
  to: string;
  max?: string;
}) {
  return (
    <FormDialog
      trigger={<><Download aria-hidden /> {trigger}</>}
      title={title}
      description={description}
      submit="Download"
      onSubmit={async (days) => {
        saveFile(await download(`${path}?${new URLSearchParams({ from: days.from!, to: days.to!, ...query })}`), `${name}-${days.from}-to-${days.to}.csv`);
        toast('Downloaded');
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={labels[0]}>
          <Input type="date" name="from" required max={max} defaultValue={from} />
        </Field>
        <Field label={labels[1]}>
          <Input type="date" name="to" required max={max} defaultValue={to} />
        </Field>
      </div>
    </FormDialog>
  );
}

function SetupView() {
  const queries = useQueryClient();
  const setup = useQuery({ queryKey: ['workforce', 'setup'], queryFn: () => api<Setup>('/workforce/setup') });
  const store = useMutation({ mutationFn: ({ path, method, body }: { path: string; method: 'POST' | 'PATCH' | 'DELETE'; body?: object }) => api<Setup>(`/workforce${path}`, { method, body }) });
  const save: Save = async (path, method, body, done) => {
    queries.setQueryData(['workforce', 'setup'], await store.mutateAsync({ path, method, body }));
    await queries.invalidateQueries({ queryKey: ['leave'] });
    toast(done);
  };
  return (
    <QueryView query={setup}>
      {(s) => (
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
          <LeaveTypes setup={s} save={save} />
          <Holidays setup={s} save={save} />
          <Schedules setup={s} save={save} />
        </div>
      )}
    </QueryView>
  );
}

const typeOf = (v: FormValues, data: FormData) => ({ name: v.name, paid: data.has('paid'), daysPerYear: v.daysPerYear ? Number(v.daysPerYear) : null });

function LeaveTypes({ setup: s, save }: { setup: Setup; save: Save }) {
  return (
    <Panel
      title="Kinds of leave"
      actions={
        s.canChange ? (
          <FormDialog trigger={<><Plus aria-hidden /> Add a kind</>} label="Add a kind of leave" title="Add a kind of leave" submit="Add" onSubmit={(v, data) => save('/leave-types', 'POST', typeOf(v, data), `${v.name} added`)}>
            <TypeFields />
          </FormDialog>
        ) : null
      }
    >
      {s.leaveTypes.length ? (
        <ul aria-label="Kinds of leave" className="divide-y divide-line">
          {s.leaveTypes.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
              <span>
                <span className="font-medium">{t.name}</span> {t.archived ? <Badge>Archived</Badge> : null}
                <span className="block text-sm text-muted">
                  {t.paid ? 'Paid' : 'Without pay'}, {t.daysPerYear === null ? 'no limit' : `${days(t.daysPerYear)} a year`}
                </span>
              </span>
              {s.canChange ? (
                <span className="flex gap-2">
                  <FormDialog trigger="Edit" label={`Edit ${t.name}`} title={`Edit ${t.name}`} submit="Save changes" onSubmit={(v, data) => save(`/leave-types/${t.id}`, 'PATCH', typeOf(v, data), 'Changes saved')}>
                    <TypeFields type={t} />
                  </FormDialog>
                  <ConfirmButton
                    trigger={t.archived ? 'Restore' : 'Archive'}
                    label={`${t.archived ? 'Restore' : 'Archive'} ${t.name}`}
                    title={`${t.archived ? 'Restore' : 'Archive'} ${t.name}?`}
                    description={t.archived ? 'Staff can ask for it again.' : 'Nobody can ask for it any more. Leave already asked for stays.'}
                    confirm={t.archived ? 'Restore' : 'Archive'}
                    tone="primary"
                    onConfirm={() => save(`/leave-types/${t.id}`, 'PATCH', { archived: !t.archived }, t.archived ? 'Restored' : 'Archived')}
                  />
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title="No kinds of leave yet.">Staff can ask for leave once there is one.</EmptyState>
      )}
    </Panel>
  );
}

const TypeFields = ({ type: t }: { type?: LeaveType }) => (
  <>
    <Field label="Name">
      <Input name="name" required minLength={2} maxLength={60} defaultValue={t?.name} />
    </Field>
    <Field label="Days a year" hint="Leave empty for no limit. In someone's first year they get their share of it.">
      <Input type="number" name="daysPerYear" min={0.5} max={366} step={0.5} defaultValue={t?.daysPerYear ?? undefined} />
    </Field>
    <Checkbox name="paid" label="Paid" defaultChecked={t?.paid ?? true} />
  </>
);

function Holidays({ setup: s, save }: { setup: Setup; save: Save }) {
  return (
    <Panel
      title="Public holidays"
      actions={
        s.canChange ? (
          <FormDialog trigger={<><Plus aria-hidden /> Add a holiday</>} title="Add a public holiday" description="No leave, hours or daily reports are expected on it." submit="Add" onSubmit={(v) => save('/holidays', 'POST', v, `${v.name} added`)}>
            <Field label="Day">
              <Input type="date" name="date" required defaultValue={companyToday()} />
            </Field>
            <Field label="Name">
              <Input name="name" required minLength={2} maxLength={120} />
            </Field>
          </FormDialog>
        ) : null
      }
    >
      {s.holidays.length ? (
        <ul aria-label="Public holidays" className="max-h-96 divide-y divide-line overflow-y-auto" tabIndex={0}>
          {s.holidays.map((h) => (
            <li key={h.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-2.5">
              <span>
                <span className="font-medium">{h.name}</span>
                <span className="block text-sm text-muted">
                  {formatDay(h.date)} {h.date.slice(0, 4)}
                </span>
              </span>
              {s.canChange ? (
                <ConfirmButton trigger="Remove" variant="ghost" label={`Remove ${h.name}, ${h.date.slice(0, 4)}`} title={`Remove ${h.name}?`} description="Leave already counted stays as it was." confirm="Remove" onConfirm={() => save(`/holidays/${h.id}`, 'DELETE', undefined, `${h.name} removed`)} />
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title="No public holidays yet." />
      )}
    </Panel>
  );
}

const scheduleOf = (v: FormValues, data: FormData) => ({
  name: v.name,
  days: data.getAll('days').map(Number),
  startMinute: fromClock(v.start!),
  endMinute: fromClock(v.end!),
  breakMinutes: Number(v.break),
  isDefault: data.has('isDefault'),
});

function Schedules({ setup: s, save }: { setup: Setup; save: Save }) {
  return (
    <Panel
      title="Hours of work"
      className="lg:col-span-2"
      actions={
        s.canChange ? (
          <div className="flex flex-wrap gap-2">
            <FormDialog trigger="Give someone other hours" title="Give someone other hours" submit="Save" onSubmit={(v) => save('/schedules/assign', 'POST', { userId: v.userId, scheduleId: v.scheduleId || null }, 'Hours changed')}>
              <PersonPicker name="userId" label="Who?" required />
              <Field label="Hours">
                <Select name="scheduleId">
                  <option value="">The usual ones</option>
                  {s.schedules.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
                </Select>
              </Field>
            </FormDialog>
            <FormDialog trigger={<><Plus aria-hidden /> Add hours</>} title="Add hours of work" submit="Add" onSubmit={(v, data) => save('/schedules', 'POST', scheduleOf(v, data), `${v.name} added`)}>
              <ScheduleFields />
            </FormDialog>
          </div>
        ) : null
      }
    >
      {s.schedules.length ? (
        <ul aria-label="Hours of work" className="divide-y divide-line">
          {s.schedules.map((x) => (
            <li key={x.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
              <span>
                <span className="font-medium">{x.name}</span> {x.isDefault ? <Badge tone="primary">Usual</Badge> : null}
                <span className="block text-sm text-muted">
                  {dayNames(x.days)}, {toClock(x.startMinute)} to {toClock(x.endMinute)}, {formatMinutes(x.endMinute - x.startMinute - x.breakMinutes)} a day
                </span>
              </span>
              <span className="flex items-center gap-3">
                <span className="text-sm text-muted">{x.isDefault ? 'Everyone without their own' : plural(x.people, 'person', 'people')}</span>
                {s.canChange ? (
                  <FormDialog trigger="Edit" label={`Edit ${x.name}`} title={`Edit ${x.name}`} submit="Save changes" onSubmit={(v, data) => save(`/schedules/${x.id}`, 'PATCH', scheduleOf(v, data), 'Changes saved')}>
                    <ScheduleFields schedule={x} />
                  </FormDialog>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title="No hours of work yet.">Until there are, Monday to Friday count as working days.</EmptyState>
      )}
    </Panel>
  );
}

function ScheduleFields({ schedule: s }: { schedule?: Schedule }) {
  const [chosen, setChosen] = useState(s?.days ?? [1, 2, 3, 4, 5]);
  return (
    <>
      <Field label="Name">
        <Input name="name" required minLength={2} maxLength={60} defaultValue={s?.name} />
      </Field>
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Days</legend>
        <div className="grid grid-cols-2 gap-x-4 sm:grid-cols-4">
          {[1, 2, 3, 4, 5, 6, 0].map((d) => (
            <Checkbox
              key={d}
              name="days"
              value={d}
              label={WEEKDAYS[d]}
              checked={chosen.includes(d)}
              // At least one stays.
              onChange={(e) => setChosen(e.target.checked ? [...chosen, d] : chosen.length > 1 ? chosen.filter((x) => x !== d) : chosen)}
            />
          ))}
        </div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Starts">
          <Input type="time" name="start" required defaultValue={toClock(s?.startMinute ?? 480)} />
        </Field>
        <Field label="Ends">
          <Input type="time" name="end" required defaultValue={toClock(s?.endMinute ?? 1020)} />
        </Field>
        <Field label="Break" hint="In minutes">
          <Input type="number" name="break" required min={0} max={240} defaultValue={s?.breakMinutes ?? 60} />
        </Field>
      </div>
      <Checkbox name="isDefault" label="The usual hours" hint="For everyone who has none of their own." defaultChecked={s?.isDefault} />
    </>
  );
}

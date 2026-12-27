'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { api, type Schemas } from '@/shared/lib/api';
import { companyToday, formatDate, formatDay, fullName } from '@/shared/lib/format';
import { useMe } from '@/shared/lib/session';
import { QueryView } from '@/shared/ui/data';
import { ConfirmButton } from '@/shared/ui/dialog';
import { Field, Input, Select } from '@/shared/ui/form';
import { FormDialog } from '@/shared/ui/form-dialog';
import { Notice, Panel } from '@/shared/ui/primitives';
import { toast } from '@/shared/ui/toast';
import { TaskLink } from '@/shared/work/task-list';
import { formatMinutes, weekOf } from '@/shared/work/work-time';
import { SheetBadge, Steps } from '@/shared/work/workforce';

type Sheet = Schemas['TimesheetDto'];
type Entry = Schemas['TimeEntryDto'];

/** One's own week, or that of someone the reader looks after, which only shows. */
export function Timesheet({ personId, day: shown }: { personId?: string; day?: string }) {
  const queries = useQueryClient();
  const today = companyToday();
  const [day, setDay] = useState(shown ?? today);
  const date = weekOf(day);
  const sheet = useQuery({
    queryKey: ['timesheets', 'week', { date, personId }],
    queryFn: () => api<Sheet>('/timesheets/week', { query: { date, userId: personId } }),
  });
  const change = async (work: Promise<Sheet>, done: string) => {
    await work;
    await Promise.all([queries.invalidateQueries({ queryKey: ['timesheets'] }), queries.invalidateQueries({ queryKey: ['requests'] })]);
    toast(done);
  };
  return (
    <>
      {personId ? (
        <p className="mb-4 text-sm">
          <Link href="/attendance?view=sheets" className="font-medium text-primary underline">
            All their timesheets
          </Link>
        </p>
      ) : null}
      <Panel title={`Week of ${formatDate(date)}`} actions={<Steps day={day} by={7} onDay={setDay} />}>
        <QueryView query={sheet} rows={7}>
          {(s) => (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
                <p className="flex flex-wrap items-center gap-3">
                  {personId && s.person ? <span className="font-semibold">{fullName(s.person)}</span> : null}
                  <span>
                    <strong className="text-lg tabular-nums">{formatMinutes(s.minutes)}</strong> <span className="text-muted">of {formatMinutes(s.expectedMinutes)} planned</span>
                  </span>
                  <SheetBadge state={s.state} />
                  {s.requestId ? (
                    <Link href={`/requests/${s.requestId}`} className="font-medium text-primary underline">
                      Open the request
                    </Link>
                  ) : null}
                </p>
                {s.canEdit && s.entries.length ? (
                  <ConfirmButton
                    trigger={s.state === 'CHANGES' ? 'Send again' : 'Send for approval'}
                    tone="primary"
                    title="Send this week?"
                    description={`${formatMinutes(s.minutes)} in all. You cannot change it while it waits, unless you withdraw it.`}
                    confirm="Send"
                    onConfirm={() => change(api<Sheet>('/timesheets/send', { method: 'POST', body: { weekStart: s.weekStart.slice(0, 10) } }), 'Timesheet sent')}
                  />
                ) : null}
              </div>
              {s.state === 'CHANGES' && !personId ? (
                <div className="px-5 pt-4">
                  <Notice tone="warn">Changes were asked for. Open the request to see which, then send the week again.</Notice>
                </div>
              ) : null}
              <ul aria-label="Days" className="divide-y divide-line">
                {s.days.map((d) => {
                  const entries = s.entries.filter((e) => e.date === d.date);
                  const name = formatDay(d.date);
                  return (
                    <li key={d.date} className="grid gap-2 px-5 py-4 sm:grid-cols-[11rem_minmax(0,1fr)_auto] sm:gap-4">
                      <div>
                        <h3 className="font-semibold">{name}</h3>
                        <p className="text-sm text-muted">
                          {d.holiday ?? (d.onLeave ? 'On leave' : d.expectedMinutes ? `${formatMinutes(d.expectedMinutes)} planned` : 'Not a working day')}
                          {d.clockedMinutes ? <span className="block">{formatMinutes(d.clockedMinutes)} clocked</span> : null}
                        </p>
                      </div>
                      <ul aria-label={`Time on ${name}`} className="grid min-w-0 content-start gap-2">
                        {entries.map((e) => (
                          <EntryView key={e.id} entry={e} canEdit={s.canEdit} change={change} />
                        ))}
                      </ul>
                      <div className="flex items-start gap-3 sm:justify-end">
                        <span className="py-1 font-semibold whitespace-nowrap tabular-nums">{d.minutes ? formatMinutes(d.minutes) : ''}</span>
                        {s.canEdit && d.date.slice(0, 10) <= today ? (
                          <FormDialog
                            trigger={<><Plus aria-hidden /> Add time</>}
                            label={`Add time on ${name}`}
                            title={`Add time on ${name}`}
                            submit="Add time"
                            onSubmit={(v) => change(api<Sheet>('/timesheets/entries', { method: 'POST', body: { date: d.date.slice(0, 10), taskId: v.taskId || null, note: v.note, minutes: toMinutes(v.hours!) } }), 'Time added')}
                          >
                            <TaskPicker />
                            <TimeFields left={d.clockedMinutes > d.minutes ? d.clockedMinutes - d.minutes : undefined} />
                          </FormDialog>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </QueryView>
      </Panel>
    </>
  );
}

const toMinutes = (hours: string) => Math.round(Number(hours) * 60);

function EntryView({ entry: e, canEdit, change }: { entry: Entry; canEdit: boolean; change: (work: Promise<Sheet>, done: string) => Promise<void> }) {
  const what = e.task ? `${e.task.ref} ${e.task.title}` : e.note;
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <span className="min-w-0 flex-1 basis-48">
        {e.task ? (
          <TaskLink taskRef={e.task.ref} className="font-medium text-primary underline-offset-2 hover:underline">
            {what}
          </TaskLink>
        ) : null}
        {e.note ? <span className={e.task ? 'block text-sm break-words text-muted' : 'break-words'}>{e.note}</span> : null}
        {!e.task && !e.note ? <span className="text-muted">A task you cannot open</span> : null}
      </span>
      <span className="whitespace-nowrap tabular-nums">{formatMinutes(e.minutes)}</span>
      {canEdit ? (
        <span className="flex gap-1">
          <FormDialog
            trigger="Edit"
            variant="ghost"
            label={`Edit ${what}`}
            title="Edit time"
            description={what}
            submit="Save changes"
            onSubmit={(v) => change(api<Sheet>(`/timesheets/entries/${e.id}`, { method: 'PATCH', body: { note: v.note, minutes: toMinutes(v.hours!) } }), 'Changes saved')}
          >
            <TimeFields entry={e} />
          </FormDialog>
          <ConfirmButton
            trigger="Remove"
            variant="ghost"
            label={`Remove ${what}`}
            title="Remove this time?"
            description={`${what}, ${formatMinutes(e.minutes)}`}
            confirm="Remove"
            onConfirm={() => change(api<Sheet>(`/timesheets/entries/${e.id}`, { method: 'DELETE' }), 'Time removed')}
          />
        </span>
      ) : null}
    </li>
  );
}

function TaskPicker() {
  const me = useMe();
  // Finished ones too: the time was often spent on what is done by now.
  const tasks = useQuery({
    queryKey: ['tasks', 'time', me.id],
    queryFn: () => api<Schemas['TaskPageDto']>('/tasks', { query: { assigneeId: me.id, pageSize: 100 } }),
  });
  return (
    <Field label="Task" hint="Tasks given to you. For anything else, say what it was.">
      <Select name="taskId" defaultValue="">
        <option value="">Other work</option>
        {tasks.data?.items.map((t) => (
          <option key={t.id} value={t.id}>
            {t.ref} {t.title}
          </option>
        ))}
      </Select>
    </Field>
  );
}

function TimeFields({ entry: e, left }: { entry?: Entry; left?: number }) {
  return (
    <>
      <Field label="What did you do?" hint={e?.task ? 'Optional' : 'Needed when no task is chosen.'}>
        <Input name="note" maxLength={300} defaultValue={e?.note} />
      </Field>
      <Field label="Hours" hint={left ? `Half an hour is 0.5. You clocked ${formatMinutes(left)} more than is written here.` : 'Half an hour is 0.5.'}>
        <Input type="number" name="hours" required min={0.1} max={24} step="any" defaultValue={e ? Number((e.minutes / 60).toFixed(2)) : undefined} />
      </Field>
    </>
  );
}

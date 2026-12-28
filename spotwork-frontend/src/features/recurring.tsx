'use client';

import { useQuery } from '@tanstack/react-query';
import { Plus, Repeat } from 'lucide-react';
import { useState } from 'react';
import { api, type Schemas } from '@/shared/lib/api';
import { companyToday, formatDate, fullName, label, plural } from '@/shared/lib/format';
import { EmptyState, QueryView } from '@/shared/ui/data';
import { ConfirmButton } from '@/shared/ui/dialog';
import { Checkbox, Field, Input, Select, Textarea } from '@/shared/ui/form';
import { FormDialog, type FormValues } from '@/shared/ui/form-dialog';
import { Badge, Button, Panel } from '@/shared/ui/primitives';
import { toast } from '@/shared/ui/toast';
import { describeRepeat } from '@/shared/work/repeat';
import { useRefreshWork } from '@/shared/work/task-form';

type Project = Schemas['ProjectDto'];
type Rule = Schemas['RecurringTaskDto'];

const toBody = (v: FormValues, data: FormData) => ({
  title: v.title,
  description: v.description,
  priority: v.priority,
  frequency: v.frequency,
  every: Number(v.every ?? 1),
  startDate: v.startDate,
  endDate: v.endDate || null,
  dueInDays: v.dueInDays ? Number(v.dueInDays) : null,
  assigneeIds: data.getAll('assigneeIds'),
});

export function RecurringPanel({ project: p }: { project: Project }) {
  const refresh = useRefreshWork();
  const manage = p.canManage && !p.archived;
  const path = `/projects/${p.id}/recurring-tasks`;
  const rules = useQuery({ queryKey: ['recurring', p.id], queryFn: () => api<Schemas['RecurringTaskListDto']>(path) });
  const save = async (to: string, method: 'POST' | 'PATCH' | 'DELETE', body: object | undefined, done: string) => {
    await api(path + to, { method, body });
    await refresh();
    toast(done);
  };
  return (
    <Panel
      title="Repeating tasks"
      actions={
        manage ? (
          <FormDialog
            trigger={<><Plus aria-hidden /> Add repeating task</>}
            title="Add a repeating task"
            description="SpotWork adds a new task to this project each time the day comes round."
            submit="Add repeating task"
            onSubmit={(v, data) => save('', 'POST', toBody(v, data), 'Repeating task added')}
          >
            <RuleFields project={p} />
          </FormDialog>
        ) : null
      }
    >
      <QueryView query={rules} rows={2}>
        {({ items }) =>
          items.length ? (
            <ul aria-label="Repeating tasks" className="divide-y divide-line">
              {items.map((r) => (
                <li key={r.id} className="flex flex-wrap items-start justify-between gap-3 px-5 py-3.5">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 font-medium">
                      <Repeat aria-hidden className="size-4 shrink-0 text-muted" />
                      <span className="min-w-0 break-words">{r.title}</span>
                      {r.paused ? <Badge tone="warn">Paused</Badge> : null}
                    </p>
                    <p className="text-sm text-muted">
                      {describeRepeat(r)}
                      {r.paused ? '' : r.nextDate ? `. Next on ${formatDate(r.nextDate)}` : '. Ended'}
                      {r.endDate && r.nextDate ? `, until ${formatDate(r.endDate)}` : ''}
                    </p>
                    <p className="text-sm text-muted">
                      {r.assignees.length ? r.assignees.map(fullName).join(', ') : 'Assigned to nobody'}
                      {r.dueInDays === null ? '' : r.dueInDays === 0 ? ', due the same day' : `, due after ${plural(r.dueInDays, 'day')}`}
                    </p>
                  </div>
                  {manage ? (
                    <div className="flex flex-wrap gap-2">
                      <Pause rule={r} save={save} />
                      <FormDialog
                        trigger="Edit"
                        label={`Edit repeating task ${r.title}`}
                        title={`Edit ${r.title}`}
                        description="Tasks it has already added do not change."
                        submit="Save changes"
                        onSubmit={(v, data) => save(`/${r.id}`, 'PATCH', toBody(v, data), 'Repeating task saved')}
                      >
                        <RuleFields project={p} rule={r} />
                      </FormDialog>
                      <ConfirmButton
                        variant="ghost"
                        trigger="Delete"
                        label={`Delete repeating task ${r.title}`}
                        title={`Stop repeating ${r.title}?`}
                        description="Tasks it has already added stay in the project."
                        confirm="Delete repeating task"
                        onConfirm={() => save(`/${r.id}`, 'DELETE', undefined, 'Repeating task deleted')}
                      />
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="Nothing repeats.">Use this for work that comes round again, such as a weekly check.</EmptyState>
          )
        }
      </QueryView>
    </Panel>
  );
}

function Pause({ rule: r, save }: { rule: Rule; save: (to: string, method: 'PATCH', body: object, done: string) => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const turn = async () => {
    setBusy(true);
    try {
      await save(`/${r.id}`, 'PATCH', { paused: !r.paused }, r.paused ? 'Repeating again' : 'Paused');
    } catch (error) {
      toast(error instanceof Error ? error.message : 'That did not work. Try again.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button size="sm" variant="secondary" busy={busy} aria-label={`${r.paused ? 'Resume' : 'Pause'} ${r.title}`} onClick={() => void turn()}>
      {r.paused ? 'Resume' : 'Pause'}
    </Button>
  );
}

function RuleFields({ project, rule: r }: { project: Project; rule?: Rule }) {
  const [frequency, setFrequency] = useState<Rule['frequency']>(r?.frequency ?? 'WEEKLY');
  const started = r?.startDate.slice(0, 10);
  const today = companyToday();
  return (
    <>
      <Field label="Title">
        <Input name="title" required minLength={2} maxLength={200} defaultValue={r?.title} />
      </Field>
      <Field label="Description">
        <Textarea name="description" maxLength={20000} rows={3} defaultValue={r?.description} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Repeats">
          <Select name="frequency" value={frequency} onChange={(e) => setFrequency(e.target.value as Rule['frequency'])}>
            <option value="DAILY">Daily</option>
            <option value="WEEKDAYS">Every weekday</option>
            <option value="WEEKLY">Weekly</option>
            <option value="MONTHLY">Monthly</option>
          </Select>
        </Field>
        {frequency === 'WEEKDAYS' ? null : (
          <Field label={`How many ${{ DAILY: 'days', WEEKLY: 'weeks', MONTHLY: 'months' }[frequency]} apart?`}>
            <Input type="number" name="every" min={1} max={12} required defaultValue={r?.every ?? 1} />
          </Field>
        )}
        <Field label="First day">
          <Input type="date" name="startDate" required min={started && started < today ? started : today} defaultValue={started ?? today} />
        </Field>
        <Field label="Last day" hint="Leave empty to go on until you stop it">
          <Input type="date" name="endDate" defaultValue={r?.endDate?.slice(0, 10)} />
        </Field>
        <Field label="Due after how many days?" hint="0 is the same day. Leave empty for no due date.">
          <Input type="number" name="dueInDays" min={0} max={365} defaultValue={r?.dueInDays ?? undefined} />
        </Field>
        <Field label="Priority">
          <Select name="priority" defaultValue={r?.priority ?? 'MEDIUM'}>
            {(['LOW', 'MEDIUM', 'HIGH', 'URGENT'] as const).map((v) => (
              <option key={v} value={v}>
                {label(v)}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <fieldset className="grid gap-1.5">
        <legend className="mb-1.5 text-sm font-medium">Assigned to</legend>
        <div className="grid max-h-48 overflow-y-auto rounded-md border border-line px-3 py-2 sm:grid-cols-2">
          {project.members
            .filter((m) => m.role !== 'VIEWER')
            .map((m) => (
              <Checkbox key={m.id} name="assigneeIds" value={m.id} label={fullName(m)} defaultChecked={r?.assignees.some((a) => a.id === m.id)} />
            ))}
        </div>
      </fieldset>
    </>
  );
}

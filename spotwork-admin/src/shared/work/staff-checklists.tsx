'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api, type Schemas } from '../lib/api';
import { companyToday, formatDate, fullName, plural } from '../lib/format';
import { NavCount } from '../shell/nav-count';
import { EmptyState, QueryView } from '../ui/data';
import { Checkbox, Field, Textarea } from '../ui/form';
import { FormDialog } from '../ui/form-dialog';
import { PersonPicker } from '../ui/person-picker';
import { Badge, Notice, Panel } from '../ui/primitives';
import { toast } from '../ui/toast';

type Step = Schemas['StaffStepDto'];
type Kind = Schemas['StaffChecklistKind'];
type Result = Schemas['HandoverResultDto'];

export const KINDS: Record<Kind, { name: string; day: string }> = {
  JOINING: { name: 'Joining', day: 'First day' },
  LEAVING: { name: 'Leaving', day: 'Last day' },
};

export const useRefreshChecklists = () => {
  const queries = useQueryClient();
  return () => queries.invalidateQueries({ queryKey: ['staff-checklists'] });
};
const useMine = () => useQuery({ queryKey: ['staff-checklists', 'mine'], queryFn: () => api<Schemas['MyStaffStepsDto']>('/staff-checklists/mine'), staleTime: 30_000 });

/** How many of someone's own steps are open, for the menu. */
export function StaffStepsBadge({ collapsed }: { collapsed: boolean }) {
  return <NavCount n={useMine().data?.items.filter((s) => !s.doneAt).length ?? 0} of="open" collapsed={collapsed} />;
}

export function DueBadge({ step }: { step: Pick<Step, 'doneAt' | 'dueDate'> }) {
  if (step.doneAt) return <Badge tone="good">Done {formatDate(step.doneAt)}</Badge>;
  const day = step.dueDate.slice(0, 10);
  const today = companyToday();
  return <Badge tone={day < today ? 'bad' : day === today ? 'warn' : 'neutral'}>{day < today ? `Late, ${formatDate(step.dueDate)}` : day === today ? 'Today' : formatDate(step.dueDate)}</Badge>;
}

/** Ticks a step. A note says more to those who look after the checklist. */
export function StepTick({ step }: { step: Step }) {
  const refresh = useRefreshChecklists();
  // Shown at once, until the server's answer is on the screen.
  const [wanted, setWanted] = useState<boolean | null>(null);
  const tick = useMutation({
    mutationFn: (done: boolean) => api(`/staff-checklists/steps/${step.id}`, { method: 'PATCH', body: { done } }),
    onError: (e) => toast(e.message),
    onSettled: async () => {
      await refresh();
      setWanted(null);
    },
  });
  return (
    <label className="grid size-8 shrink-0 cursor-pointer place-items-center">
      <span className="sr-only">Done: {step.title}</span>
      <input type="checkbox" className="size-5 cursor-pointer accent-primary" checked={wanted ?? Boolean(step.doneAt)} aria-busy={wanted !== null} onChange={(e) => { if (wanted !== null) return; setWanted(e.target.checked); tick.mutate(e.target.checked); }} />
    </label>
  );
}

export function StepNote({ step }: { step: Step }) {
  const refresh = useRefreshChecklists();
  return (
    <FormDialog
      trigger={step.note ? 'Change note' : 'Add note'}
      variant="ghost"
      label={`${step.note ? 'Change' : 'Add'} note: ${step.title}`}
      title={step.title}
      description="Read by whoever does this step, and by those who look after the checklist."
      submit="Save"
      onSubmit={async ({ note = '' }) => {
        await api(`/staff-checklists/steps/${step.id}`, { method: 'PATCH', body: { note } });
        await refresh();
      }}
    >
      <Field label="Note">
        <Textarea name="note" rows={3} maxLength={500} defaultValue={step.note} />
      </Field>
    </FormDialog>
  );
}

/** What someone has to do for people who join or leave, themselves included. */
export function MySteps({ quiet }: { quiet?: boolean }) {
  const mine = useMine();
  if (quiet && !mine.data?.total && !mine.data?.leaving.length) return null;
  return (
    <div className="grid grid-cols-1 gap-5">
      <Panel title="Your steps">
        <QueryView query={mine} rows={3}>
          {({ items }) =>
            items.length ? (
              <ul aria-label="Your steps" className="divide-y divide-line">
                {items.map((s) => (
                  <li key={s.id} className="flex flex-wrap items-start gap-x-3 gap-y-2 px-5 py-3">
                    <StepTick step={s} />
                    <div className="min-w-0 flex-1 basis-48 pt-1">
                      <p className="font-medium">{s.title}</p>
                      <p className="text-sm text-muted">
                        {s.about ? `For ${fullName(s.about)}` : 'For you'}. {KINDS[s.kind].day}: {formatDate(s.day)}
                      </p>
                      {s.detail ? <p className="mt-1 text-sm">{s.detail}</p> : null}
                      {s.note ? <p className="mt-1 text-sm whitespace-pre-line text-muted">Note: {s.note}</p> : null}
                    </div>
                    <span className="flex items-center gap-2 pt-1">
                      <DueBadge step={s} />
                      <StepNote step={s} />
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title="There is nothing for you to do.">Steps appear here when you, or someone you work with, joins or leaves.</EmptyState>
            )
          }
        </QueryView>
      </Panel>
      {mine.data?.leaving.map((l) => <Handover key={l.checklistId} id={l.checklistId} />)}
    </div>
  );
}

/** What someone leaves behind, and passing it on. Used by HR and by their line manager. */
export function Handover({ id }: { id: string }) {
  const queries = useQueryClient();
  const [result, setResult] = useState<Result | null>(null);
  const query = useQuery({ queryKey: ['staff-checklists', id, 'handover'], queryFn: () => api<Schemas['HandoverDto']>(`/staff-checklists/${id}/handover`) });
  const name = query.data?.person ? fullName(query.data.person) : 'this person';
  const data = query.data;
  const movable = data && (data.reports.length || data.projects.length || data.openTasks);
  return (
    <Panel
      title={`What ${name} leaves behind`}
      note={data ? `Last day ${formatDate(data.day)}` : undefined}
      actions={
        movable ? (
          <FormDialog
            trigger="Hand over"
            label={`Hand over what ${name} leaves behind`}
            title="Hand over"
            description="The new person becomes a member of the projects. You can do this more than once, for different people."
            submit="Hand over"
            onSubmit={async ({ toId }, form) => {
              const chosen = (what: string) => form.get(what) === 'on';
              setResult(
                await api<Result>(`/staff-checklists/${id}/handover`, {
                  method: 'POST',
                  body: { toId, reports: chosen('reports'), projects: chosen('projects'), tasks: chosen('tasks') },
                }),
              );
              await queries.invalidateQueries();
            }}
          >
            <PersonPicker name="toId" label="To whom?" required />
            {data.reports.length ? <Checkbox name="reports" defaultChecked label={`${plural(data.reports.length, 'person', 'people')} who report to them`} /> : null}
            {data.projects.length ? <Checkbox name="projects" defaultChecked label={`${plural(data.projects.length, 'project')} they own`} /> : null}
            {data.openTasks ? <Checkbox name="tasks" defaultChecked label={plural(data.openTasks, 'open task')} /> : null}
          </FormDialog>
        ) : null
      }
    >
      {result ? (
        <div className="px-5 pt-4">
          <Notice tone={result.left.length ? 'warn' : 'good'} role="status">
            <p>
              Handed over: {plural(result.reports, 'person', 'people')}, {plural(result.projects, 'project')} and {plural(result.tasks, 'task')}.
            </p>
            {result.left.length ? (
              <ul aria-label="Not handed over" className="mt-2 list-disc pl-5">
                {result.left.map((l, i) => (
                  <li key={i}>
                    {l.what}: {l.reason}
                  </li>
                ))}
              </ul>
            ) : null}
          </Notice>
        </div>
      ) : null}
      <QueryView query={query} rows={3}>
        {(d) => {
          const hidden = [d.hiddenReports ? plural(d.hiddenReports, 'person', 'people') : '', d.hiddenProjects ? plural(d.hiddenProjects, 'project') : '', d.hiddenTasks ? plural(d.hiddenTasks, 'task') : ''].filter(Boolean);
          const lines: [string, string][] = [
            ['People who report to them', d.reports.map(fullName).join(', ')],
            ['Projects they own', d.projects.map((p) => p.name).join(', ')],
            ['Open tasks', d.openTasks ? String(d.openTasks) : ''],
            ['Equipment to give back', d.equipment.map((e) => `${e.name} (${e.tag})`).join(', ')],
            ['Requests waiting for their decision', d.requests ? `${d.requests}. Whoever looks after requests can pass them on.` : ''],
            ['Automations that run with their rights', d.automations ? `${d.automations}. A manager of the project takes over by switching each off and on again.` : ''],
          ];
          const shown = lines.filter(([, value]) => value);
          return shown.length || hidden.length ? (
            <div className="grid gap-4 p-5">
              {shown.length ? (
                <dl className="grid gap-3">
                  {shown.map(([term, value]) => (
                    <div key={term}>
                      <dt className="text-sm text-muted">{term}</dt>
                      <dd className="font-medium">{value}</dd>
                    </div>
                  ))}
                </dl>
              ) : null}
              {hidden.length ? <p className="text-sm text-muted">Also {hidden.join(', ')} that you cannot open. Ask their line manager, or someone who manages those projects, to hand them over.</p> : null}
            </div>
          ) : (
            <EmptyState title="Nothing is left to hand over." />
          );
        }}
      </QueryView>
    </Panel>
  );
}

'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bookmark, X } from 'lucide-react';
import { useState } from 'react';
import { api, type Schemas } from '@/shared/lib/api';
import { cn } from '@/shared/lib/cn';
import { fullName, label, plural } from '@/shared/lib/format';
import { ConfirmButton } from '@/shared/ui/dialog';
import { Checkbox, Field, Input, Select } from '@/shared/ui/form';
import { FormDialog, type FormValues } from '@/shared/ui/form-dialog';
import { Button, Notice } from '@/shared/ui/primitives';
import { toast } from '@/shared/ui/toast';
import type { ViewSettings } from '@/shared/work/task-list';
import { useProject } from '@/shared/work/use-project';
import { useRefreshWork } from '@/shared/work/task-form';

type Card = Schemas['TaskCardDto'];
type Result = Schemas['BulkResultDto'];

/** Only what was chosen. "none" clears a field, and an empty value leaves it alone. */
export function bulkBody(v: FormValues): Partial<Schemas['BulkTasksDto']> {
  const clear = (value: string) => (value === 'none' ? null : value);
  return {
    ...(v.statusId ? { statusId: v.statusId } : {}),
    ...(v.priority ? { priority: v.priority as Card['priority'] } : {}),
    ...(v.assigneeId ? { assigneeIds: v.assigneeId === 'none' ? [] : [v.assigneeId] } : {}),
    ...(v.noDueDate ? { dueDate: null } : v.dueDate ? { dueDate: v.dueDate } : {}),
    ...(v.milestoneId ? { milestoneId: clear(v.milestoneId) } : {}),
    ...(v.sprintId ? { sprintId: clear(v.sprintId) } : {}),
    ...(v.addLabelId ? { addLabelId: v.addLabelId } : {}),
  };
}

export function BulkBar({ tasks, choose }: { tasks: Card[]; choose: (ids: Set<string>) => void }) {
  const refresh = useRefreshWork();
  const [left, setLeft] = useState<Result['left']>([]);
  const projects = new Set(tasks.map((t) => t.project.id));
  const [only] = projects;
  if (!tasks.length) return null;
  return (
    <div role="region" aria-label="Chosen tasks" className="grid gap-3 border-b border-line bg-primary-soft px-4 py-2.5">
      <div className="flex flex-wrap items-center gap-2.5">
        <p role="status" className="mr-auto text-sm font-semibold">
          {plural(tasks.length, 'task')} chosen
        </p>
        <FormDialog
          trigger="Change them"
          variant="secondary"
          title={`Change ${plural(tasks.length, 'task')}`}
          description="Only what you choose here changes. The rest of each task stays as it is."
          submit="Change tasks"
          onSubmit={async (values) => {
            const body = bulkBody(values);
            if (!Object.keys(body).length) throw new Error('Choose what to change.');
            const result = await api<Result>('/tasks/bulk', { method: 'POST', body: { ...body, ids: tasks.map((t) => t.id) } });
            await refresh();
            toast(`${plural(result.changed, 'task')} changed`);
            setLeft(result.left);
            // The ones that were refused stay ticked.
            choose(new Set(tasks.filter((t) => result.left.some((l) => l.ref === t.ref)).map((t) => t.id)));
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Priority">
              <Select name="priority">
                <option value="">No change</option>
                {(['LOW', 'MEDIUM', 'HIGH', 'URGENT'] as const).map((v) => (
                  <option key={v} value={v}>
                    {label(v)}
                  </option>
                ))}
              </Select>
            </Field>
            <div>
              <Field label="Due">
                <Input type="date" name="dueDate" />
              </Field>
              <Checkbox name="noDueDate" label="Remove the due date" />
            </div>
            {projects.size === 1 ? <OfProject id={only!} /> : null}
          </div>
          {projects.size === 1 ? null : <p className="text-sm text-muted">These tasks belong to {projects.size} projects. Choose tasks of one project to change their status, people, sprint, milestone or labels.</p>}
        </FormDialog>
        <Button variant="ghost" size="sm" onClick={() => choose(new Set())}>
          <X aria-hidden /> Clear
        </Button>
      </div>
      {left.length ? (
        <Notice tone="warn" role="alert">
          <p className="font-medium">{plural(left.length, 'task')} stayed as {left.length === 1 ? 'it was' : 'they were'}:</p>
          <ul className="mt-1 list-disc pl-5">
            {left.map((l, i) => (
              <li key={i}>
                {l.ref ? `${l.ref}: ` : ''}
                {l.reason}
              </li>
            ))}
          </ul>
        </Notice>
      ) : null}
    </div>
  );
}

function OfProject({ id }: { id: string }) {
  const p = useProject(id).data;
  if (!p) return null;
  const lists: [name: string, field: string, options: { id: string; name: string }[], none?: string][] = [
    ['Status', 'statusId', p.statuses],
    ['Assigned to', 'assigneeId', p.canManage ? p.members.filter((m) => m.role !== 'VIEWER').map((m) => ({ id: m.id, name: fullName(m) })) : [], 'Nobody'],
    ['Sprint', 'sprintId', p.sprints.filter((s) => s.state !== 'COMPLETED'), 'None, in the backlog'],
    ['Milestone', 'milestoneId', p.milestones.filter((m) => !m.completedAt), 'None'],
    ['Add a label', 'addLabelId', p.labels],
  ];
  return lists.map(([name, field, options, none]) =>
    options.length ? (
      <Field key={field} label={name}>
        <Select name={field}>
          <option value="">No change</option>
          {none ? <option value="none">{none}</option> : null}
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </Select>
      </Field>
    ) : null,
  );
}

const same = (a: ViewSettings, b: ViewSettings) => {
  const plain = (s: ViewSettings) => JSON.stringify(Object.entries(s).filter(([k, v]) => v && k !== 'list').sort(([x], [y]) => x.localeCompare(y)));
  return plain(a) === plain(b);
};

/** A person's own names for what they often look for in this list. */
export function SavedViews({ projectId = null, list, settings, apply }: {
  projectId?: string | null;
  list?: ViewSettings['list'];
  settings: ViewSettings;
  apply: (settings: ViewSettings) => void;
}) {
  const queries = useQueryClient();
  const refresh = () => queries.invalidateQueries({ queryKey: ['task-views'] });
  const all = useQuery({ queryKey: ['task-views'], queryFn: () => api<Schemas['SavedViewListDto']>('/tasks/views') });
  const [openId, setOpenId] = useState<string | null>(null);
  const views = all.data?.items.filter((v) => v.projectId === projectId && v.settings.list === list) ?? [];
  const open = views.find((v) => v.id === openId);
  const keep = useMutation({
    mutationFn: (v: Schemas['SavedViewDto']) => api(`/tasks/views/${v.id}`, { method: 'PATCH', body: { settings: { ...settings, list } } }),
    onSuccess: async (_, v) => {
      await refresh();
      toast(`${v.name} saved`);
    },
    onError: () => toast('That did not work. Try again.'),
  });
  return (
    <div role="group" aria-label="Saved views" className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2.5">
      <Bookmark aria-hidden className="size-4 text-muted" />
      {views.length ? null : <span className="mr-1 text-sm text-muted">Keep the choices you use often.</span>}
      {views.map((v) => (
        <button
          key={v.id}
          type="button"
          aria-pressed={v.id === openId}
          onClick={() => {
            apply(v.settings);
            setOpenId(v.id);
          }}
          className={cn('min-h-7.5 max-w-60 truncate rounded-full border px-3 text-sm font-medium', v.id === openId ? 'border-primary bg-primary-soft text-primary dark:text-ink' : 'border-line hover:bg-sunken')}
        >
          {v.name}
        </button>
      ))}
      {open && !same(open.settings, settings) ? (
        <Button
          size="sm"
          variant="secondary"
          busy={keep.isPending}
          onClick={() => keep.mutate(open)}
        >
          Save changes
        </Button>
      ) : null}
      <FormDialog
        trigger="Save this view"
        variant="ghost"
        title="Save this view"
        description="Keeps the filters, order and groups chosen now. Only you see it."
        submit="Save view"
        onSubmit={async (v) => {
          const made = await api<Schemas['SavedViewDto']>('/tasks/views', { method: 'POST', body: { name: v.name, projectId, settings: { ...settings, list } } });
          await refresh();
          setOpenId(made.id);
          toast(`${made.name} saved`);
        }}
      >
        <Field label="Name">
          <Input name="name" required maxLength={60} placeholder="Such as: Urgent this week" />
        </Field>
      </FormDialog>
      {open ? (
        <ConfirmButton
          variant="ghost"
          trigger="Delete view"
          title={`Delete the view ${open.name}?`}
          description="Only the saved choices are deleted. The tasks stay."
          confirm="Delete view"
          onConfirm={async () => {
            await api(`/tasks/views/${open.id}`, { method: 'DELETE' });
            setOpenId(null);
            await refresh();
          }}
        />
      ) : null}
    </div>
  );
}

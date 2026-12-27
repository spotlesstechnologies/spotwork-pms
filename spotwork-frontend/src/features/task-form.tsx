'use client';

import { useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import type { ReactNode } from 'react';
import { api, type Schemas } from '@/shared/lib/api';
import { fullName, label } from '@/shared/lib/format';
import { Checkbox, Field, Input, Select, Textarea } from '@/shared/ui/form';
import { FormDialog, type FormValues } from '@/shared/ui/form-dialog';
import { toast } from '@/shared/ui/toast';

type Project = Schemas['ProjectDto'];
type Task = Schemas['TaskDto'];

/** Everything on screen that shows tasks or counts them. */
export const useRefreshWork = () => {
  const queries = useQueryClient();
  return () =>
    Promise.all(['task', 'tasks', 'board', 'calendar', 'project', 'projects'].map((name) => queries.invalidateQueries({ queryKey: [name] })));
};

export function taskBody(v: FormValues, data: FormData) {
  return {
    title: v.title,
    description: v.description,
    type: v.type,
    priority: v.priority,
    startDate: v.startDate || null,
    dueDate: v.dueDate || null,
    estimateHours: v.estimateHours ? Number(v.estimateHours) : null,
    assigneeIds: data.getAll('assigneeIds'),
    milestoneId: v.milestoneId || null,
    labelIds: data.getAll('labelIds'),
  };
}

export function TaskFields({ project, task }: { project: Project; task?: Task }) {
  const able = project.members.filter((m) => m.role !== 'VIEWER');
  const milestones = project.milestones.filter((m) => !m.completedAt || m.id === task?.milestone?.id);
  return (
    <>
      <Field label="Title">
        <Input name="title" required minLength={2} maxLength={200} defaultValue={task?.title} />
      </Field>
      <Field label="Description">
        <Textarea name="description" maxLength={20000} rows={5} defaultValue={task?.description} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Type">
          <Select name="type" defaultValue={task?.type ?? 'TASK'}>
            {(['TASK', 'STORY', 'BUG'] as const).map((v) => (
              <option key={v} value={v}>
                {label(v)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Priority">
          <Select name="priority" defaultValue={task?.priority ?? 'MEDIUM'}>
            {(['LOW', 'MEDIUM', 'HIGH', 'URGENT'] as const).map((v) => (
              <option key={v} value={v}>
                {label(v)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Starts">
          <Input type="date" name="startDate" defaultValue={task?.startDate?.slice(0, 10)} />
        </Field>
        <Field label="Due">
          <Input type="date" name="dueDate" defaultValue={task?.dueDate?.slice(0, 10)} />
        </Field>
        <Field label="Estimate in hours">
          <Input type="number" name="estimateHours" min={0} max={9999} step="0.25" defaultValue={task?.estimateHours ?? undefined} />
        </Field>
        {milestones.length ? (
          <Field label="Milestone">
            <Select name="milestoneId" defaultValue={task?.milestone?.id ?? ''}>
              <option value="">None</option>
              {milestones.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
      </div>
      <fieldset className="grid gap-1.5">
        <legend className="mb-1.5 text-sm font-medium">Assigned to</legend>
        <div className="grid max-h-48 overflow-y-auto rounded-md border border-line px-3 py-2 sm:grid-cols-2">
          {able.map((m) => (
            <Checkbox
              key={m.id}
              name="assigneeIds"
              value={m.id}
              label={fullName(m)}
              defaultChecked={task?.assignees.some((a) => a.id === m.id)}
            />
          ))}
        </div>
      </fieldset>
      {project.labels.length ? (
        <fieldset className="grid gap-1.5">
          <legend className="mb-1.5 text-sm font-medium">Labels</legend>
          <div className="grid max-h-40 overflow-y-auto rounded-md border border-line px-3 py-2 sm:grid-cols-2">
            {project.labels.map((l) => (
              <Checkbox key={l.id} name="labelIds" value={l.id} label={l.name} defaultChecked={task?.labels.some((x) => x.id === l.id)} />
            ))}
          </div>
        </fieldset>
      ) : null}
    </>
  );
}

export function NewTask({ project, parent, trigger }: { project: Project; parent?: Task; trigger?: ReactNode }) {
  const refresh = useRefreshWork();
  return (
    <FormDialog
      variant={parent ? 'secondary' : 'primary'}
      trigger={trigger ?? <><Plus aria-hidden /> New task</>}
      title={parent ? `Add a subtask to ${parent.ref}` : 'Create a task'}
      submit={parent ? 'Add subtask' : 'Create task'}
      onSubmit={async (values, data) => {
        const task = await api<Task>(`/projects/${project.id}/tasks`, {
          method: 'POST',
          body: { ...taskBody(values, data), ...(parent ? { parentId: parent.id } : {}) },
        });
        await refresh();
        toast(`${task.ref} created`);
      }}
    >
      <TaskFields project={project} />
    </FormDialog>
  );
}

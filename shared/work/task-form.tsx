'use client';

import { useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { api, type Schemas } from '../lib/api';
import { fullName, label } from '../lib/format';
import { Checkbox, Field, Input, Select, Textarea } from '../ui/form';
import { FormDialog, type FormValues } from '../ui/form-dialog';
import { toast } from '../ui/toast';
import { useCan } from '../lib/session';
import { PeopleChoice } from './people-choice';

type Project = Schemas['ProjectDto'];
type Task = Schemas['TaskDto'];

/** Everything on screen that shows tasks or counts them. */
export const useRefreshWork = () => {
  const queries = useQueryClient();
  return () =>
    Promise.all(['task', 'tasks', 'board', 'backlog', 'sprint', 'calendar', 'project', 'projects', 'risks', 'budget', 'mentions', 'timeline', 'recurring'].map((name) => queries.invalidateQueries({ queryKey: [name] })));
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
    // Only the managers of a project hand out its tasks, so others have no such choice in the form.
    ...(v.assigns ? { assigneeIds: data.getAll('assigneeIds') } : {}),
    milestoneId: v.milestoneId || null,
    labelIds: data.getAll('labelIds'),
    // Subtasks have none of these: they go with their main task.
    ...(v.points === undefined ? {} : { points: v.points ? Number(v.points) : null, sprintId: v.sprintId || null, epicId: v.epicId || null, releaseId: v.releaseId || null }),
  };
}

/** The usual rough scale. A value set elsewhere is kept. */
export function PointsOptions({ current }: { current?: number | null }) {
  const scale = [1, 2, 3, 5, 8, 13, 21];
  const all = current == null || scale.includes(current) ? scale : [...scale, current].sort((a, b) => a - b);
  return (
    <>
      <option value="">None</option>
      {all.map((n) => (
        <option key={n} value={n}>
          {n}
        </option>
      ))}
    </>
  );
}

export function TaskFields({ project, task, subtask }: { project: Project; task?: Task; subtask?: boolean }) {
  const able = project.members.filter((m) => m.role !== 'VIEWER');
  const milestones = project.milestones.filter((m) => !m.completedAt || m.id === task?.milestone?.id);
  const sprints = project.sprints.filter((s) => s.state !== 'COMPLETED' || s.id === task?.sprint?.id);
  const epics = project.epics.filter((e) => !e.completedAt || e.id === task?.epic?.id);
  // Work that has gone out stays in that release.
  const releases = project.releases.filter((r) => (task?.release && r.id === task.release.id) || !r.releasedAt);
  const out = project.releases.find((r) => r.id === task?.release?.id)?.releasedAt;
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
        {subtask ? null : (
          <Field label="Points" hint="Size compared with other tasks">
            <Select name="points" defaultValue={task?.points ?? ''}>
              <PointsOptions current={task?.points} />
            </Select>
          </Field>
        )}
        {subtask || !sprints.length ? null : (
          <Field label="Sprint">
            <Select name="sprintId" defaultValue={task?.sprint?.id ?? ''}>
              <option value="">None, in the backlog</option>
              {sprints.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
        {subtask || !epics.length ? null : (
          <Field label="Epic">
            <Select name="epicId" defaultValue={task?.epic?.id ?? ''}>
              <option value="">None</option>
              {epics.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
        {subtask || !releases.length ? null : (
          <Field label="Release">
            <Select name="releaseId" defaultValue={task?.release?.id ?? ''}>
              {out ? null : <option value="">None</option>}
              {(out ? releases.filter((r) => r.id === task?.release?.id) : releases).map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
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
      {project.canManage ? <fieldset className="grid gap-1.5">
        <legend className="mb-1.5 text-sm font-medium">Assigned to</legend>
        <input type="hidden" name="assigns" value="yes" />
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
        <OthersChoice project={project} />
      </fieldset> : <p className="text-sm text-muted">{task?.assignees.length ? `Given to ${task.assignees.map(fullName).join(', ')}. ` : ''}A manager of the project chooses who does it.</p>}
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

/** Colleagues outside the project. Giving them the task brings them into it. */
function OthersChoice({ project }: { project: Project }) {
  const seesDirectory = useCan()('employee.read');
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState<Schemas['PersonRefDto'][]>([]);
  if (!seesDirectory) return null;
  return (
    <>
      {chosen.map((p) => (
        <span key={p.id}>
          <input type="hidden" name="joinIds" value={p.id} />
          <input type="hidden" name="assigneeIds" value={p.id} />
        </span>
      ))}
      {open ? (
        <div className="mt-2">
          <PeopleChoice chosen={chosen} onChange={setChosen} exclude={project.members.map((m) => m.id)} withMe hint="They join the project as members, and are given this task" />
        </div>
      ) : (
        <button type="button" className="justify-self-start text-sm font-medium text-primary underline" onClick={() => setOpen(true)}>
          Give it to someone outside the project
        </button>
      )}
    </>
  );
}

/** Before the task itself, which only people of the project can be given. */
export async function letIn(projectId: string, data: FormData) {
  for (const userId of data.getAll('joinIds')) await api(`/projects/${projectId}/members`, { method: 'POST', body: { userId, role: 'MEMBER' } });
}

export function useCreateTask() {
  const refresh = useRefreshWork();
  return async (projectId: string, values: FormValues, data: FormData, parentId?: string) => {
    await letIn(projectId, data);
    const task = await api<Task>(`/projects/${projectId}/tasks`, { method: 'POST', body: { ...taskBody(values, data), ...(parentId ? { parentId } : {}) } });
    await refresh();
    return task;
  };
}

export function NewTask({ project, parent, trigger }: { project: Project; parent?: Task; trigger?: ReactNode }) {
  const create = useCreateTask();
  return (
    <FormDialog
      variant={parent ? 'secondary' : 'primary'}
      trigger={trigger ?? <><Plus aria-hidden /> New task</>}
      title={parent ? `Add a subtask to ${parent.ref}` : 'Create a task'}
      submit={parent ? 'Add subtask' : 'Create task'}
      onSubmit={async (values, data) => {
        const task = await create(project.id, values, data, parent?.id);
        toast(`${task.ref} created`);
      }}
    >
      <TaskFields project={project} subtask={Boolean(parent)} />
    </FormDialog>
  );
}

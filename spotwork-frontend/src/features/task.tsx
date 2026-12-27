'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import { X } from 'lucide-react';
import Link from 'next/link';
import { type FormEvent, type ReactNode, useState } from 'react';
import { api, type Schemas } from '@/shared/lib/api';
import { formatDate, formatDateTime, fullName, label, plural } from '@/shared/lib/format';
import { EmptyState, QueryView } from '@/shared/ui/data';
import { ConfirmButton } from '@/shared/ui/dialog';
import { Field, FormError, Input, Textarea } from '@/shared/ui/form';
import { FormDialog } from '@/shared/ui/form-dialog';
import { Avatar, Button, Facts, PageHeader, Panel } from '@/shared/ui/primitives';
import { toast } from '@/shared/ui/toast';
import { DueDate, Labels, Priority, TaskStatus } from '@/shared/work/task-list';
import { useProject } from './project';
import { NewTask, taskBody, TaskFields, useRefreshWork } from './task-form';

type TaskDto = Schemas['TaskDto'];

export function Task({ taskRef }: { taskRef: string }) {
  const task = useQuery({ queryKey: ['task', taskRef], queryFn: () => api<TaskDto>(`/tasks/${encodeURIComponent(taskRef)}`) });
  return <QueryView query={task}>{(t) => <TaskPage task={t} />}</QueryView>;
}

function TaskPage({ task }: { task: TaskDto }) {
  const project = useProject(task.project.id).data;
  const refresh = useRefreshWork();
  const move = useMutation({
    mutationFn: (statusId: string) => api(`/tasks/${task.id}/move`, { method: 'POST', body: { statusId } }),
    onSuccess: refresh,
  });
  return (
    <>
      <p className="mb-4 text-sm">
        <Link href={`/projects/${task.project.id}`} className="font-medium text-primary underline">
          {task.project.name}
        </Link>
        {task.parentRef ? (
          <>
            {' / '}
            <Link href={`/tasks/${task.parentRef}`} className="font-medium text-primary underline">
              {task.parentRef}
            </Link>
          </>
        ) : null}
      </p>
      <PageHeader
        title={task.title}
        description={`${task.ref}, ${label(task.type).toLowerCase()}`}
        actions={
          task.canEdit && project ? (
            <FormDialog
              trigger="Edit"
              title={`Edit ${task.ref}`}
              submit="Save changes"
              onSubmit={async (values, data) => {
                await api(`/tasks/${task.id}`, { method: 'PATCH', body: taskBody(values, data) });
                await refresh();
                toast(`${task.ref} saved`);
              }}
            >
              <TaskFields project={project} task={task} subtask={task.parentRef !== null} />
            </FormDialog>
          ) : null
        }
      />
      <div className="grid items-start gap-6 lg:grid-cols-[2fr_1fr]">
        <div className="grid min-w-0 gap-6">
          <Panel title="Description">
            {task.description ? <p className="p-5 break-words whitespace-pre-wrap">{task.description}</p> : <EmptyState title="No description yet." />}
          </Panel>
          {task.parentRef ? null : (
            <Panel
              title={task.subtaskCount ? `Subtasks, ${task.subtasksDone} of ${task.subtaskCount} done` : 'Subtasks'}
              actions={task.canEdit && project ? <NewTask project={project} parent={task} trigger="Add subtask" /> : null}
            >
              <TaskLinks tasks={task.subtasks} empty="No subtasks." />
            </Panel>
          )}
          <Dependencies task={task} />
          <Comments task={task} />
          <History task={task} />
        </div>
        <div className="grid min-w-0 gap-6">
          <Panel title="Status">
            <div className="grid gap-4 p-5">
              <p>
                <TaskStatus status={task.status} />
              </p>
              <FormError error={move.error} />
              {task.moves.length ? (
                <div role="group" aria-label="Change status" className="flex flex-wrap gap-2">
                  {task.moves.map((s) => (
                    <Button key={s.id} size="sm" variant="secondary" disabled={move.isPending} onClick={() => move.mutate(s.id)}>
                      {s.name}
                    </Button>
                  ))}
                </div>
              ) : null}
            </div>
          </Panel>
          <Panel title="Details">
            <div className="lg:[&_dl]:grid-cols-1">
              <Facts
                items={[
                  ['Assigned to', task.assignees.length ? task.assignees.map(fullName).join(', ') : 'Nobody'],
                  ['Priority', <Priority key="p" value={task.priority} />],
                  ['Due', task.dueDate ? <DueDate key="d" task={task} /> : null],
                  ['Starts', task.startDate ? formatDate(task.startDate) : null],
                  ['Milestone', task.milestone?.name ?? null],
                  ['Sprint', task.sprint?.name ?? 'None'],
                  ...(task.parentRef ? [] : ([['Points', task.points]] as [string, ReactNode][])),
                  ['Labels', task.labels.length ? <Labels key="l" labels={task.labels} /> : 'None'],
                  ['Estimate', task.estimateHours === null ? null : plural(task.estimateHours, 'hour')],
                  ['Created', `${formatDateTime(task.createdAt)}${task.creator ? ` by ${fullName(task.creator)}` : ''}`],
                  ...(task.completedAt ? ([['Closed', formatDateTime(task.completedAt)]] as [string, ReactNode][]) : []),
                ]}
              />
            </div>
          </Panel>
        </div>
      </div>
    </>
  );
}

function TaskLinks({ tasks, empty, action }: {
  tasks: Schemas['TaskLinkDto'][];
  empty: string;
  action?: (task: Schemas['TaskLinkDto']) => ReactNode;
}) {
  if (!tasks.length) return <EmptyState title={empty} />;
  return (
    <ul className="divide-y divide-line">
      {tasks.map((t) => (
        <li key={t.id} className="flex items-center gap-3 px-5 py-3">
          <Link href={`/tasks/${t.ref}`} className="min-w-0 flex-1 hover:underline">
            <span className="mr-2 text-sm text-muted">{t.ref}</span>
            <span className="font-medium break-words">{t.title}</span>
          </Link>
          <TaskStatus status={t.status} />
          {action?.(t)}
        </li>
      ))}
    </ul>
  );
}

function Dependencies({ task }: { task: TaskDto }) {
  const refresh = useRefreshWork();
  const remove = useMutation({
    mutationFn: (blockerId: string) => api(`/tasks/${task.id}/blockers/${blockerId}`, { method: 'DELETE' }),
    onSuccess: refresh,
  });
  return (
    <Panel
      title="Waiting for"
      actions={
        task.canEdit ? (
          <FormDialog
            trigger="Add"
            label="Add a task this one waits for"
            title="Wait for another task"
            description={`${task.ref} cannot be completed until that task is.`}
            submit="Add"
            onSubmit={async (values) => {
              await api(`/tasks/${task.id}/blockers`, { method: 'POST', body: values });
              await refresh();
            }}
          >
            <Field label="Task" hint={`Its reference in this project, such as ${task.project.key}-1.`}>
              <Input name="ref" required maxLength={24} />
            </Field>
          </FormDialog>
        ) : null
      }
    >
      <FormError error={remove.error} />
      <TaskLinks
        tasks={task.blockedBy}
        empty="This task is not waiting for anything."
        action={(t) =>
          task.canEdit ? (
            <Button variant="ghost" size="sm" aria-label={`Stop waiting for ${t.ref}`} disabled={remove.isPending} onClick={() => remove.mutate(t.id)}>
              <X aria-hidden />
            </Button>
          ) : null
        }
      />
      {task.blocking.length ? (
        <p className="border-t border-line px-5 py-3 text-sm text-muted">
          Holding up{' '}
          {task.blocking.map((t, i) => (
            <span key={t.id}>
              {i ? ', ' : ''}
              <Link href={`/tasks/${t.ref}`} className="font-medium text-primary underline">
                {t.ref}
              </Link>
            </span>
          ))}
        </p>
      ) : null}
    </Panel>
  );
}

function Comments({ task }: { task: TaskDto }) {
  const refresh = useRefreshWork();
  const [body, setBody] = useState('');
  const add = useMutation({
    mutationFn: () => api(`/tasks/${task.id}/comments`, { method: 'POST', body: { body } }),
    onSuccess: async () => {
      setBody('');
      await refresh();
    },
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    add.mutate();
  };
  return (
    <Panel title="Comments">
      {task.comments.length ? (
        <ul className="divide-y divide-line">
          {task.comments.map((c) => (
            <li key={c.id} className="flex gap-3 px-5 py-4">
              {c.author ? <Avatar person={c.author} /> : null}
              <div className="min-w-0 flex-1">
                <p className="text-sm">
                  <span className="font-semibold">{c.author ? fullName(c.author) : 'Former colleague'}</span>{' '}
                  <span className="text-muted">{formatDateTime(c.createdAt)}</span>
                </p>
                <p className="mt-1 break-words whitespace-pre-wrap">{c.body}</p>
              </div>
              {c.canDelete ? (
                <ConfirmButton
                  variant="ghost"
                  trigger="Delete"
                  label={`Delete comment by ${c.author ? fullName(c.author) : 'a former colleague'}`}
                  title="Delete this comment?"
                  description="It will be removed for everyone. The history will show that a comment was deleted."
                  confirm="Delete comment"
                  onConfirm={async () => {
                    await api(`/tasks/${task.id}/comments/${c.id}`, { method: 'DELETE' });
                    await refresh();
                  }}
                />
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title="No comments yet." />
      )}
      {task.canEdit ? (
        <form onSubmit={submit} className="grid justify-items-end gap-3 border-t border-line p-5">
          <Field label="Add a comment" className="w-full">
            <Textarea required maxLength={10000} value={body} onChange={(e) => setBody(e.target.value)} />
          </Field>
          <FormError error={add.error} />
          <Button type="submit" busy={add.isPending}>
            Comment
          </Button>
        </form>
      ) : null}
    </Panel>
  );
}

const FIELDS: Record<string, string> = {
  title: 'title',
  type: 'type',
  priority: 'priority',
  startDate: 'start date',
  dueDate: 'due date',
  estimate: 'estimate',
  assignees: 'assigned people',
  status: 'status',
  milestone: 'milestone',
  labels: 'labels',
  sprint: 'sprint',
  points: 'points',
};

function describe({ field, from, to }: Schemas['TaskActivityDto']): string {
  const word = (v: string) => (field === 'startDate' || field === 'dueDate' ? formatDate(v) : field === 'estimate' ? plural(Number(v), 'hour') : label(v));
  if (field === 'created') return 'created the task';
  if (field === 'description') return 'changed the description';
  if (field === 'commentDeleted') return 'deleted a comment';
  if (field === 'blockedBy') return to ? `made it wait for ${to}` : `stopped it waiting for ${from}`;
  const name = FIELDS[field] ?? field;
  if (!to) return `cleared the ${name}`;
  return from ? `changed the ${name} from ${word(from)} to ${word(to)}` : `set the ${name} to ${word(to)}`;
}

function History({ task }: { task: TaskDto }) {
  return (
    <Panel title="History">
      <ol className="grid gap-2.5 p-5 text-sm">
        {task.activity.map((a) => (
          <li key={a.id}>
            <span className="font-medium">{a.actor ? fullName(a.actor) : 'A former colleague'}</span> {describe(a)}{' '}
            <span className="text-muted">{formatDateTime(a.createdAt)}</span>
          </li>
        ))}
      </ol>
    </Panel>
  );
}

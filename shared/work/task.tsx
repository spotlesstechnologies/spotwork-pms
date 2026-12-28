'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import { Copy, Eye, EyeOff, Repeat, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type ComponentType, createContext, type ReactNode, use } from 'react';
import { api, type Schemas } from '../lib/api';
import { formatDate, formatDateTime, fullName, label, plural } from '../lib/format';
import { useVisit } from '../lib/recent';
import { EmptyState, QueryView } from '../ui/data';
import { Checkbox, Field, FormError, Input } from '../ui/form';
import { FormDialog } from '../ui/form-dialog';
import { Button, Facts, PageHeader, Panel } from '../ui/primitives';
import { toast } from '../ui/toast';
import { actorOf, describe } from './history';
import { DueDate, Labels, OpenTask, Priority, TaskLink, TaskStatus } from './task-list';
import { Checklist } from './checklist';
import { Comments, useSeeMentions } from './comments';
import { useProject } from './use-project';
import { NewRequest } from './requests';
import { TaskCode } from './task-code';
import { TaskFiles } from './task-files';
import { letIn, NewTask, taskBody, TaskFields, useRefreshWork } from './task-form';

type TaskDto = Schemas['TaskDto'];

export type TaskButtons = ComponentType<{ taskRef: string }>;
export const BesideTask = createContext<TaskButtons | null>(null);

export function Task({ taskRef }: { taskRef: string }) {
  const task = useQuery({ queryKey: ['task', taskRef], queryFn: () => api<TaskDto>(`/tasks/${encodeURIComponent(taskRef)}`) });
  return <QueryView query={task}>{(t) => <TaskPage task={t} />}</QueryView>;
}

function TaskPage({ task }: { task: TaskDto }) {
  const Beside = use(BesideTask);
  useVisit(`/tasks/${task.ref}`, `${task.ref} ${task.title}`);
  const project = useProject(task.project.id).data;
  const refresh = useRefreshWork();
  useSeeMentions(task);
  const move = useMutation({
    mutationFn: (statusId: string) => api(`/tasks/${task.id}/move`, { method: 'POST', body: { statusId } }),
    onSuccess: refresh,
  });
  return (
    <div className="@container">
      <p className="mb-4 text-sm">
        <Link href={`/projects/${task.project.id}`} className="font-medium text-primary underline">
          {task.project.name}
        </Link>
        {task.parentRef ? (
          <>
            {' / '}
            <TaskLink taskRef={task.parentRef} className="font-medium text-primary underline">
              {task.parentRef}
            </TaskLink>
          </>
        ) : null}
      </p>
      <PageHeader
        title={task.title}
        description={`${task.ref}, ${label(task.type).toLowerCase()}`}
        actions={
          <>
          {Beside ? <Beside taskRef={task.ref} /> : null}
          <Watch task={task} />
          {task.canEdit ? <CopyTask task={task} mayAssign={project?.canManage ?? false} /> : null}
          {task.canEdit ? <NewRequest trigger="Ask for approval" taskRef={task.ref} /> : null}
          {task.canEdit && project ? (
            <FormDialog
              trigger="Edit"
              title={`Edit ${task.ref}`}
              submit="Save changes"
              onSubmit={async (values, data) => {
                await letIn(project.id, data);
                await api(`/tasks/${task.id}`, { method: 'PATCH', body: taskBody(values, data) });
                await refresh();
                toast(`${task.ref} saved`);
              }}
            >
              <TaskFields project={project} task={task} subtask={task.parentRef !== null} />
            </FormDialog>
          ) : null}
          </>
        }
      />
      <div className="grid grid-cols-1 items-start gap-5 @2xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="grid min-w-0 grid-cols-1 gap-5">
          <Panel title="Description">
            {task.description ? <p className="p-5 break-words whitespace-pre-wrap">{task.description}</p> : <EmptyState title="No description yet." />}
          </Panel>
          <Checklist task={task} />
          <TaskFiles task={task} />
          <TaskCode task={task} />
          {task.parentRef ? null : (
            <Panel
              title={task.subtaskCount ? `Subtasks, ${task.subtasksDone} of ${task.subtaskCount} done` : 'Subtasks'}
              actions={task.canEdit && project ? <NewTask project={project} parent={task} trigger="Add subtask" /> : null}
            >
              <TaskLinks tasks={task.subtasks} empty="No subtasks." />
            </Panel>
          )}
          <Dependencies task={task} />
          <Comments task={task} members={project?.members ?? []} />
          <History task={task} />
        </div>
        <div className="grid min-w-0 grid-cols-1 gap-5 @max-2xl:order-first">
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
            <div className="@2xl:[&_dl]:grid-cols-1">
              <Facts
                items={[
                  ['Assigned to', task.assignees.length ? task.assignees.map(fullName).join(', ') : 'Nobody'],
                  ['Priority', <Priority key="p" value={task.priority} />],
                  ['Due', task.dueDate ? <DueDate key="d" task={task} /> : null],
                  ['Starts', task.startDate ? formatDate(task.startDate) : null],
                  ['Milestone', task.milestone?.name ?? null],
                  ['Sprint', task.sprint?.name ?? 'None'],
                  ...(task.epic ? ([['Epic', task.epic.name]] as [string, ReactNode][]) : []),
                  ...(task.release ? ([['Release', task.release.name]] as [string, ReactNode][]) : []),
                  ...(task.parentRef ? [] : ([['Points', task.points]] as [string, ReactNode][])),
                  ['Labels', task.labels.length ? <Labels key="l" labels={task.labels} /> : 'None'],
                  ['Estimate', task.estimateHours === null ? null : plural(task.estimateHours, 'hour')],
                  ['Watched by', task.watchers.length ? task.watchers.map(fullName).join(', ') : 'Nobody'],
                  ...(task.repeats ? ([['Repeats', <span key="r" className="inline-flex items-center gap-1.5"><Repeat aria-hidden className="size-4 text-muted" /> Added by a repeating task</span>]] as [string, ReactNode][]) : []),
                  ['Created', `${formatDateTime(task.createdAt)}${task.creator ? ` by ${fullName(task.creator)}` : ''}`],
                  ...(task.completedAt ? ([['Closed', formatDateTime(task.completedAt)]] as [string, ReactNode][]) : []),
                ]}
              />
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}

function CopyTask({ task, mayAssign }: { task: TaskDto; mayAssign: boolean }) {
  const refresh = useRefreshWork();
  const router = useRouter();
  const open = use(OpenTask);
  return (
    <FormDialog
      trigger={<><Copy aria-hidden /> Copy</>}
      title={`Copy ${task.ref}`}
      description="The copy has the same description, dates, labels and checklist, and has not been started. Comments, files and history stay behind."
      submit="Create copy"
      onSubmit={async (v) => {
        const made = await api<TaskDto>(`/tasks/${task.id}/copy`, { method: 'POST', body: { title: v.title, subtasks: v.subtasks === 'on', assignees: v.assignees === 'on' } });
        await refresh();
        toast(`${made.ref} created`);
        if (open) open(made.ref);
        else router.push(`/tasks/${made.ref}`);
      }}
    >
      <Field label="Title of the copy">
        <Input name="title" required minLength={2} maxLength={200} defaultValue={`${task.title.slice(0, 193)} (copy)`} />
      </Field>
      <div>
        {task.subtasks.length ? <Checkbox name="subtasks" label="Copy its subtasks too" defaultChecked /> : null}
        {mayAssign && task.assignees.length ? <Checkbox name="assignees" label="Give it to the same people" defaultChecked /> : null}
      </div>
    </FormDialog>
  );
}

/** Following a task puts it in your list of watched tasks. */
function Watch({ task }: { task: TaskDto }) {
  const refresh = useRefreshWork();
  const turn = useMutation({
    mutationFn: () => api(`/tasks/${task.id}/watch`, { method: task.watching ? 'DELETE' : 'POST' }),
    onSuccess: refresh,
    onError: () => toast('That did not work. Try again.'),
  });
  return (
    <Button variant="secondary" size="sm" busy={turn.isPending} onClick={() => turn.mutate()}>
      {task.watching ? <EyeOff aria-hidden /> : <Eye aria-hidden />} {task.watching ? 'Stop watching' : 'Watch'}
    </Button>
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
          <TaskLink taskRef={t.ref} className="min-w-0 flex-1 hover:underline">
            <span className="mr-2 text-sm text-muted">{t.ref}</span>
            <span className="font-medium break-words">{t.title}</span>
          </TaskLink>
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
              <TaskLink taskRef={t.ref} className="font-medium text-primary underline">
                {t.ref}
              </TaskLink>
            </span>
          ))}
        </p>
      ) : null}
    </Panel>
  );
}

function History({ task }: { task: TaskDto }) {
  return (
    <Panel title="History">
      <ol className="grid gap-2.5 p-5 text-sm">
        {task.activity.map((a) => (
          <li key={a.id}>
            <span className="font-medium">{actorOf(a)}</span> {describe(a)}{' '}
            <span className="text-muted">{formatDateTime(a.createdAt)}</span>
          </li>
        ))}
      </ol>
    </Panel>
  );
}

'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import { type DragEvent, type ReactNode, useState } from 'react';
import { api, type Schemas } from '@/shared/lib/api';
import { cn } from '@/shared/lib/cn';
import { companyToday, formatDate, plural } from '@/shared/lib/format';
import { EmptyState, QueryView, Table } from '@/shared/ui/data';
import { ConfirmButton } from '@/shared/ui/dialog';
import { Field, FormError, Input, Select, Textarea } from '@/shared/ui/form';
import { FormDialog, type FormValues } from '@/shared/ui/form-dialog';
import { Badge, buttonStyles, Panel } from '@/shared/ui/primitives';
import { toast } from '@/shared/ui/toast';
import { Assignees, DueDate, Labels, Priority, TaskStatus, TaskTable } from '@/shared/work/task-list';
import { MoveMenu } from '@/shared/work/board';
import { place } from '@/shared/work/board-order';
import { Burndown } from './burndown';
import { suggestSprint, timeLeft } from './sprint-math';
import { PointsOptions, useRefreshWork } from '@/shared/work/task-form';

type Project = Schemas['ProjectDto'];
type Backlog = Schemas['BacklogDto'];
type Sprint = Schemas['SprintDto'];
type Card = Schemas['TaskCardDto'];
interface Place {
  /** Null is the backlog. */
  sprint: { id: string; name: string } | null;
  beforeId: string | null;
}

const useSprint = (projectId: string, id: string) =>
  useQuery({
    queryKey: ['sprint', id],
    queryFn: () => api<Schemas['SprintReportDto']>(`/projects/${projectId}/sprints/${id}`),
  });
const dates = (s: Sprint) => `${formatDate(s.startDate)} to ${formatDate(s.endDate)}`;
const isClosed = (c: Card) => c.status.category === 'DONE' || c.status.category === 'CANCELLED';

export function Sprints({ project, sprintId }: { project: Project; sprintId?: string }) {
  return sprintId ? <SprintRecord project={project} id={sprintId} /> : <Planning project={project} />;
}

function Planning({ project: p }: { project: Project }) {
  const queries = useQueryClient();
  const refresh = useRefreshWork();
  const key = ['backlog', p.id];
  const backlog = useQuery({
    queryKey: key,
    queryFn: () => api<Backlog>(`/projects/${p.id}/backlog`),
    // Picks up colleagues' changes until live updates arrive in Phase 3.
    refetchInterval: 15_000,
  });
  const manage = p.canManage && !p.archived;
  const [dragged, setDragged] = useState<Card | null>(null);
  const [over, setOver] = useState<Place | null>(null);

  const plan = useMutation({
    mutationFn: ({ card, to }: { card: Card; to: Place }) =>
      api(`/tasks/${card.id}/plan`, { method: 'POST', body: { sprintId: to.sprint?.id ?? null, beforeId: to.beforeId } }),
    onMutate: async ({ card, to }) => {
      await queries.cancelQueries({ queryKey: key });
      queries.setQueryData<Backlog>(key, (b) => b && { ...b, tasks: place(b.tasks, card.id, { sprint: to.sprint }, to.beforeId) });
    },
    // After a refusal this also puts the task back where the API says it is.
    onSettled: refresh,
  });
  const save = async (path: string, method: 'POST' | 'PATCH' | 'DELETE', body: object | undefined, done: string) => {
    await api(`/projects/${p.id}/sprints${path}`, { method, body });
    await refresh();
    toast(done);
  };

  const end = () => {
    setDragged(null);
    setOver(null);
  };
  const hover = (event: DragEvent, to: Place) => {
    if (!dragged) return;
    event.preventDefault();
    event.stopPropagation();
    if (!over || over.sprint?.id !== to.sprint?.id || over.beforeId !== to.beforeId) setOver(to);
  };
  const drop = (event: DragEvent) => {
    event.preventDefault();
    if (dragged && over && over.beforeId !== dragged.id) plan.mutate({ card: dragged, to: over });
    end();
  };

  return (
    <QueryView query={backlog} rows={6}>
      {({ sprints, tasks, averagePoints }) => {
        const open = sprints.filter((s) => s.state !== 'COMPLETED');
        const completed = sprints.filter((s) => s.state === 'COMPLETED');
        const planned = sprints.filter((s) => s.state === 'PLANNED');
        const running = sprints.some((s) => s.state === 'ACTIVE');
        const places: Place['sprint'][] = [...open.map(({ id, name }) => ({ id, name })), null];

        const list = (sprint: Place['sprint'], empty: string) => {
          const rows = tasks.filter((c) => c.sprint?.id === sprint?.id);
          const target = over !== null && over.sprint?.id === sprint?.id;
          return (
            <div
              onDragOver={(e) => hover(e, { sprint, beforeId: null })}
              onDrop={drop}
              className={cn('rounded-b-lg', target && 'outline-2 -outline-offset-2 outline-primary')}
            >
              {rows.length ? (
                <ol aria-label={`Tasks in ${sprint?.name ?? 'the backlog'}`} className="divide-y divide-line">
                  {rows.map((card, i) => {
                    const movable = p.canContribute && !isClosed(card);
                    return (
                      <li
                        key={card.id}
                        draggable={movable}
                        onDragStart={(e) => {
                          e.dataTransfer.effectAllowed = 'move';
                          e.dataTransfer.setData('text/plain', card.ref);
                          setDragged(card);
                        }}
                        onDragEnd={end}
                        onDragOver={(e) => hover(e, { sprint, beforeId: card.id })}
                        className={cn(
                          'relative',
                          movable && 'cursor-grab',
                          dragged?.id === card.id && 'opacity-50',
                          target && over.beforeId === card.id && dragged?.id !== card.id && 'shadow-[inset_0_2px_0_var(--primary)]',
                        )}
                      >
                        <PlanRow card={card} editable={p.canContribute}>
                          {movable ? (
                            <MoveMenu
                              card={card}
                              targets={places.filter((to) => to?.id !== sprint?.id).map((to) => to ?? { id: '', name: 'the backlog' })}
                              onTarget={(to) => plan.mutate({ card, to: { sprint: to.id ? to : null, beforeId: null } })}
                              onUp={i > 0 ? () => plan.mutate({ card, to: { sprint, beforeId: rows[i - 1]!.id } }) : undefined}
                              onDown={i < rows.length - 1 ? () => plan.mutate({ card, to: { sprint, beforeId: rows[i + 2]?.id ?? null } }) : undefined}
                            />
                          ) : null}
                        </PlanRow>
                      </li>
                    );
                  })}
                </ol>
              ) : (
                <EmptyState title={empty} />
              )}
            </div>
          );
        };

        return (
          <div className="grid grid-cols-1 gap-6">
            <FormError error={plan.error} />
            {open.map((s) => (
              <Panel
                key={s.id}
                title={s.name}
                actions={
                  <div className="flex flex-wrap items-center gap-2">
                    {s.state === 'ACTIVE' ? (
                      <Link href={`/projects/${p.id}?view=board&sprint=${s.id}`} className={buttonStyles({ variant: 'ghost', size: 'sm' })}>
                        Show on board
                      </Link>
                    ) : null}
                    {manage && s.state === 'PLANNED' ? (
                      <ConfirmButton
                        variant="ghost"
                        trigger="Delete"
                        label={`Delete ${s.name}`}
                        title={`Delete ${s.name}?`}
                        description="Its tasks return to the top of the backlog."
                        confirm="Delete sprint"
                        onConfirm={() => save(`/${s.id}`, 'DELETE', undefined, 'Sprint deleted')}
                      />
                    ) : null}
                    {manage ? (
                      <FormDialog
                        trigger="Edit"
                        label={`Edit ${s.name}`}
                        title={`Edit ${s.name}`}
                        submit="Save changes"
                        onSubmit={(v) => save(`/${s.id}`, 'PATCH', v, 'Sprint saved')}
                      >
                        <SprintFields name={s.name} goal={s.goal} startDate={s.startDate} endDate={s.endDate} started={s.state === 'ACTIVE'} />
                      </FormDialog>
                    ) : null}
                    {manage && s.state === 'ACTIVE' ? (
                      <Complete sprint={s} planned={planned} onComplete={(v) => save(`/${s.id}/complete`, 'POST', v, `${s.name} completed`)} />
                    ) : null}
                    {manage && !running ? (
                      <ConfirmButton
                        trigger="Start"
                        label={`Start ${s.name}`}
                        title={`Start ${s.name}?`}
                        description={`It will run from today to ${formatDate(s.endDate)} with ${plural(s.totalTasks - s.doneTasks, 'task')}. What it holds now becomes the starting point of its chart.`}
                        confirm="Start sprint"
                        tone="primary"
                        onConfirm={() => save(`/${s.id}/start`, 'POST', undefined, `${s.name} started`)}
                      />
                    ) : null}
                  </div>
                }
              >
                <div className="grid grid-cols-1 gap-5 border-b border-line p-5">
                  <Summary sprint={s} averagePoints={averagePoints} />
                  {s.state === 'ACTIVE' ? <RunningChart projectId={p.id} id={s.id} /> : null}
                </div>
                {list({ id: s.id, name: s.name }, p.canContribute ? 'No tasks yet. Move some here from the backlog.' : 'No tasks yet.')}
              </Panel>
            ))}
            <Panel
              title="Backlog"
              actions={
                manage ? (
                  <FormDialog
                    trigger={<><Plus aria-hidden /> New sprint</>}
                    title="Plan a sprint"
                    description="A short stretch of work with a goal. You start it when the team is ready."
                    submit="Create sprint"
                    onSubmit={(v) => save('', 'POST', v, 'Sprint created')}
                  >
                    <SprintFields {...suggestSprint(sprints, companyToday())} />
                  </FormDialog>
                ) : null
              }
            >
              <p className="border-b border-line px-5 py-3 text-sm text-muted">Open tasks that are not in a sprint. Keep the most important at the top.</p>
              {list(null, 'The backlog is empty.')}
            </Panel>
            {completed.length ? <Completed projectId={p.id} sprints={completed} averagePoints={averagePoints} /> : null}
          </div>
        );
      }}
    </QueryView>
  );
}

function Summary({ sprint: s, averagePoints }: { sprint: Sprint; averagePoints?: number | null }) {
  const active = s.state === 'ACTIVE';
  return (
    <div className="grid gap-2">
      <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted">
        {active ? <Badge tone="primary">Running</Badge> : null}
        <span>{dates(s)}</span>
        {active ? <span>{timeLeft(s.endDate, companyToday())}</span> : null}
      </p>
      {s.goal ? <p className="max-w-prose break-words whitespace-pre-wrap">{s.goal}</p> : null}
      <p className="text-sm">
        {s.state === 'PLANNED'
          ? `${plural(s.totalPoints, 'point')} in ${plural(s.totalTasks, 'task')}.`
          : `${s.donePoints} of ${plural(s.totalPoints, 'point')} and ${s.doneTasks} of ${plural(s.totalTasks, 'task')} finished.`}
        {s.state === 'PLANNED' && averagePoints ? ` Recent sprints finished ${plural(averagePoints, 'point')} on average.` : ''}
        {s.unestimatedTasks ? <span className="text-warn"> {plural(s.unestimatedTasks, 'task has', 'tasks have')} no points.</span> : null}
      </p>
    </div>
  );
}

function RunningChart({ projectId, id }: { projectId: string; id: string }) {
  return (
    <QueryView query={useSprint(projectId, id)} rows={4}>
      {(report) => <Burndown sprint={report} />}
    </QueryView>
  );
}

function PlanRow({ card, editable, children }: { card: Card; editable: boolean; children: ReactNode }) {
  const refresh = useRefreshWork();
  const size = useMutation({
    mutationFn: (points: number | null) => api(`/tasks/${card.id}`, { method: 'PATCH', body: { points } }),
    onSettled: refresh,
  });
  const shown = size.isPending ? size.variables : card.points;
  return (
    <div className="flex items-start gap-3 px-5 py-3">
      <div className="grid min-w-0 flex-1 gap-1.5">
        <p>
          <span className="mr-2 text-sm text-muted">{card.ref}</span>
          <Link href={`/tasks/${card.ref}`} draggable={false} className="font-medium break-words hover:underline">
            {card.title}
          </Link>
        </p>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm">
          <TaskStatus status={card.status} />
          <Priority value={card.priority} compact />
          <DueDate task={card} />
          <Labels labels={card.labels} />
          {card.assignees.length ? <Assignees people={card.assignees} /> : null}
        </div>
        <FormError error={size.error} />
      </div>
      {editable ? (
        <Select
          aria-label={`Points for ${card.ref}`}
          className="h-8 w-20 shrink-0 pr-1 text-sm"
          value={shown ?? ''}
          onChange={(e) => size.mutate(e.target.value ? Number(e.target.value) : null)}
        >
          <PointsOptions current={card.points} />
        </Select>
      ) : (
        <span className="shrink-0 text-sm text-muted">{card.points === null ? 'No points' : plural(card.points, 'point')}</span>
      )}
      {editable ? <span className="w-7 shrink-0 pt-1">{children}</span> : null}
    </div>
  );
}

function SprintFields({ name, goal, startDate, endDate, started }: {
  name: string;
  goal?: string;
  startDate: string;
  endDate: string;
  started?: boolean;
}) {
  return (
    <>
      <Field label="Name">
        <Input name="name" required minLength={2} maxLength={60} defaultValue={name} />
      </Field>
      <Field label="Goal" hint="What should be true when it ends?">
        <Textarea name="goal" maxLength={500} defaultValue={goal} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        {started ? null : (
          <Field label="First day">
            <Input type="date" name="startDate" required defaultValue={startDate.slice(0, 10)} />
          </Field>
        )}
        <Field label="Last day">
          <Input type="date" name="endDate" required defaultValue={endDate.slice(0, 10)} />
        </Field>
      </div>
    </>
  );
}

function Complete({ sprint: s, planned, onComplete }: { sprint: Sprint; planned: Sprint[]; onComplete: (body: object) => Promise<unknown> }) {
  const unfinished = s.totalTasks - s.doneTasks;
  return (
    <FormDialog
      trigger="Complete"
      label={`Complete ${s.name}`}
      title={`Complete ${s.name}?`}
      description={`${s.doneTasks} of ${plural(s.totalTasks, 'task')} finished. Its record is then fixed, and this cannot be undone.`}
      submit="Complete sprint"
      onSubmit={(v: FormValues) => onComplete({ moveToSprintId: v.moveToSprintId || null })}
    >
      {unfinished ? (
        <Field label={`Move ${plural(unfinished, 'unfinished task')} to`}>
          <Select name="moveToSprintId" defaultValue={planned[0]?.id ?? ''}>
            {planned.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
            <option value="">The backlog</option>
          </Select>
        </Field>
      ) : null}
    </FormDialog>
  );
}

function Completed({ projectId, sprints, averagePoints }: { projectId: string; sprints: Sprint[]; averagePoints: number | null }) {
  return (
    <Panel title="Completed sprints">
      {averagePoints ? (
        <p className="border-b border-line px-5 py-3 text-sm text-muted">
          {sprints.length > 1
            ? `The last ${Math.min(3, sprints.length)} finished ${plural(averagePoints, 'point')} on average.`
            : `The first finished ${plural(averagePoints, 'point')}.`}{' '}
          Use this to decide how much to plan next, not to compare teams or people.
        </p>
      ) : null}
      <Table caption="Completed sprints" head={['Sprint', 'Dates', 'Points at the start', 'Points finished', 'Tasks finished']}>
        {sprints.map((s) => (
          <tr key={s.id}>
            <td className="whitespace-nowrap">
              <Link href={`/projects/${projectId}?view=sprints&sprint=${s.id}`} className="font-medium hover:underline">
                {s.name}
              </Link>
            </td>
            <td className="whitespace-nowrap">{dates(s)}</td>
            <td className="tabular-nums">{s.committedPoints}</td>
            <td className="tabular-nums">{s.donePoints}</td>
            <td className="tabular-nums">
              {s.doneTasks} of {s.totalTasks}
            </td>
          </tr>
        ))}
      </Table>
    </Panel>
  );
}

function SprintRecord({ project, id }: { project: Project; id: string }) {
  return (
    <div className="grid grid-cols-1 gap-6">
      <Link href={`/projects/${project.id}?view=sprints`} className="w-fit text-sm font-medium text-primary underline">
        All sprints
      </Link>
      <QueryView query={useSprint(project.id, id)} rows={6}>
        {(s) => (
          <>
            <Panel title={s.name}>
              <div className="grid grid-cols-1 gap-5 p-5">
                <Summary sprint={s} />
                {s.days.length ? <Burndown sprint={s} /> : null}
              </div>
            </Panel>
            <Panel title={s.state === 'COMPLETED' ? 'Finished in this sprint' : 'Tasks'}>
              {s.tasks.length ? <TaskTable tasks={s.tasks} caption={`Tasks of ${s.name}`} linked hideProject /> : <EmptyState title="No tasks." />}
            </Panel>
          </>
        )}
      </QueryView>
    </div>
  );
}

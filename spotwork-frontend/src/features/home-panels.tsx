'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import { Circle, CircleCheck } from 'lucide-react';
import Link from 'next/link';
import { type ReactNode, useState } from 'react';
import { api, type Schemas } from '@/shared/lib/api';
import { cn } from '@/shared/lib/cn';
import { formatDate, label } from '@/shared/lib/format';
import { useCan, useMe } from '@/shared/lib/session';
import { EmptyState, QueryView } from '@/shared/ui/data';
import { Badge, OrgName, Panel, statusTone } from '@/shared/ui/primitives';
import { toast } from '@/shared/ui/toast';
import { ActivityItems, workActivity } from '@/shared/work/activity';
import { Progress } from '@/shared/work/project-list';
import { DueDate, Priority } from '@/shared/work/task-list';
import { useCreations } from './create';
import { PersonLink } from './person-link';
import { useRefreshWork } from './task-form';

/** Whose work Home shows. */
export interface Scope {
  mine: boolean;
  organisationId: string;
}

export const More = ({ href, children }: { href: string; children: ReactNode }) => (
  <Link href={href} className="text-sm font-medium text-primary underline-offset-2 hover:underline">
    {children}
  </Link>
);

export const projectsHref = ({ mine }: Scope) => (mine ? '/projects?view=mine' : '/projects');
export const homeProjects = ({ mine, organisationId }: Scope) => ({
  queryKey: ['projects', 'home', { mine, organisationId }],
  queryFn: () => api<Schemas['ProjectPageDto']>('/projects', { query: { state: 'OPEN', mine: mine || undefined, organisationId, pageSize: 5 } }),
});

export function ProjectsPanel({ scope }: { scope: Scope }) {
  const projects = useQuery(homeProjects(scope));
  return (
    <Panel title={scope.mine ? 'My projects' : 'Projects'} actions={<More href={projectsHref(scope)}>View all</More>}>
      <QueryView query={projects} rows={5}>
        {({ items }) =>
          items.length ? (
            <ul className="divide-y divide-line">
              {items.map((p) => (
                <li key={p.id} className="grid gap-x-4 gap-y-2 px-5 py-3 sm:grid-cols-[1fr_11.5rem] sm:items-center">
                  <div className="flex min-w-0 gap-3">
                    <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-xs font-bold text-primary dark:text-ink">
                      {p.key.slice(0, 4)}
                    </span>
                    <div className="min-w-0">
                      <Link href={`/projects/${p.id}`} className="block truncate font-semibold hover:underline">
                        {p.name}
                      </Link>
                      <p className="truncate text-sm text-muted">{p.about || p.organisation.name}</p>
                    </div>
                  </div>
                  <div className="grid gap-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs text-muted">
                      <Badge tone={statusTone(p.health)}>{label(p.health)}</Badge>
                      {p.dueDate ? <span className="whitespace-nowrap">{formatDate(p.dueDate)}</span> : null}
                    </div>
                    <Progress project={p} />
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="No open projects here.">A project manager can add you to one.</EmptyState>
          )
        }
      </QueryView>
    </Panel>
  );
}

const SHOW = [
  ['OPEN', 'All open'],
  ['DUE_TODAY', 'Today'],
  ['OVERDUE', 'Overdue'],
  ['UPCOMING', 'Next week'],
] as const;

export function MyTasksPanel({ organisationId }: { organisationId: string }) {
  const me = useMe();
  const [state, setState] = useState<(typeof SHOW)[number][0]>('OPEN');
  const tasks = useQuery({
    queryKey: ['tasks', 'home', { assigneeId: me.id, organisationId, state }],
    queryFn: () => api<Schemas['TaskPageDto']>('/tasks', { query: { assigneeId: me.id, organisationId, state, pageSize: 6 } }),
  });
  return (
    <Panel title="My tasks" actions={<More href={`/tasks?state=${state}`}>View all</More>}>
      <div role="group" aria-label="Which tasks" className="flex flex-wrap gap-1 border-b border-line px-4 py-2">
        {SHOW.map(([value, name]) => (
          <button
            key={value}
            type="button"
            aria-pressed={state === value}
            className={cn('min-h-8 rounded-md px-2.5 text-sm font-medium', state === value ? 'bg-primary-soft text-primary dark:text-ink' : 'text-muted hover:bg-sunken')}
            onClick={() => setState(value)}
          >
            {name}
          </button>
        ))}
      </div>
      <QueryView query={tasks} rows={5}>
        {({ items }) =>
          items.length ? (
            <ul aria-label="My tasks" className="divide-y divide-line">
              {items.map((t) => (
                <li key={t.id} className="flex items-center gap-3 px-5 py-2.5">
                  <Finish task={t} />
                  <div className="min-w-0 flex-1">
                    <Link href={`/tasks/${t.ref}`} className="block truncate font-medium hover:underline">
                      {t.title}
                    </Link>
                    <p className="truncate text-sm text-muted">
                      {t.ref}, {t.project.name}
                    </p>
                  </div>
                  <div className="grid shrink-0 justify-items-end gap-0.5 text-sm">
                    <DueDate task={t} />
                    <Priority value={t.priority} />
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title={state === 'OPEN' ? 'Nothing is assigned to you.' : 'Nothing here.'} />
          )
        }
      </QueryView>
    </Panel>
  );
}

/** Finishes a task where its project lets it go straight to a finished status, and says so where it does not. */
function Finish({ task }: { task: Schemas['TaskCardDto'] }) {
  const refresh = useRefreshWork();
  const finish = useMutation({
    mutationFn: async () => {
      const { moves } = await api<Schemas['TaskDto']>(`/tasks/${task.ref}`);
      const done = moves.find((m) => m.category === 'DONE');
      if (!done) throw new Error(`${task.ref} cannot be finished from “${task.status.name}”. Open it to see its next step.`);
      await api(`/tasks/${task.id}/move`, { method: 'POST', body: { statusId: done.id } });
    },
    onSuccess: async () => {
      await refresh();
      toast(`${task.ref} is finished`);
    },
    onError: (e) => toast(e.message),
  });
  return (
    <button type="button" aria-label={`Finish ${task.ref}`} title="Finish" disabled={finish.isPending} onClick={() => finish.mutate()} className="group flex size-7 shrink-0 items-center justify-center rounded-full text-muted hover:text-good">
      <Circle aria-hidden className="size-5 group-hover:hidden" />
      <CircleCheck aria-hidden className="hidden size-5 group-hover:block" />
    </button>
  );
}

export function ActivityPanel({ scope }: { scope: Scope }) {
  const me = useMe();
  const activity = useQuery(workActivity({ organisationId: scope.organisationId, assigneeId: scope.mine ? me.id : undefined, pageSize: 6 }));
  return (
    <Panel title="Recent activity" actions={<More href="/activity">View all</More>}>
      <QueryView query={activity} rows={5}>
        {({ items }) => (items.length ? <ActivityItems items={items} linked /> : <EmptyState title="Nothing has happened yet." />)}
      </QueryView>
    </Panel>
  );
}

export function ActionsPanel() {
  return (
    <Panel title="Quick actions">
      <ul className="grid grid-cols-2 gap-3 p-5 sm:grid-cols-3">
        {useCreations().map((c) => (
          <li key={c.name}>
            <button type="button" onClick={c.start} className="flex w-full flex-col items-center gap-2 rounded-lg border border-line px-2 py-4 text-sm font-medium hover:border-primary hover:bg-primary-soft">
              <c.icon aria-hidden className="size-5 text-primary" />
              {c.name}
            </button>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

export function LinePanel() {
  const me = useMe();
  const can = useCan();
  const record = useQuery({ queryKey: ['employee', me.id], queryFn: () => api<Schemas['EmployeeDto']>(`/employees/${me.id}`) });
  return (
    <Panel title="Reporting line">
      <QueryView query={record} rows={2}>
        {(r) => (
          <div className="grid gap-4 p-5">
            <div>
              <h3 className="text-sm text-muted">You report to</h3>
              {r.manager ? <PersonLink person={r.manager} plain={!can('employee.read')} /> : <p>Nobody is set</p>}
            </div>
            {r.directReports.length ? (
              <div>
                <h3 className="text-sm text-muted">Reporting to you</h3>
                {r.directReports.map((p) => (
                  <PersonLink key={p.id} person={p} />
                ))}
              </div>
            ) : null}
          </div>
        )}
      </QueryView>
    </Panel>
  );
}

export function PlacesPanel() {
  const me = useMe();
  return (
    <Panel title="Where you work">
      {me.memberships.length ? (
        <ul className="divide-y divide-line">
          {me.memberships.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
              <div>
                <p className="font-medium">
                  <OrgName org={m.organisation} />
                </p>
                <p className="text-sm text-muted">{[m.department?.name, m.team?.name].filter(Boolean).join(', ') || 'Whole organisation'}</p>
              </div>
              {m.isPrimary && me.memberships.length > 1 ? <Badge tone="primary">Primary</Badge> : null}
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title="You are not placed in an organisation yet.">Ask HR to add you.</EmptyState>
      )}
    </Panel>
  );
}

/** Colleagues in the same team, or else the same department or company. */
export function TeamPanel() {
  const me = useMe();
  const primary = me.memberships[0];
  const team = me.memberships.find((m) => m.team)?.team;
  const place = team ? { teamId: team.id } : { departmentId: primary?.department?.id, organisationId: primary?.organisation.id };
  const colleagues = useQuery({
    queryKey: ['employees', 'colleagues', place],
    queryFn: () => api<Schemas['EmployeePageDto']>('/employees', { query: { ...place, pageSize: 10 } }),
  });
  return (
    <Panel title={team ? `${team.name} team` : (primary?.department?.name ?? primary?.organisation.name ?? 'Colleagues')} actions={<More href="/people">All employees</More>}>
      <QueryView query={colleagues}>
        {({ items }) => {
          const others = items.filter((p) => p.id !== me.id);
          return others.length ? (
            <ul className="grid gap-x-6 px-5 py-3 sm:grid-cols-2 2xl:grid-cols-3">
              {others.map((p) => (
                <li key={p.id} className="min-w-0">
                  <PersonLink person={p} />
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="Nobody else is here yet." />
          );
        }}
      </QueryView>
    </Panel>
  );
}

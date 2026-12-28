'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { type ComponentType, type ReactNode, useDeferredValue, useState } from 'react';
import { api, type Schemas } from '../lib/api';
import { formatDate, fullName, label } from '../lib/format';
import { cn } from '../lib/cn';
import { EmptyState, Pager, QueryView, Table } from '../ui/data';
import { Field, Input, Select } from '../ui/form';
import { Badge, OrgName, Panel, pick, statusTone } from '../ui/primitives';

type Project = Schemas['ProjectSummaryDto'];
export type ProjectState = 'OPEN' | 'CLOSED' | 'ARCHIVED';
export type Health = Schemas['ProjectHealth'];

const BAR = { ON_TRACK: 'bg-(--work-completed)', AT_RISK: 'bg-(--work-pending)', OFF_TRACK: 'bg-bad' };

/** White letters stay readable on every one of these. */
const TILES = ['#7a4bd6', '#14719f', '#b45309', '#2262ea', '#0b7a53', '#be3455'];
export const tileColour = (project: { key: string }) => pick(TILES, project.key);
/** What marks a project wherever it is listed. */
export function ProjectTile({ project, className }: { project: { key: string }; className?: string }) {
  return (
    <span aria-hidden className={cn('flex size-9 shrink-0 items-center justify-center rounded-lg text-xs font-bold text-white', className)} style={{ backgroundColor: tileColour(project) }}>
      {project.key.slice(0, 3)}
    </span>
  );
}
/** The share of a project's tasks that are finished. Null when it has none. */
export const shareDone = (p: Pick<Project, 'openTasks' | 'doneTasks'>) => (p.openTasks + p.doneTasks ? Math.round((p.doneTasks / (p.openTasks + p.doneTasks)) * 100) : null);
export function ProjectBar({ project, className }: { project: Pick<Project, 'key' | 'openTasks' | 'doneTasks'>; className?: string }) {
  return (
    <span aria-hidden className={cn('block h-2 min-w-5 overflow-hidden rounded-full bg-sunken', className)}>
      <span className="block h-full rounded-full" style={{ width: `${shareDone(project) ?? 0}%`, backgroundColor: tileColour(project) }} />
    </span>
  );
}

function ProjectCards({ items, href, Mark }: { items: Project[]; href: (project: Project) => string; Mark?: ComponentType<{ project: Project }> }) {
  return (
    <ul aria-label="Projects" className="grid gap-3.5 border-t border-line bg-canvas p-3.5 grid-cols-[repeat(auto-fill,minmax(min(100%,17rem),1fr))]">
      {items.map((p) => (
        <li key={p.id} className="flex min-w-0 flex-col rounded-lg border border-line bg-surface p-4 shadow-card">
          <div className="flex items-center gap-2">
            <ProjectTile project={p} />
            <span className="mr-auto text-xs text-muted">{p.key}</span>
            <Badge tone={p.status === 'ACTIVE' ? 'primary' : 'neutral'}>{label(p.status)}</Badge>
            {Mark ? <Mark project={p} /> : null}
          </div>
          <h2 className="mt-3 text-base font-semibold tracking-tight">
            <Link href={href(p)} className="hover:text-primary hover:underline">
              {p.name}
            </Link>
          </h2>
          <p className="mt-1 mb-4 line-clamp-2 min-h-9 text-sm text-muted">{[p.about, p.organisation.name, p.departmentName].filter(Boolean).join(' · ')}</p>
          <p className="mt-auto flex items-center justify-between text-sm">
            <span className="text-muted">Project progress</span>
            <strong className="font-semibold tabular-nums">{shareDone(p) === null ? 'No tasks yet' : `${shareDone(p)}%`}</strong>
          </p>
          <ProjectBar project={p} className="mt-2" />
          <div className="mt-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-t border-line pt-3 text-xs text-muted">
            <span>
              {p.doneTasks} of {p.openTasks + p.doneTasks} tasks done
              {p.overdueTasks ? <span className="font-semibold text-bad">, {p.overdueTasks} overdue</span> : null}
            </span>
            <Badge tone={statusTone(p.health)}>{label(p.health)}</Badge>
          </div>
          <p className="mt-2 text-xs text-muted">{[p.owner && `Led by ${fullName(p.owner)}`, p.dueDate && `due ${formatDate(p.dueDate)}`].filter(Boolean).join(', ')}</p>
        </li>
      ))}
    </ul>
  );
}

/** Finished tasks as a share of all that were not cancelled. The bar takes the colour of the health named beside it. */
export function Progress({ project }: { project: Pick<Project, 'openTasks' | 'doneTasks' | 'overdueTasks'> & { health?: Health } }) {
  const total = project.openTasks + project.doneTasks;
  if (!total) return <span className="text-muted">No tasks yet</span>;
  return (
    <span className="grid min-w-36 gap-1">
      <span className="text-sm">
        {project.doneTasks} of {total} done
        {project.overdueTasks ? <span className="font-semibold text-bad">, {project.overdueTasks} overdue</span> : null}
      </span>
      <span aria-hidden className="block h-1.5 overflow-hidden rounded-full bg-sunken">
        <span className={cn('block h-full rounded-full', project.health ? BAR[project.health] : 'bg-primary')} style={{ width: `${(project.doneTasks / total) * 100}%` }} />
      </span>
    </span>
  );
}

/** A searchable, paged list. Remount it with a new `key` to start from different filters. */
export function ProjectList({ organisationId, departmentId, only, href, initialState = 'OPEN', initialHealth = '', empty, Mark, cards }: {
  organisationId: string;
  /** Its projects, and those its people have tasks in. */
  departmentId?: string;
  only?: { mine?: boolean; favourite?: boolean };
  /** Something to do with a project, before its name. */
  Mark?: ComponentType<{ project: Project }>;
  /** Where a project's name leads. */
  href: (project: Project) => string;
  initialState?: ProjectState;
  initialHealth?: Health | '';
  empty: ReactNode;
  /** Cards in place of a table. */
  cards?: boolean;
}) {
  const [state, setState] = useState<ProjectState>(initialState);
  const [health, setHealth] = useState<Health | ''>(initialHealth);
  const [search, setSearch] = useState('');
  const term = useDeferredValue(search.trim());
  const [paging, setPaging] = useState({ key: '', page: 1 });
  const key = JSON.stringify([organisationId, departmentId, only, state, health, term]);
  const page = paging.key === key ? paging.page : 1;
  const projects = useQuery({
    queryKey: ['projects', { organisationId, departmentId, ...only, state, health, term, page }],
    queryFn: () => api<Schemas['ProjectPageDto']>('/projects', { query: { organisationId, departmentId, ...only, state, health, search: term, page } }),
    placeholderData: keepPreviousData,
  });
  return (
    <Panel>
      <div className="grid gap-4 p-5 sm:grid-cols-[2fr_1fr_1fr] lg:max-w-3xl">
        <Field label="Find a project">
          <Input type="search" placeholder="Name or key" value={search} onChange={(e) => setSearch(e.target.value)} />
        </Field>
        <Field label="Show">
          <Select value={state} onChange={(e) => setState(e.target.value as ProjectState)}>
            <option value="OPEN">Open</option>
            <option value="CLOSED">Finished or cancelled</option>
            <option value="ARCHIVED">Archived</option>
          </Select>
        </Field>
        <Field label="Health">
          <Select value={health} onChange={(e) => setHealth(e.target.value as Health | '')}>
            <option value="">Any</option>
            {(['ON_TRACK', 'AT_RISK', 'OFF_TRACK'] as const).map((h) => (
              <option key={h} value={h}>
                {label(h)}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <QueryView query={projects} rows={5}>
        {(data) =>
          data.items.length ? (
            <>
              {cards ? <ProjectCards items={data.items} href={href} Mark={Mark} /> : <Table caption="Projects" head={['Project', 'Organisation', 'Owner', 'Stage', 'Health', 'Progress', 'Due']}>
                {data.items.map((p) => (
                  <tr key={p.id}>
                    <td className="min-w-52">
                      <div className="flex items-center gap-1.5">
                        {Mark ? <Mark project={p} /> : null}
                        <div>
                          <span className="block text-sm text-muted">{p.key}</span>
                          <Link href={href(p)} className="font-medium hover:underline">
                            {p.name}
                          </Link>
                        </div>
                      </div>
                    </td>
                    <td className="whitespace-nowrap">
                      <OrgName org={p.organisation} />
                      {p.departmentName ? <span className="block text-sm text-muted">{p.departmentName}</span> : null}
                    </td>
                    <td className="whitespace-nowrap">{p.owner ? fullName(p.owner) : null}</td>
                    <td className="whitespace-nowrap">{label(p.status)}</td>
                    <td>
                      <Badge tone={statusTone(p.health)}>{label(p.health)}</Badge>
                    </td>
                    <td>
                      <Progress project={p} />
                    </td>
                    <td className="whitespace-nowrap">{p.dueDate ? formatDate(p.dueDate) : null}</td>
                  </tr>
                ))}
              </Table>}
              <Pager {...data} noun={['project', 'projects']} onPage={(n) => setPaging({ key, page: n })} />
            </>
          ) : term || health || departmentId || state !== 'OPEN' ? (
            <EmptyState title="No projects match." />
          ) : (
            empty
          )
        }
      </QueryView>
    </Panel>
  );
}

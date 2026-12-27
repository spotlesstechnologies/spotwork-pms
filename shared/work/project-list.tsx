'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { type ComponentType, type ReactNode, useDeferredValue, useState } from 'react';
import { api, type Schemas } from '../lib/api';
import { formatDate, fullName, label } from '../lib/format';
import { cn } from '../lib/cn';
import { EmptyState, Pager, QueryView, Table } from '../ui/data';
import { Field, Input, Select } from '../ui/form';
import { Badge, OrgName, Panel, statusTone } from '../ui/primitives';

type Project = Schemas['ProjectSummaryDto'];
export type ProjectState = 'OPEN' | 'CLOSED' | 'ARCHIVED';
export type Health = Schemas['ProjectHealth'];

const BAR = { ON_TRACK: 'bg-(--work-completed)', AT_RISK: 'bg-(--work-pending)', OFF_TRACK: 'bg-bad' };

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
export function ProjectList({ organisationId, only, href, initialState = 'OPEN', initialHealth = '', empty, Mark }: {
  organisationId: string;
  only?: { mine?: boolean; favourite?: boolean };
  /** Something to do with a project, before its name. */
  Mark?: ComponentType<{ project: Project }>;
  /** Where a project's name leads. */
  href: (project: Project) => string;
  initialState?: ProjectState;
  initialHealth?: Health | '';
  empty: ReactNode;
}) {
  const [state, setState] = useState<ProjectState>(initialState);
  const [health, setHealth] = useState<Health | ''>(initialHealth);
  const [search, setSearch] = useState('');
  const term = useDeferredValue(search.trim());
  const [paging, setPaging] = useState({ key: '', page: 1 });
  const key = JSON.stringify([organisationId, only, state, health, term]);
  const page = paging.key === key ? paging.page : 1;
  const projects = useQuery({
    queryKey: ['projects', { organisationId, ...only, state, health, term, page }],
    queryFn: () => api<Schemas['ProjectPageDto']>('/projects', { query: { organisationId, ...only, state, health, search: term, page } }),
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
              <Table caption="Projects" head={['Project', 'Organisation', 'Owner', 'Stage', 'Health', 'Progress', 'Due']}>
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
              </Table>
              <Pager {...data} noun={['project', 'projects']} onPage={(n) => setPaging({ key, page: n })} />
            </>
          ) : term || health || state !== 'OPEN' ? (
            <EmptyState title="No projects match." />
          ) : (
            empty
          )
        }
      </QueryView>
    </Panel>
  );
}

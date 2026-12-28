'use client';

import { useQueries, useQuery } from '@tanstack/react-query';
import { Building2, CalendarClock, CircleCheckBig, FolderKanban, ListChecks, Users } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { api, type Schemas } from '@/shared/lib/api';
import { cn } from '@/shared/lib/cn';
import { fullName, label, plural } from '@/shared/lib/format';
import { usePreferences } from '@/shared/lib/preferences';
import { useCan } from '@/shared/lib/session';
import { useOrganisationFilter, useOrganisations } from '@/shared/shell/app-shell';
import { NavGroup } from '@/shared/shell/sidebar';
import { EmptyState, QueryView } from '@/shared/ui/data';
import { Avatar, Badge, buttonStyles, PageHeader, Panel } from '@/shared/ui/primitives';
import { ProjectList } from '@/shared/work/project-list';
import { groupCount, StatCard, taskSummary, useTaskSummary, WorkStatus } from '@/shared/work/summary';
import { TaskList } from '@/shared/work/task-list';

type Organisation = Schemas['OrganisationDto'];

/** Always beside the name of the company, in the colour chosen for it. */
export function OrgTile({ org, className }: { org: { name: string; colour: string }; className?: string }) {
  return (
    <span aria-hidden className={cn('flex size-9 shrink-0 items-center justify-center rounded-lg text-white', className)} style={{ backgroundColor: org.colour }}>
      <Building2 className="size-4.5" />
    </span>
  );
}

const about = (o: Organisation) => `${label(o.type)}, ${plural(o.peopleCount, 'person', 'people')}`;

/** Below the navigation. */
export function GroupCompanies() {
  const companies = useOrganisations().data?.filter((o) => o.type !== 'PARENT' && !o.archived) ?? [];
  if (!companies.length) return null;
  return (
    <NavGroup title="Group companies">
      {companies.map((o) => (
        <li key={o.id}>
          <Link href={`/organisations/${o.id}`} className="flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm text-nav-muted hover:bg-white/8 hover:text-nav-ink">
            <OrgTile org={o} className="size-8" />
            <span className="grid min-w-0 leading-snug">
              <strong className="truncate font-semibold">{o.name}</strong>
              <span className="truncate text-xs">{about(o)}</span>
            </span>
          </Link>
        </li>
      ))}
    </NavGroup>
  );
}

/** Companies with the share of their tasks that are finished. The API counts each one. */
function useProgress(companies: Organisation[]) {
  const enabled = useCan()('project.read');
  const summaries = useQueries({ queries: companies.map((o) => ({ ...taskSummary({ organisationId: o.id }), enabled })) });
  return companies.map((company, i) => {
    const s = summaries[i]?.data;
    return { company, overdue: s?.overdue, share: s?.total ? Math.round((groupCount(s, 'COMPLETED')! / s.total) * 100) : null, loaded: Boolean(s) };
  });
}
type Progress = ReturnType<typeof useProgress>[number];

const Bar = ({ p, className }: { p: Progress; className?: string }) => (
  <span aria-hidden className={cn('block h-2 overflow-hidden rounded-full bg-sunken', className)}>
    <span className="block h-full rounded-full" style={{ width: `${p.share ?? 0}%`, backgroundColor: p.company.colour }} />
  </span>
);
const Late = ({ p }: { p: Progress }) =>
  !p.loaded ? null : p.overdue ? <Badge tone="warn">{p.overdue} overdue</Badge> : <Badge tone={p.share === null ? 'neutral' : 'good'}>{p.share === null ? 'No tasks' : 'Nothing late'}</Badge>;

export function BusinessUnits() {
  const chosen = useOrganisationFilter();
  const organisations = useOrganisations();
  const open = organisations.data?.filter((o) => !o.archived && (chosen ? o.id === chosen : o.type !== 'PARENT')) ?? [];
  const rows = useProgress(open);
  return (
    <Panel title="Business Units Overview" icon={Building2} actions={<Link href="/organisations" className={more}>View all <span aria-hidden>→</span></Link>}>
      <QueryView query={organisations} rows={5}>
        {() =>
          rows.length ? (
            <ul aria-label="Business units" className="divide-y divide-line px-4">
              {rows.map((p) => (
                <li key={p.company.id}>
                  <Link href={`/organisations/${p.company.id}`} className="grid grid-cols-[2.25rem_minmax(0,1fr)_minmax(2.5rem,6rem)_2.5rem] items-center gap-2.5 py-2.5 text-sm hover:text-primary sm:grid-cols-[2.25rem_minmax(0,1fr)_minmax(2.5rem,6rem)_2.5rem_6.5rem]">
                    <OrgTile org={p.company} />
                    <span className="min-w-0">
                      <strong className="block truncate font-semibold">{p.company.name}</strong>
                      <span className="block truncate text-xs text-muted">{about(p.company)}</span>
                    </span>
                    <Bar p={p} />
                    <span className="text-right font-semibold tabular-nums">
                      {p.share === null ? '' : `${p.share}%`}
                      <span className="sr-only"> of tasks finished</span>
                    </span>
                    <span className="max-sm:sr-only">
                      <Late p={p} />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="No companies are visible to you." />
          )
        }
      </QueryView>
    </Panel>
  );
}
export const more = 'text-sm font-semibold text-primary underline-offset-2 hover:underline';

/** One card for each company, above the table where they are changed. */
export function CompanyCards({ companies, actions }: { companies: Organisation[]; actions?: (company: Organisation) => ReactNode }) {
  const rows = useProgress(companies);
  return (
    <ul aria-label="Companies" className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
      {rows.map((p) => (
        <li key={p.company.id} className="flex min-w-0 flex-col rounded-lg border border-line bg-surface p-4 shadow-card">
          <div className="flex items-center justify-between gap-2">
            <OrgTile org={p.company} />
            <Badge tone={p.company.archived ? 'neutral' : 'good'}>{p.company.archived ? 'Archived' : 'Active'}</Badge>
          </div>
          <h2 className="mt-3 text-base font-semibold tracking-tight">
            <Link href={`/organisations/${p.company.id}`} className="hover:text-primary hover:underline">
              {p.company.name}
            </Link>
          </h2>
          <p className="mt-1 mb-4 text-sm text-muted">{label(p.company.type)}</p>
          {p.loaded ? (
            <>
              <p className="mt-auto flex items-center justify-between text-sm">
                <span className="text-muted">Tasks finished</span>
                <strong className="font-semibold tabular-nums">{p.share === null ? 'No tasks yet' : `${p.share}%`}</strong>
              </p>
              <Bar p={p} className="mt-2" />
            </>
          ) : null}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 text-xs text-muted">
            <span>
              {plural(p.company.departmentCount, 'department')}, {plural(p.company.peopleCount, 'person', 'people')}
            </span>
            {actions?.(p.company)}
          </div>
        </li>
      ))}
    </ul>
  );
}

export function Company({ id }: { id: string }) {
  const can = useCan();
  const setOrganisation = usePreferences((s) => s.setOrganisation);
  const organisations = useOrganisations();
  const work = can('project.read');
  const delivery = useQuery({
    queryKey: ['projects', 'delivery', { organisationId: id }],
    queryFn: () => api<Schemas['DeliverySummaryDto']>('/projects/delivery', { query: { organisationId: id } }),
    enabled: work,
  });
  return (
    <QueryView query={organisations}>
      {(all) => {
        const o = all.find((x) => x.id === id);
        if (!o) return <EmptyState title="This company was not found." />;
        // The lists behind the figures follow the switcher, so opening one chooses this company there.
        const only = () => setOrganisation(o.id);
        return (
          <>
            <PageHeader
              title={<span className="flex items-center gap-3"><OrgTile org={o} /> {o.name}</span>}
              description={[label(o.type), all.find((p) => p.id === o.parentId)?.name].filter(Boolean).join(' of ')}
              actions={<Link href="/organisations" className={buttonStyles({ variant: 'secondary' })}>All companies</Link>}
            />
            <div className="grid grid-cols-1 gap-3.5">
              <section aria-label="Figures" onClickCapture={only} className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
                <StatCard name="Employees" value={o.peopleCount} href="/employees" icon={Users} />
                {work ? <CompanyFigures id={id} delivery={delivery.isError ? null : delivery.data} /> : null}
              </section>
              {work ? (
                <>
                  <div className="grid grid-cols-1 gap-3.5 xl:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
                    <div className="grid min-w-0 content-start gap-3.5">
                      <ProjectList cards organisationId={id} href={(p) => `/projects/${p.id}`} empty={<EmptyState title="There are no open projects here." />} />
                      <div onClickCapture={(e) => (e.target instanceof Element && e.target.closest('a') ? only() : undefined)}>
                        <WorkStatus title="Tasks by status" scope={{ organisationId: id }} href={(g) => `/tasks?state=${g}`} />
                      </div>
                    </div>
                    <div className="min-w-0"><People organisationId={id} /></div>
                  </div>
                  <TaskList scope={{ organisationId: id }} caption="Tasks" linked />
                </>
              ) : (
                <People organisationId={id} />
              )}
            </div>
          </>
        );
      }}
    </QueryView>
  );
}

function CompanyFigures({ id, delivery: d }: { id: string; delivery: Schemas['DeliverySummaryDto'] | null | undefined }) {
  const summary = useTaskSummary({ organisationId: id });
  const done = summary.isError ? null : groupCount(summary.data, 'COMPLETED');
  return (
    <>
      <StatCard name="Open projects" value={d && d.openProjects} href="/projects?state=OPEN" icon={FolderKanban} tone="violet" />
      <StatCard name="Open tasks" value={d && d.openTasks} href="/tasks?state=OPEN" icon={ListChecks} />
      <StatCard name="Completed tasks" value={done} href="/tasks?state=COMPLETED" icon={CircleCheckBig} tone="good" />
      <StatCard name="Overdue tasks" value={d && d.overdueTasks} href="/tasks?state=OVERDUE" icon={CalendarClock} tone="bad" />
    </>
  );
}

export const somePeople = (organisationId: string, pageSize: number, departmentId?: string) => ({
  queryKey: ['employees', 'some', { organisationId, departmentId, pageSize }],
  queryFn: () => api<Schemas['EmployeePageDto']>('/employees', { query: { organisationId, departmentId, pageSize, status: 'ACTIVE' } }),
});

function People({ organisationId }: { organisationId: string }) {
  const people = useQuery(somePeople(organisationId, 8));
  return (
    <Panel title="Workforce" icon={Users}>
      <QueryView query={people} rows={4}>
        {({ items, total }) =>
          items.length ? (
            <ul className="divide-y divide-line">
              {items.map((p) => (
                <li key={p.id}>
                  <Link href={`/employees/${p.id}`} className="flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-canvas">
                    <Avatar person={p} tinted className="size-8 text-xs" />
                    <span className="min-w-0">
                      <strong className="block truncate font-semibold">{fullName(p)}</strong>
                      <span className="block truncate text-xs text-muted">{p.jobTitle}</span>
                    </span>
                  </Link>
                </li>
              ))}
              {total > items.length ? <li className="px-4 py-2.5 text-xs text-muted">And {total - items.length} more</li> : null}
            </ul>
          ) : (
            <EmptyState title="Nobody works here yet." />
          )
        }
      </QueryView>
    </Panel>
  );
}

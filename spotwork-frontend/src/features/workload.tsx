'use client';

import { useQuery } from '@tanstack/react-query';
import { api, type Schemas } from '@/shared/lib/api';
import { fullName, plural } from '@/shared/lib/format';
import { useOrganisationFilter } from '@/shared/shell/app-shell';
import { EmptyState, QueryView, Table } from '@/shared/ui/data';
import { Avatar, PageHeader, Panel } from '@/shared/ui/primitives';

export function Workload() {
  const organisationId = useOrganisationFilter();
  return (
    <>
      <PageHeader title="Workload" description="How open work is shared among the people of your projects. It helps to spread tasks fairly, and says nothing about how well anyone works." />
      <Panel>
        <WorkloadTable organisationId={organisationId} />
      </Panel>
    </>
  );
}

export function WorkloadTable({ organisationId, projectId }: { organisationId?: string; projectId?: string }) {
  const load = useQuery({
    // Refreshed with the lists of tasks.
    queryKey: ['tasks', 'workload', { organisationId, projectId }],
    queryFn: () => api<Schemas['WorkloadListDto']>('/projects/workload', { query: { organisationId, projectId } }),
  });
  return (
    <QueryView query={load} rows={5}>
      {({ items }) => {
        if (!items.length) return <EmptyState title="Nobody is on an open project here." />;
        // Without any estimates, the number of tasks is all there is to compare.
        const byHours = items.some((i) => i.hours);
        const size = (i: (typeof items)[number]) => (byHours ? i.hours : i.openTasks);
        const most = Math.max(1, ...items.map(size));
        return (
          <>
            <Table caption="Workload" head={['Person', byHours ? 'Estimated hours' : 'Share of work', 'Open', 'Due in 7 days', 'Overdue']}>
              {items.map((i) => (
                <tr key={i.person.id}>
                  <td>
                    <span className="flex min-w-44 items-center gap-2.5">
                      <Avatar person={i.person} tinted className="size-8 text-xs" />
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold">{fullName(i.person)}</span>
                        {projectId ? null : <span className="block text-xs text-muted">{plural(i.projects, 'project')}</span>}
                      </span>
                    </span>
                  </td>
                  <td className="w-2/5">
                    <span className="flex min-w-36 items-center gap-2.5">
                      <span aria-hidden className="h-2 flex-1 overflow-hidden rounded-full bg-sunken">
                        <span className="block h-full rounded-full bg-primary" style={{ width: `${(size(i) / most) * 100}%` }} />
                      </span>
                      <span className="w-14 text-right text-sm tabular-nums">{byHours ? `${i.hours} h` : i.openTasks}</span>
                    </span>
                    {byHours && i.withoutEstimate ? <span className="block text-xs text-muted">{plural(i.withoutEstimate, 'more task')} without an estimate</span> : null}
                  </td>
                  <td className="tabular-nums">{i.openTasks}</td>
                  <td className="tabular-nums">{i.dueThisWeek}</td>
                  <td className={i.overdueTasks ? 'font-semibold text-bad tabular-nums' : 'tabular-nums'}>{i.overdueTasks}</td>
                </tr>
              ))}
            </Table>
            <p className="border-t border-line px-4 py-2.5 text-xs text-muted">A task given to several people is divided equally in the hours, and counted once for each of them in the other columns.</p>
          </>
        );
      }}
    </QueryView>
  );
}

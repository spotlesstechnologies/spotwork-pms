'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { api, type Schemas } from '@/shared/lib/api';
import { label } from '@/shared/lib/format';
import { usePreferences } from '@/shared/lib/preferences';
import { useOrganisationFilter } from '@/shared/shell/app-shell';
import { EmptyState, QueryView, Table } from '@/shared/ui/data';
import { OrgName, Panel } from '@/shared/ui/primitives';

/** Every figure links to the list it counts. Both follow the organisation switcher. */
export function Delivery() {
  const organisationId = useOrganisationFilter();
  const chooseOrganisation = usePreferences((s) => s.setOrganisation);
  const delivery = useQuery({
    queryKey: ['projects', 'delivery', { organisationId }],
    queryFn: () => api<Schemas['DeliverySummaryDto']>('/projects/delivery', { query: { organisationId } }),
  });
  return (
    <Panel title="Delivery">
      <QueryView query={delivery} rows={3}>
        {(d) => {
          if (!d.byOrganisation.length) return <EmptyState title="There are no projects here yet." />;
          const health = (h: Schemas['ProjectHealth']) => d.byHealth.find((x) => x.health === h)?.count ?? 0;
          const figures: [string, number, string][] = [
            ['Open projects', d.openProjects, '/projects?state=OPEN'],
            [label('AT_RISK'), health('AT_RISK'), '/projects?state=OPEN&health=AT_RISK'],
            [label('OFF_TRACK'), health('OFF_TRACK'), '/projects?state=OPEN&health=OFF_TRACK'],
            ['Open tasks', d.openTasks, '/tasks?state=OPEN'],
            ['Overdue tasks', d.overdueTasks, '/tasks?state=OVERDUE'],
            ['Tasks nobody has', d.unassignedTasks, '/tasks?state=UNASSIGNED'],
            ['High risks', d.highRisks, '/risks?level=HIGH'],
          ];
          const cell = 'font-medium text-primary underline tabular-nums';
          return (
            <>
              <dl className="grid grid-cols-2 gap-px border-b border-line bg-line sm:grid-cols-3 lg:grid-cols-4">
                {figures.map(([name, value, href]) => (
                  <div key={name} className="flex flex-col bg-surface px-5 py-4">
                    <dt className="text-sm text-muted">{name}</dt>
                    <dd>
                      <Link href={href} className="text-2xl font-bold tabular-nums hover:underline">
                        {value}
                        <span className="sr-only">, open the list</span>
                      </Link>
                    </dd>
                  </div>
                ))}
              </dl>
              <Table caption="Delivery by organisation" head={['Organisation', 'Open projects', 'Open tasks', 'Overdue tasks']}>
                {d.byOrganisation.map((o) => {
                  const only = () => chooseOrganisation(o.id);
                  return (
                    <tr key={o.id}>
                      <td>
                        <OrgName org={o} />
                      </td>
                      <td>
                        <Link href="/projects?state=OPEN" onClick={only} className={cell}>
                          {o.openProjects}
                          <span className="sr-only"> open projects in {o.name}</span>
                        </Link>
                      </td>
                      <td>
                        <Link href="/tasks?state=OPEN" onClick={only} className={cell}>
                          {o.openTasks}
                          <span className="sr-only"> open tasks in {o.name}</span>
                        </Link>
                      </td>
                      <td>
                        <Link href="/tasks?state=OVERDUE" onClick={only} className={cell}>
                          {o.overdueTasks}
                          <span className="sr-only"> overdue tasks in {o.name}</span>
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </Table>
            </>
          );
        }}
      </QueryView>
    </Panel>
  );
}

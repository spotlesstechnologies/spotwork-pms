'use client';

import { useQuery } from '@tanstack/react-query';
import { CalendarClock, CircleAlert, CircleDashed, FolderKanban, ListChecks, OctagonAlert, TriangleAlert, Users } from 'lucide-react';
import Link from 'next/link';
import type { ComponentProps } from 'react';
import { api, type Schemas } from '@/shared/lib/api';
import { label } from '@/shared/lib/format';
import { usePreferences } from '@/shared/lib/preferences';
import { useOrganisationFilter } from '@/shared/shell/app-shell';
import { EmptyState, QueryView, Table } from '@/shared/ui/data';
import { OrgName, Panel } from '@/shared/ui/primitives';
import { StatCard } from '@/shared/work/summary';

function useDelivery() {
  const organisationId = useOrganisationFilter();
  return useQuery({
    queryKey: ['projects', 'delivery', { organisationId }],
    queryFn: () => api<Schemas['DeliverySummaryDto']>('/projects/delivery', { query: { organisationId } }),
  });
}

/** Every figure opens the list it counts. All but the number of people follow the organisation switcher. */
export function Figures({ people }: { people?: { count: number; joined: number } }) {
  const { data: d, isError } = useDelivery();
  const of = (n: number | undefined) => (isError && !d ? null : n);
  const health = (h: Schemas['ProjectHealth']) => of(d && (d.byHealth.find((x) => x.health === h)?.count ?? 0));
  const cards: ComponentProps<typeof StatCard>[] = [
    { name: 'Open projects', value: of(d?.openProjects), href: '/projects?state=OPEN', icon: FolderKanban, tone: 'violet' },
    { name: label('AT_RISK'), value: health('AT_RISK'), href: '/projects?state=OPEN&health=AT_RISK', icon: TriangleAlert, tone: 'warn', note: 'Open projects' },
    { name: label('OFF_TRACK'), value: health('OFF_TRACK'), href: '/projects?state=OPEN&health=OFF_TRACK', icon: OctagonAlert, tone: 'bad', note: 'Open projects' },
    { name: 'Open tasks', value: of(d?.openTasks), href: '/tasks?state=OPEN', icon: ListChecks },
    { name: 'Overdue tasks', value: of(d?.overdueTasks), href: '/tasks?state=OVERDUE', icon: CalendarClock, tone: 'bad' },
    { name: 'Tasks nobody has', value: of(d?.unassignedTasks), href: '/tasks?state=UNASSIGNED', icon: CircleDashed, tone: 'neutral' },
    { name: 'High risks', value: of(d?.highRisks), href: '/risks?level=HIGH', icon: CircleAlert, tone: 'warn' },
    ...(people ? [{ name: 'Employees', value: people.count, href: '/employees', icon: Users, tone: 'good' as const, note: `${people.joined} joined in the last 30 days` }] : []),
  ];
  return (
    <section aria-label="Figures" className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
      {cards.map((c) => (
        <StatCard key={c.name} {...c} />
      ))}
    </section>
  );
}

export function DeliveryByOrganisation() {
  const chooseOrganisation = usePreferences((s) => s.setOrganisation);
  const cell = 'font-medium text-primary underline tabular-nums';
  return (
    <Panel title="Delivery by organisation">
      <QueryView query={useDelivery()} rows={3}>
        {(d) =>
          d.byOrganisation.length ? (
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
          ) : (
            <EmptyState title="There are no projects here yet." />
          )
        }
      </QueryView>
    </Panel>
  );
}

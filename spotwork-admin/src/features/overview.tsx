'use client';

import { useQuery } from '@tanstack/react-query';
import { Landmark } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { api, type Schemas } from '@/shared/lib/api';
import { companyToday, formatDay, label } from '@/shared/lib/format';
import { useMe } from '@/shared/lib/session';
import { weekNumber } from '@/shared/lib/share';
import { useOrganisationFilter } from '@/shared/shell/app-shell';
import { EmptyState, QueryView, Table } from '@/shared/ui/data';
import { OrgName, Panel } from '@/shared/ui/primitives';
import { ActivityItems, workActivity } from '@/shared/work/activity';
import { WorkStatus } from '@/shared/work/summary';
import { DeliveryByOrganisation, Figures } from './delivery';
import { Trends } from './trends';

const more = 'text-sm font-medium text-primary underline-offset-2 hover:underline';

export function Overview() {
  const me = useMe();
  const today = companyToday();
  const organisationId = useOrganisationFilter();
  const overview = useQuery({
    queryKey: ['executive-overview'],
    queryFn: () => api<Schemas['ExecutiveOverviewDto']>('/executive/overview'),
  });
  return (
    <div className="grid gap-5 [&_section]:min-w-0">
      <section aria-label="Welcome" className="banner rounded-lg border-l-4 border-spot px-6 py-6 sm:px-7">
        <h1 className="text-2xl font-bold tracking-tight">Executive overview</h1>
        <p className="mt-1">Delivery, people and structure across every company.</p>
        <p className="mt-3 text-sm">
          {me.firstName}, {me.jobTitle}. {formatDay(today)}, week {weekNumber(today)}.
        </p>
      </section>
      <QueryView query={overview} rows={8}>
        {(o) => {
          const count = (status: string) => o.byStatus.find((s) => s.status === status)?.count ?? 0;
          const gaps: [number, string, string][] = [
            [count('INVITED'), 'invitation not accepted', 'invitations not accepted'],
            [count('SUSPENDED'), 'suspended account', 'suspended accounts'],
            [o.byDepartment.filter((d) => !d.hasHead).length, 'department without a head', 'departments without a head'],
            [o.withoutManager, 'person without a manager', 'people without a manager'],
            [o.withoutDepartment, 'person outside any department', 'people outside any department'],
          ];
          return (
            <>
              <Figures people={{ count: o.people, joined: o.joinedLast30Days }} />
              <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
                <div className="min-w-0 xl:col-span-4 [&>section]:h-full">
                  <WorkStatus title="Tasks by status" note="Everyone" scope={{ organisationId }} href={(g) => `/tasks?state=${g}`} />
                </div>
                <div className="min-w-0 xl:col-span-8 [&>section]:h-full">
                  <Trends />
                </div>
                <div className="min-w-0 grid content-start gap-5 xl:col-span-7">
                  <DeliveryByOrganisation />
                  {/* Shown in place of figures until a finance system supplies verified ones. */}
                  <Panel title="Revenue and expenses">
                    <div className="flex gap-4 p-5">
                      <Landmark aria-hidden className="size-6 shrink-0 text-muted" />
                      <div>
                        <p className="font-medium">Not available</p>
                        <p className="mt-0.5 text-muted">No verified financial data is connected to SpotWork, so it has nothing to show here.</p>
                      </div>
                    </div>
                  </Panel>
                </div>
                <div className="min-w-0 xl:col-span-5 [&>section]:h-full">
                  <Latest organisationId={organisationId} />
                </div>
                <Panel title="Workforce" className="xl:col-span-3">
                  <div className="p-5">
                    <p className="text-4xl font-bold tracking-tight">{o.people}</p>
                    <p className="mt-1 text-muted">people in every company together</p>
                    <Breakdown rows={o.byEmployment.map((e) => [label(e.type), e.count])} />
                    <Breakdown rows={o.byWorkMode.map((w) => [label(w.mode), w.count])} />
                  </div>
                </Panel>
                <Panel title="People by organisation" className="xl:col-span-5">
                  <Bars
                    caption="People by organisation"
                    noun="Organisation"
                    rows={o.byOrganisation.map((x) => ({ key: x.id, name: <OrgName org={x} />, value: x.people }))}
                  />
                  <p className="border-t border-line px-5 py-3 text-sm text-muted">Someone who works in two organisations is counted in both.</p>
                </Panel>
                <Panel title="Needs attention" className="xl:col-span-4">
                  <ul className="divide-y divide-line">
                    {gaps.filter(([n]) => n > 0).map(([n, one, many]) => (
                      <li key={one} className="px-5 py-3">
                        <strong className="font-semibold">{n}</strong> {n === 1 ? one : many}
                      </li>
                    ))}
                    {gaps.every(([n]) => n === 0) ? <li className="px-5 py-3">Nothing needs attention.</li> : null}
                  </ul>
                </Panel>
                <Panel title="People by department" className="xl:col-span-12" actions={<Link href="/departments" className={more}>Manage departments</Link>}>
                  <Bars
                    caption="People by department"
                    noun="Department"
                    rows={o.byDepartment.map((d) => ({
                      key: d.id,
                      name: (
                        <>
                          {d.name} <span className="text-muted">{d.organisationName}</span>
                        </>
                      ),
                      value: d.people,
                    }))}
                  />
                </Panel>
              </div>
            </>
          );
        }}
      </QueryView>
    </div>
  );
}

function Latest({ organisationId }: { organisationId: string }) {
  const activity = useQuery(workActivity({ organisationId, pageSize: 6 }));
  return (
    <Panel title="Recent activity">
      <QueryView query={activity} rows={5}>
        {({ items }) => (items.length ? <ActivityItems items={items} /> : <EmptyState title="Nothing has happened yet." />)}
      </QueryView>
    </Panel>
  );
}

function Breakdown({ rows }: { rows: [string, number][] }) {
  return (
    <dl className="mt-5 grid gap-1.5 border-t border-line pt-4">
      {rows.map(([name, n]) => (
        <div key={name} className="flex justify-between">
          <dt className="text-muted">{name}</dt>
          <dd className="font-medium tabular-nums">{n}</dd>
        </div>
      ))}
    </dl>
  );
}

/** One series, so one hue, no legend, and the value written beside every bar. */
function Bars({ caption, noun, rows }: { caption: string; noun: string; rows: { key: string; name: ReactNode; value: number }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <Table caption={caption} head={[noun, 'People']}>
      {rows.map((r) => (
        <tr key={r.key}>
          <td className="w-2/5">{r.name}</td>
          <td>
            <div className="flex items-center gap-3">
              <span className="w-8 shrink-0 text-right font-medium tabular-nums">{r.value}</span>
              <span aria-hidden className="h-3 flex-1">
                <span className="block h-full rounded-r bg-primary" style={{ width: `${(r.value / max) * 100}%` }} />
              </span>
            </div>
          </td>
        </tr>
      ))}
    </Table>
  );
}

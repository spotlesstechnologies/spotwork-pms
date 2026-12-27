'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { api, type Schemas } from '@/shared/lib/api';
import { label, plural } from '@/shared/lib/format';
import { QueryView, Table } from '@/shared/ui/data';
import { OrgName, PageHeader, Panel } from '@/shared/ui/primitives';
import { Delivery } from './delivery';
import { Trends } from './trends';

export function Overview() {
  const overview = useQuery({
    queryKey: ['executive-overview'],
    queryFn: () => api<Schemas['ExecutiveOverviewDto']>('/executive/overview'),
  });
  return (
    <>
      <PageHeader
        title="Executive overview"
        description="Delivery, people and structure across every company."
      />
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
            <div className="grid gap-6">
              <Delivery />
              <Trends />
              <div className="grid gap-6 lg:grid-cols-[1fr_2fr]">
                <Panel title="Workforce">
                  <div className="p-5">
                    <p className="text-5xl font-bold tracking-tight">{o.people}</p>
                    <p className="mt-1 text-muted">people, {plural(o.joinedLast30Days, 'joined', 'joined')} in the last 30 days</p>
                    <Breakdown rows={o.byEmployment.map((e) => [label(e.type), e.count])} />
                    <Breakdown rows={o.byWorkMode.map((w) => [label(w.mode), w.count])} />
                  </div>
                </Panel>
                <Panel title="People by organisation">
                  <Bars
                    caption="People by organisation"
                    noun="Organisation"
                    rows={o.byOrganisation.map((x) => ({ key: x.id, name: <OrgName org={x} />, value: x.people }))}
                  />
                  <p className="border-t border-line px-5 py-3 text-sm text-muted">
                    Someone who works in two organisations is counted in both.
                  </p>
                </Panel>
              </div>
              <Panel title="Needs attention">
                <ul className="divide-y divide-line">
                  {gaps.filter(([n]) => n > 0).map(([n, one, many]) => (
                    <li key={one} className="px-5 py-3">
                      <strong className="font-semibold">{n}</strong> {n === 1 ? one : many}
                    </li>
                  ))}
                  {gaps.every(([n]) => n === 0) ? <li className="px-5 py-3">Nothing needs attention.</li> : null}
                </ul>
              </Panel>
              <Panel title="People by department" actions={<Link href="/departments" className="text-sm font-medium text-primary underline">Manage departments</Link>}>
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
          );
        }}
      </QueryView>
    </>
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

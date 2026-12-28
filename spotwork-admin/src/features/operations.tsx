'use client';

import { useQuery } from '@tanstack/react-query';
import { ClipboardList, ShieldAlert } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { api, type Schemas } from '@/shared/lib/api';
import { formatDay, fullName, label, latestWorkingDay } from '@/shared/lib/format';
import { useCan } from '@/shared/lib/session';
import { useOrganisationFilter } from '@/shared/shell/app-shell';
import { EmptyState, QueryView, Table } from '@/shared/ui/data';
import { buttonStyles, PageHeader, Panel } from '@/shared/ui/primitives';
import { DueDate, TaskLink, TaskStatus } from '@/shared/work/task-list';
import { WorkloadTable } from '@/shared/work/workload';
import { more } from './companies';
import { DeliveryByOrganisation, Figures } from './delivery';
import { useExecutive } from './overview';
import { Trends } from './trends';

export function Operations() {
  const can = useCan();
  const organisationId = useOrganisationFilter();
  return (
    <>
      <PageHeader
        title="Operations Command"
        description="Delivery, blockers, deadlines and daily reporting."
        actions={<Link href="/risks" className={buttonStyles({ variant: 'secondary' })}>Risk register</Link>}
      />
      <div className="grid grid-cols-1 gap-3.5">
        <Figures />
        <div className="grid grid-cols-1 items-start gap-3.5 xl:grid-cols-2">
          <Held title="Overdue" state="OVERDUE" none="Nothing is overdue." />
          <Held title="Blocked" state="BLOCKED" none="Nothing is blocked." />
        </div>
        <Trends />
        <div className="grid grid-cols-1 items-start gap-3.5 xl:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
          <DeliveryByOrganisation />
          {can('report.review') ? <Reporting /> : null}
        </div>
        <Panel title="Workload by employee">
          <WorkloadTable organisationId={organisationId} />
        </Panel>
        {can('executive.view') ? <Structure /> : null}
      </div>
    </>
  );
}

function Held({ title, state, none }: { title: string; state: 'OVERDUE' | 'BLOCKED'; none: string }) {
  const organisationId = useOrganisationFilter();
  const tasks = useQuery({
    queryKey: ['tasks', 'held', { state, organisationId }],
    queryFn: () => api<Schemas['TaskPageDto']>('/tasks', { query: { state, organisationId, pageSize: 6 } }),
  });
  return (
    <Panel title={title} icon={ShieldAlert} note={tasks.data ? String(tasks.data.total) : undefined} actions={<Link href={`/tasks?state=${state}`} className={more}>View all<span className="sr-only"> {title.toLowerCase()}</span> <span aria-hidden>→</span></Link>}>
      <QueryView query={tasks} rows={4}>
        {({ items }) =>
          items.length ? (
            <ul aria-label={title} className="divide-y divide-line">
              {items.map((t) => (
                <li key={t.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                  <span className="min-w-0 flex-1">
                    <TaskLink taskRef={t.ref} className="block font-semibold break-words hover:text-primary hover:underline">
                      {t.title}
                    </TaskLink>
                    <span className="block text-xs text-muted">
                      {t.assignees.length ? t.assignees.map(fullName).join(', ') : 'Nobody has it'}, {t.project.name}
                    </span>
                  </span>
                  <span className="grid justify-items-end gap-1 text-xs">
                    <TaskStatus status={t.status} />
                    <DueDate task={t} />
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title={none} />
          )
        }
      </QueryView>
    </Panel>
  );
}

function Reporting() {
  const organisationId = useOrganisationFilter();
  const date = latestWorkingDay();
  const day = useQuery({
    queryKey: ['daily-reports', 'day', { date, organisationId }],
    queryFn: () => api<Schemas['ReportDayDto']>('/daily-reports/day', { query: { date, organisationId } }),
  });
  return (
    <Panel title="Daily reporting" icon={ClipboardList} note={formatDay(date)} actions={<Link href="/reports" className={more}>Daily reports <span aria-hidden>→</span></Link>}>
      <QueryView query={day} rows={4}>
        {(d) => (
          <>
            <Lines
              rows={(
                [
                  ['Sent', d.sent, ''],
                  ['Not sent', d.missing, 'MISSING'],
                  ['Waiting for review', d.waiting, 'WAITING'],
                  ['With blockers', d.blocked, 'BLOCKED'],
                ] as const
              ).map(([name, n, state]) => [name, <Link key={name} href={`/reports?date=${date}${state ? `&state=${state}` : ''}`} className="font-semibold text-primary underline">{n}<span className="sr-only"> {name.toLowerCase()}</span></Link>])}
            />
            <p className="border-t border-line px-4 py-2.5 text-xs text-muted">Someone who has not reported may be on leave or still at work.</p>
          </>
        )}
      </QueryView>
    </Panel>
  );
}

const Lines = ({ rows }: { rows: [name: string, value: ReactNode][] }) => (
  <dl className="grid gap-2 px-4 py-3.5 text-sm">
    {rows.map(([name, value]) => (
      <div key={name} className="flex justify-between gap-3">
        <dt className="text-muted">{name}</dt>
        <dd className="font-medium tabular-nums">{value}</dd>
      </div>
    ))}
  </dl>
);

/** How the group is made up, and what is missing in it. */
function Structure() {
  const overview = useExecutive();
  return (
    <QueryView query={overview} rows={4}>
      {(o) => {
        const count = (status: string) => o.byStatus.find((s) => s.status === status)?.count ?? 0;
        const gaps: [number, string, string][] = [
          [count('INVITED'), 'invitation not accepted', 'invitations not accepted'],
          [count('SUSPENDED'), 'suspended account', 'suspended accounts'],
          [o.byDepartment.filter((d) => !d.hasHead).length, 'department without a head', 'departments without a head'],
          [o.withoutManager, 'person without a manager', 'people without a manager'],
          [o.withoutDepartment, 'person outside any department', 'people outside any department'],
        ];
        const open = gaps.filter(([n]) => n > 0);
        const max = Math.max(1, ...o.byDepartment.map((d) => d.people));
        return (
          <div className="grid grid-cols-1 items-start gap-3.5 xl:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
            <Panel title="People by department" note="Whole group">
              <Table caption="People by department" head={['Department', 'People']}>
                {o.byDepartment.map((d) => (
                  <tr key={d.id}>
                    <td className="w-2/5">
                      {d.name} <span className="text-muted">{d.organisationName}</span>
                    </td>
                    <td>
                      <span className="flex items-center gap-3">
                        <span className="w-8 shrink-0 text-right font-medium tabular-nums">{d.people}</span>
                        <span aria-hidden className="h-2.5 min-w-10 flex-1">
                          <span className="block h-full rounded-r bg-primary" style={{ width: `${(d.people / max) * 100}%` }} />
                        </span>
                      </span>
                    </td>
                  </tr>
                ))}
              </Table>
            </Panel>
            <div className="grid min-w-0 gap-3.5">
              <Panel title="Needs attention" note="Whole group">
                <ul className="divide-y divide-line text-sm">
                  {open.map(([n, one, many]) => (
                    <li key={one} className="px-4 py-2.5">
                      <strong className="font-semibold">{n}</strong> {n === 1 ? one : many}
                    </li>
                  ))}
                  {open.length ? null : <li className="px-4 py-2.5">Nothing needs attention.</li>}
                </ul>
              </Panel>
              <Panel title="Employment" note="Whole group">
                <Lines rows={[...o.byEmployment.map((e): [string, number] => [label(e.type), e.count]), ...o.byWorkMode.map((w): [string, number] => [label(w.mode), w.count])]} />
              </Panel>
            </div>
          </div>
        );
      }}
    </QueryView>
  );
}

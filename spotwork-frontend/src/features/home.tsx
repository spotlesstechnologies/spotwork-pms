'use client';

import { useQuery } from '@tanstack/react-query';
import { Check, Circle } from 'lucide-react';
import Link from 'next/link';
import { api, type Schemas } from '@/shared/lib/api';
import { useCan, useMe } from '@/shared/lib/session';
import { EmptyState, QueryView } from '@/shared/ui/data';
import { Badge, OrgName, PageHeader, Panel } from '@/shared/ui/primitives';
import { TaskTable } from '@/shared/work/task-list';
import { PersonLink } from './person-link';
import { ReportReminder } from './reports';

export function Home() {
  const me = useMe();
  const can = useCan();
  const record = useQuery({ queryKey: ['employee', me.id], queryFn: () => api<Schemas['EmployeeDto']>(`/employees/${me.id}`) });
  const primary = me.memberships[0];
  const team = me.memberships.find((m) => m.team)?.team;
  const place = team ? { teamId: team.id } : { departmentId: primary?.department?.id, organisationId: primary?.organisation.id };
  const colleagues = useQuery({
    queryKey: ['employees', 'colleagues', place],
    queryFn: () => api<Schemas['EmployeePageDto']>('/employees', { query: { ...place, pageSize: 9 } }),
    enabled: can('employee.read') && Boolean(primary),
  });
  const tasks = useQuery({
    queryKey: ['tasks', 'home', me.id],
    queryFn: () => api<Schemas['TaskPageDto']>('/tasks', { query: { assigneeId: me.id, state: 'OPEN', pageSize: 5 } }),
  });
  const setup = [
    { done: me.mfaEnabled, text: 'Turn on multi-factor authentication' },
    { done: Boolean(me.phone), text: 'Add a phone number' },
  ];

  return (
    <>
      <PageHeader title={`Hello, ${me.firstName}`} description={`${me.jobTitle}, ${me.staffNumber}`} />
      <div className="grid items-start gap-6 lg:grid-cols-[2fr_1fr]">
        <div className="grid min-w-0 gap-6">
          <Panel title="Your tasks" actions={<Link href="/tasks" className="text-sm font-medium text-primary underline">All your tasks</Link>}>
            <QueryView query={tasks}>
              {({ items }) =>
                items.length ? <TaskTable tasks={items} caption="Your tasks" linked brief /> : <EmptyState title="Nothing is assigned to you." />
              }
            </QueryView>
          </Panel>
          <Panel title="Where you work">
            {me.memberships.length ? (
              <ul className="divide-y divide-line">
                {me.memberships.map((m) => (
                  <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5">
                    <div>
                      <p className="font-medium">
                        <OrgName org={m.organisation} />
                      </p>
                      <p className="text-sm text-muted">
                        {[m.department?.name, m.team?.name].filter(Boolean).join(', ') || 'Whole organisation'}
                      </p>
                    </div>
                    {m.isPrimary && me.memberships.length > 1 ? <Badge tone="primary">Primary</Badge> : null}
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title="You are not placed in an organisation yet.">Ask HR to add you.</EmptyState>
            )}
          </Panel>
          {can('employee.read') && primary ? (
            <Panel title={team ? `${team.name} team` : (primary.department?.name ?? primary.organisation.name)}>
              <QueryView query={colleagues}>
                {({ items }) => {
                  const others = items.filter((p) => p.id !== me.id);
                  return others.length ? (
                    <ul className="grid gap-x-6 p-3 sm:grid-cols-2">
                      {others.map((p) => (
                        <li key={p.id}>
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
          ) : null}
        </div>
        <div className="grid gap-6">
          <ReportReminder />
          {setup.some((s) => !s.done) ? (
            <Panel title="Finish setting up">
              <ul className="grid gap-3 p-5">
                {setup.map((s) => (
                  <li key={s.text} className="flex items-center gap-3">
                    {s.done ? <Check aria-label="Done" className="size-4 text-good" /> : <Circle aria-label="To do" className="size-4 text-muted" />}
                    {s.done ? <span className="text-muted">{s.text}</span> : <Link href="/settings" className="font-medium text-primary underline">{s.text}</Link>}
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}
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
        </div>
      </div>
    </>
  );
}

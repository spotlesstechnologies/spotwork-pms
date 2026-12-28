'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { api, type Schemas } from '@/shared/lib/api';
import { formatDate, fullName, label } from '@/shared/lib/format';
import { QueryView } from '@/shared/ui/data';
import { Badge, Facts, OrgName, PageHeader, Panel, statusTone } from '@/shared/ui/primitives';
import { CallButtons } from '@/shared/chat/call-window';
import { MessageButton } from '@/shared/chat/start';
import { PersonLink } from './person-link';

export function Person({ id }: { id: string }) {
  const person = useQuery({ queryKey: ['employee', id], queryFn: () => api<Schemas['EmployeeDto']>(`/employees/${id}`) });
  return (
    <>
      <Link href="/people" className="mb-4 inline-block text-sm font-medium text-primary underline">
        All employees
      </Link>
      <QueryView query={person}>
        {(p) => (
          <>
            <PageHeader
              title={fullName(p)}
              description={p.jobTitle}
              actions={p.status && p.status !== 'ACTIVE' ? <Badge tone={statusTone(p.status)}>{label(p.status)}</Badge> : <>
                    <MessageButton userId={p.id} />
                    <CallButtons userId={p.id} name={fullName(p)} labelled />
                  </>}
            />
            <div className="grid items-start gap-6 lg:grid-cols-[2fr_1fr]">
              <div className="grid gap-6">
                <Panel title="Contact and work">
                  <Facts
                    items={[
                      ['Email', <a key="e" href={`mailto:${p.email}`} className="text-primary underline">{p.email}</a>],
                      ['Staff number', p.staffNumber],
                      ['Works', label(p.workMode)],
                      ...(p.details
                        ? ([
                            ['Phone', p.details.phone],
                            ['Employment', label(p.details.employmentType)],
                            ['Started', p.details.startDate && formatDate(p.details.startDate)],
                          ] as [string, string | null][])
                        : []),
                    ]}
                  />
                </Panel>
                <Panel title="Positions">
                  <ul className="divide-y divide-line">
                    {p.memberships.map((m) => (
                      <li key={m.id} className="px-5 py-3">
                        <OrgName org={m.organisation} />
                        <p className="text-sm text-muted">
                          {[m.department?.name, m.team?.name].filter(Boolean).join(', ') || 'Whole organisation'}
                        </p>
                      </li>
                    ))}
                  </ul>
                </Panel>
              </div>
              <Panel title="Reporting line">
                <div className="grid gap-4 p-5">
                  <div>
                    <h3 className="text-sm text-muted">Reports to</h3>
                    {p.manager ? <PersonLink person={p.manager} /> : <p>Nobody is set</p>}
                  </div>
                  {p.directReports.length ? (
                    <div>
                      <h3 className="text-sm text-muted">Direct reports</h3>
                      {p.directReports.map((r) => (
                        <PersonLink key={r.id} person={r} />
                      ))}
                    </div>
                  ) : null}
                </div>
              </Panel>
            </div>
          </>
        )}
      </QueryView>
    </>
  );
}

'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useDeferredValue, useState } from 'react';
import { api, type Schemas } from '@/shared/lib/api';
import { fullName, label } from '@/shared/lib/format';
import { useOrganisationFilter } from '@/shared/shell/app-shell';
import { EmptyState, Pager, QueryView } from '@/shared/ui/data';
import { Field, Input } from '@/shared/ui/form';
import { Avatar, OrgName, PageHeader, Panel } from '@/shared/ui/primitives';
import { MessageButton } from '@/shared/chat/start';
import { OrgChart } from '@/shared/work/org-chart';
import { ViewSwitch } from '@/shared/work/timeline';

const VIEWS = [{ name: 'List', href: '/people' }, { name: 'Chart', href: '/people?view=chart' }];

export function PeopleChart() {
  return (
    <>
      <PageHeader title="Employees" description="Who reports to whom, among the people you work with." actions={<ViewSwitch views={VIEWS} current="Chart" />} />
      <OrgChart personHref={(id) => `/people/${id}`} />
    </>
  );
}

export function People() {
  const organisationId = useOrganisationFilter();
  const [search, setSearch] = useState('');
  const term = useDeferredValue(search.trim());
  const [paging, setPaging] = useState({ key: '', page: 1 });
  // A new search or organisation starts again from the first page.
  const key = `${organisationId}|${term}`;
  const page = paging.key === key ? paging.page : 1;
  const people = useQuery({
    queryKey: ['employees', { organisationId, term, page }],
    queryFn: () => api<Schemas['EmployeePageDto']>('/employees', { query: { organisationId, search: term, page } }),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <PageHeader title="Employees" description="Colleagues in the organisations you work with." actions={<ViewSwitch views={VIEWS} current="List" />} />
      <Panel>
        <div className="border-b border-line p-5">
          <Field label="Find someone" className="max-w-md">
            <Input type="search" placeholder="Name, job title, email or staff number" value={search} onChange={(e) => setSearch(e.target.value)} />
          </Field>
        </div>
        <QueryView query={people} rows={8}>
          {(data) =>
            data.items.length ? (
              <>
                <ul aria-label="Employees" className="grid gap-3.5 bg-canvas p-3.5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
                  {data.items.map((p) => {
                    const at = p.memberships[0];
                    return (
                      <li key={p.id} className="flex min-w-0 flex-col items-center rounded-lg border border-line bg-surface p-4 text-center shadow-card">
                        <Avatar person={p} tinted className="size-14 text-xl" />
                        <h2 className="mt-2.5 max-w-full text-base font-semibold tracking-tight break-words">
                          <Link href={`/people/${p.id}`} className="hover:text-primary hover:underline">
                            {fullName(p)}
                          </Link>
                        </h2>
                        <p className="text-sm">{p.jobTitle}</p>
                        <p className="mt-1 text-xs text-muted">{[at?.department?.name, at?.team?.name].filter(Boolean).join(', ') || 'Whole organisation'}</p>
                        <p className="mt-1 mb-3.5 text-xs text-muted">
                          {at ? <OrgName org={at.organisation} /> : null} · {label(p.workMode)}
                        </p>
                        <div className="mt-auto">
                          <MessageButton userId={p.id} name={fullName(p)} />
                        </div>
                      </li>
                    );
                  })}
                </ul>
                <Pager {...data} noun={['person', 'people']} onPage={(n) => setPaging({ key, page: n })} />
              </>
            ) : (
              <EmptyState title="Nobody matches.">Check the spelling, or choose another organisation above.</EmptyState>
            )
          }
        </QueryView>
      </Panel>
    </>
  );
}

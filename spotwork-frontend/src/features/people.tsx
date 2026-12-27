'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useDeferredValue, useState } from 'react';
import { api, type Schemas } from '@/shared/lib/api';
import { label } from '@/shared/lib/format';
import { useOrganisationFilter } from '@/shared/shell/app-shell';
import { EmptyState, Pager, QueryView, Table } from '@/shared/ui/data';
import { Field, Input } from '@/shared/ui/form';
import { OrgName, PageHeader, Panel } from '@/shared/ui/primitives';
import { PersonLink } from './person-link';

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
      <PageHeader title="Employees" description="Colleagues in the organisations you work with." />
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
                <Table caption="Employees" head={['Name', 'Organisation', 'Department and team', 'Works']}>
                  {data.items.map((p) => {
                    const at = p.memberships[0];
                    return (
                      <tr key={p.id}>
                        <td className="min-w-60">
                          <PersonLink person={p} />
                        </td>
                        <td className="whitespace-nowrap">{at ? <OrgName org={at.organisation} /> : null}</td>
                        <td>{[at?.department?.name, at?.team?.name].filter(Boolean).join(', ') || 'Whole organisation'}</td>
                        <td className="whitespace-nowrap">{label(p.workMode)}</td>
                      </tr>
                    );
                  })}
                </Table>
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

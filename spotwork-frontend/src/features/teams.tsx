'use client';

import { useQuery } from '@tanstack/react-query';
import { api, type Schemas } from '@/shared/lib/api';
import { plural } from '@/shared/lib/format';
import { useOrganisationFilter } from '@/shared/shell/app-shell';
import { EmptyState, QueryView } from '@/shared/ui/data';
import { PageHeader, Panel } from '@/shared/ui/primitives';
import { PersonLink } from './person-link';

export function Teams() {
  const organisationId = useOrganisationFilter();
  const teams = useQuery({
    queryKey: ['teams', { organisationId }],
    queryFn: () => api<Schemas['TeamDto'][]>('/teams', { query: { organisationId } }),
  });
  return (
    <>
      <PageHeader title="Teams" description="Teams in the organisations you work with, by department." />
      <QueryView query={teams}>
        {(all) => {
          const open = all.filter((t) => !t.archived);
          const groups = Map.groupBy(open, (t) => `${t.organisationName}: ${t.departmentName}`);
          return open.length ? (
            <div className="grid gap-6">
              {[...groups].map(([name, rows]) => (
                <Panel key={name} title={name}>
                  <ul className="divide-y divide-line">
                    {rows.map((t) => (
                      <li key={t.id} className="grid items-center gap-3 px-5 py-3 sm:grid-cols-3">
                        <h3 className="font-medium">{t.name}</h3>
                        <p className="text-muted">{plural(t.peopleCount, 'person', 'people')}</p>
                        {t.lead ? <PersonLink person={t.lead} /> : <p className="text-muted">No lead yet</p>}
                      </li>
                    ))}
                  </ul>
                </Panel>
              ))}
            </div>
          ) : (
            <Panel>
              <EmptyState title="There are no teams here yet." />
            </Panel>
          );
        }}
      </QueryView>
    </>
  );
}

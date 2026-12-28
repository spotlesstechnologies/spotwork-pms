'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { api, type Schemas } from '@/shared/lib/api';
import { formatDate, fullName } from '@/shared/lib/format';
import { useCan } from '@/shared/lib/session';
import { useOrganisationFilter } from '@/shared/shell/app-shell';
import { EmptyState, Pager, QueryView } from '@/shared/ui/data';
import { Field, Select } from '@/shared/ui/form';
import { Avatar, PageHeader, Panel } from '@/shared/ui/primitives';
import { CheckIn, NewKpi, NewObjective } from '@/shared/work/goal-forms';
import { amount, GoalState, ProgressBar } from '@/shared/work/goal-parts';
import { KpiList } from '@/shared/work/goals';
import { WorkloadTable } from '@/shared/work/workload';
import { useDepartments } from './pickers';

/** The goals of companies, departments and teams. Personal ones and reviews stay in the staff app, with the people they are about. */
export function Performance() {
  const can = useCan();
  const organisationId = useOrganisationFilter();
  return (
    <>
      <PageHeader title="Performance & KPIs" description="Track objectives, accountable owners and agreed success measures." actions={<NewObjective level="place" name="Set objective" />} />
      <div className="grid grid-cols-1 gap-3.5">
        {/* Another company has other departments. */}
        <Goals key={organisationId} organisationId={organisationId} />
        {can('project.read') ? (
          <Panel title="Workload context">
            <WorkloadTable organisationId={organisationId} />
          </Panel>
        ) : null}
        <p className="rounded-lg border border-line bg-surface p-4 text-sm text-muted">
          Progress is worked out from the success measures. On track means at most 10 points behind the time that has passed, at risk at most 30. None of this rates a person: that needs someone who knows the
          quality, the difficulty and what stood in the way. Personal goals and reviews are seen by the person, their line manager and HR, in the staff workspace.
        </p>
      </div>
    </>
  );
}

function Goals({ organisationId }: { organisationId: string }) {
  const [departmentId, setDepartmentId] = useState('');
  const [state, setState] = useState<'OPEN' | 'CLOSED'>('OPEN');
  const [page, setPage] = useState(1);
  const departments = useDepartments(organisationId).data?.filter((d) => !d.archived) ?? [];
  const scope = { view: 'COMPANY', organisationId, departmentId };
  const goals = useQuery({
    queryKey: ['objectives', 'list', { ...scope, state, page }],
    queryFn: () => api<Schemas['ObjectivePageDto']>('/objectives', { query: { ...scope, state, page, pageSize: 12 } }),
    placeholderData: keepPreviousData,
  });
  const kpis = useQuery({ queryKey: ['kpis', scope], queryFn: () => api<Schemas['KpiPageDto']>('/kpis', { query: { ...scope, pageSize: 100 } }) });
  return (
    <>
      <div className="grid gap-4 rounded-lg border border-line bg-surface p-4 shadow-card sm:grid-cols-2 lg:max-w-2xl">
        <Field label="Department">
          <Select
            value={departmentId}
            onChange={(e) => {
              setDepartmentId(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}, {d.organisationName}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Objectives">
          <Select
            value={state}
            onChange={(e) => {
              setState(e.target.value as typeof state);
              setPage(1);
            }}
          >
            <option value="OPEN">Open</option>
            <option value="CLOSED">Closed</option>
          </Select>
        </Field>
      </div>
      <section aria-labelledby="objectives">
        <h2 id="objectives" className="sr-only">
          Objectives
        </h2>
        <QueryView query={goals} rows={5}>
          {(data) =>
            data.items.length ? (
              <>
                <ul aria-label="Objectives" className="grid gap-3.5 md:grid-cols-2 xl:grid-cols-3">
                  {data.items.map((g) => (
                    <Card key={g.id} goal={g} />
                  ))}
                </ul>
                {data.total > data.pageSize ? (
                  <div className="mt-3.5 rounded-lg border border-line bg-surface">
                    <Pager {...data} noun={['objective', 'objectives']} onPage={setPage} />
                  </div>
                ) : null}
              </>
            ) : (
              <Panel>
                <EmptyState title={state === 'CLOSED' ? 'No objective has been closed here yet.' : 'No objectives have been set here yet.'} />
              </Panel>
            )
          }
        </QueryView>
      </section>
      <Panel title="KPIs" note="figures to keep at their target" actions={<NewKpi level="place" />}>
        <QueryView query={kpis}>{({ items }) => (items.length ? <KpiList kpis={items} /> : <EmptyState title="No KPIs yet." />)}</QueryView>
      </Panel>
    </>
  );
}

function Card({ goal: g }: { goal: Schemas['ObjectiveSummaryDto'] }) {
  const can = useCan();
  const owner = g.owner ? (
    <>
      <Avatar person={g.owner} tinted className="size-7 text-xs" /> {fullName(g.owner)}
    </>
  ) : null;
  return (
    <li className="flex min-w-0 flex-col gap-4 rounded-lg border border-line bg-surface p-4 shadow-card">
      <div>
        <div className="flex items-start justify-between gap-3">
          <h3 className="min-w-0 font-semibold break-words">
            <Link href={`/goals/${g.id}`} className="hover:text-primary hover:underline">
              {g.title}
            </Link>
          </h3>
          <span className="shrink-0">
            <GoalState goal={g} />
          </span>
        </div>
        <p className="mt-1 text-sm text-muted">
          {g.placeName}. Until {formatDate(g.endDate)}
        </p>
      </div>
      <ProgressBar value={g.progress} label={`Progress of ${g.title}`} />
      <div>
        <h4 className="text-xs text-muted">Success measures</h4>
        <ul className="mt-1 grid gap-1 text-sm">
          {g.keyResults.map((k) => (
            <li key={k.id} className="flex justify-between gap-3">
              <span className="min-w-0 break-words">{k.name}</span>
              <span className="shrink-0 tabular-nums">
                {amount(k.current, k.unit)} <span className="text-muted">of {amount(k.target, k.unit)}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div className="mt-auto flex flex-wrap items-end justify-between gap-3">
        <div className="text-sm">
          <h4 className="text-xs text-muted">Accountable</h4>
          {g.owner && can('employee.read') ? (
            <Link href={`/employees/${g.owner.id}`} className="mt-1 flex items-center gap-2 font-medium hover:underline">
              {owner}
            </Link>
          ) : (
            <p className="mt-1 flex items-center gap-2">{owner ?? 'Nobody'}</p>
          )}
        </div>
        {g.canCheckIn ? <CheckIn goal={g} name="Update objective" quiet /> : null}
      </div>
    </li>
  );
}

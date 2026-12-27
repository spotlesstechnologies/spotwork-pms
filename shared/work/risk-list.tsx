'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { type ReactNode, useDeferredValue, useState } from 'react';
import { api, type Schemas } from '../lib/api';
import { cn } from '../lib/cn';
import { formatDate, fullName, label } from '../lib/format';
import { EmptyState, Pager, QueryView } from '../ui/data';
import { Field, Input, Select } from '../ui/form';
import { Badge, Panel, Spot, type Tone } from '../ui/primitives';

type Risk = Schemas['RiskDto'];
export type RiskState = Schemas['RiskState'];
export type RiskRating = Schemas['RiskRating'];
export const RATINGS = ['LOW', 'MEDIUM', 'HIGH'] as const;

const TONE: Record<RiskRating, Tone> = { LOW: 'neutral', MEDIUM: 'warn', HIGH: 'bad' };

/** A searchable, paged list. Remount it with a new `key` to start from different filters. */
export function RiskList({ scope, initialState = 'OPEN', initialLevel = '', hideProject, add, actions, empty }: {
  scope: { projectId?: string; organisationId?: string };
  initialState?: RiskState | '';
  initialLevel?: RiskRating | '';
  hideProject?: boolean;
  add?: ReactNode;
  actions?: (risk: Risk) => ReactNode;
  empty: string;
}) {
  const [state, setState] = useState<RiskState | ''>(initialState);
  const [level, setLevel] = useState<RiskRating | ''>(initialLevel);
  const [search, setSearch] = useState('');
  const term = useDeferredValue(search.trim());
  const [paging, setPaging] = useState({ key: '', page: 1 });
  const key = JSON.stringify([scope, state, level, term]);
  const page = paging.key === key ? paging.page : 1;
  const risks = useQuery({
    queryKey: ['risks', { ...scope, state, level, term, page }],
    queryFn: () => api<Schemas['RiskPageDto']>('/risks', { query: { ...scope, state, level, search: term, page } }),
    placeholderData: keepPreviousData,
  });
  return (
    <Panel title="Risks" actions={add}>
      <div className="flex flex-wrap gap-4 border-b border-line p-5 *:min-w-32 *:flex-1 *:first:min-w-64 *:first:flex-2">
        <Field label="Find a risk">
          <Input type="search" value={search} onChange={(e) => setSearch(e.target.value)} />
        </Field>
        <Field label="Show">
          <Select value={state} onChange={(e) => setState(e.target.value as RiskState | '')}>
            <option value="OPEN">Open</option>
            <option value="HAPPENED">Happened</option>
            <option value="CLOSED">Closed</option>
            <option value="">All</option>
          </Select>
        </Field>
        <Field label="Level">
          <Select value={level} onChange={(e) => setLevel(e.target.value as RiskRating | '')}>
            <option value="">Any</option>
            {RATINGS.toReversed().map((r) => (
              <option key={r} value={r}>
                {label(r)}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <QueryView query={risks} rows={4}>
        {(data) =>
          data.items.length ? (
            <>
              <ul className="divide-y divide-line">
                {data.items.map((r) => (
                  <li key={r.id} className="grid gap-3 px-5 py-4">
                    <div>
                      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
                        <h3 className="min-w-0 font-medium break-words">{r.title}</h3>
                        <span className="flex gap-2">
                          {r.state === 'OPEN' ? null : <Badge>{label(r.state)}</Badge>}
                          <Badge tone={r.state === 'OPEN' ? TONE[r.level] : 'neutral'}>{label(r.level)} risk</Badge>
                        </span>
                      </div>
                      <p className="text-sm text-muted">
                        {hideProject ? null : (
                          <span className="mr-3 inline-flex items-center gap-2">
                            <Spot colour={r.project.colour} />
                            {r.project.name}
                          </span>
                        )}
                        {label(r.likelihood)} likelihood, {label(r.impact).toLowerCase()} impact
                      </p>
                    </div>
                    {r.effect ? <Words title="What it would do">{r.effect}</Words> : null}
                    {r.response ? <Words title="What we are doing">{r.response}</Words> : null}
                    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
                      <p className="text-sm text-muted">
                        {r.owner ? `Watched by ${fullName(r.owner)}` : 'Nobody is watching this'}
                        {r.reviewDate && r.state === 'OPEN' ? (
                          <span className={cn(r.reviewOverdue && 'font-semibold text-bad')}>
                            , review {formatDate(r.reviewDate)}
                            {r.reviewOverdue ? ' (overdue)' : ''}
                          </span>
                        ) : null}
                      </p>
                      {actions?.(r)}
                    </div>
                  </li>
                ))}
              </ul>
              <Pager {...data} noun={['risk', 'risks']} onPage={(n) => setPaging({ key, page: n })} />
            </>
          ) : (
            <EmptyState title={term || level || state !== 'OPEN' ? 'No risks match.' : empty} />
          )
        }
      </QueryView>
    </Panel>
  );
}

function Words({ title, children }: { title: string; children: string }) {
  return (
    <div className="max-w-prose">
      <h4 className="text-sm font-medium">{title}</h4>
      <p className="break-words whitespace-pre-wrap">{children}</p>
    </div>
  );
}

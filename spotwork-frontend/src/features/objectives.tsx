'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api, type Schemas } from '@/shared/lib/api';
import { useOrganisationFilter } from '@/shared/shell/app-shell';
import { EmptyState, Pager, QueryView } from '@/shared/ui/data';
import { Button, PageHeader, Panel } from '@/shared/ui/primitives';
import { NewKpi, NewObjective } from '@/shared/work/goal-forms';
import { GoalList, KpiList } from '@/shared/work/goals';
import { ViewSwitch } from '@/shared/work/timeline';
import { Feedback, GiveFeedback } from './feedback';
import type { GoalsView } from './objective-views';
import { PeopleGoals, Reviews } from './reviews';

const VIEWS: Record<GoalsView, { name: string; href: string; about: string }> = {
  mine: { name: 'Mine', href: '/goals', about: 'What you want to reach, and how far you have come.' },
  company: { name: 'Company', href: '/goals?view=company', about: 'The goals of the company, departments and teams. Everyone who works there can read them.' },
  people: { name: 'My people', href: '/goals?view=people', about: 'The goals and reviews of the people you look after.' },
  reviews: { name: 'Reviews', href: '/goals?view=reviews', about: 'Written by a line manager together with the person. Never by the figures.' },
  feedback: { name: 'Feedback', href: '/goals?view=feedback', about: 'Thank a colleague in the open, or tell them something in private.' },
};

export function Goals({ view }: { view: GoalsView }) {
  return (
    <>
      <PageHeader
        title="Goals and KPIs"
        description={VIEWS[view].about}
        actions={
          <>
            <ViewSwitch views={Object.values(VIEWS)} current={VIEWS[view].name} />
            {view === 'feedback' ? <GiveFeedback /> : view === 'reviews' ? null : <NewObjective level={view === 'company' ? 'place' : 'person'} />}
          </>
        }
      />
      {view === 'people' ? <PeopleGoals /> : view === 'reviews' ? <Reviews /> : view === 'feedback' ? <Feedback /> : <GoalsOf view={view === 'mine' ? 'MINE' : 'COMPANY'} />}
    </>
  );
}

function GoalsOf({ view }: { view: 'MINE' | 'COMPANY' }) {
  const chosen = useOrganisationFilter();
  const organisationId = view === 'COMPANY' ? chosen : '';
  const [state, setState] = useState<'OPEN' | 'CLOSED'>('OPEN');
  const [paging, setPaging] = useState({ key: '', page: 1 });
  const key = `${view}|${state}|${organisationId}`;
  const page = paging.key === key ? paging.page : 1;
  const goals = useQuery({
    queryKey: ['objectives', 'list', { view, state, organisationId, page }],
    queryFn: () => api<Schemas['ObjectivePageDto']>('/objectives', { query: { view, state, organisationId, page } }),
    placeholderData: keepPreviousData,
  });
  const kpis = useQuery({ queryKey: ['kpis', { view, organisationId }], queryFn: () => api<Schemas['KpiPageDto']>('/kpis', { query: { view, organisationId, pageSize: 100 } }) });
  return (
    <div className="grid grid-cols-1 gap-5">
      <Panel
        title="Goals"
        actions={
          <div role="group" aria-label="Which goals" className="flex gap-1">
            {(['OPEN', 'CLOSED'] as const).map((s) => (
              <Button key={s} size="sm" variant={state === s ? 'primary' : 'secondary'} aria-pressed={state === s} onClick={() => setState(s)}>
                {s === 'OPEN' ? 'Open' : 'Closed'}
              </Button>
            ))}
          </div>
        }
      >
        <QueryView query={goals}>
          {(data) =>
            data.items.length ? (
              <>
                <GoalList goals={data.items} />
                <Pager {...data} noun={['goal', 'goals']} onPage={(next) => setPaging({ key, page: next })} />
              </>
            ) : (
              <EmptyState title={state === 'CLOSED' ? 'No goal has been closed yet.' : view === 'MINE' ? 'You have not set a goal yet.' : 'No goals have been set here yet.'} />
            )
          }
        </QueryView>
      </Panel>
      <Panel title="KPIs" note="figures to keep at their target" actions={<NewKpi level={view === 'MINE' ? 'person' : 'place'} />}>
        <QueryView query={kpis}>{({ items }) => (items.length ? <KpiList kpis={items} /> : <EmptyState title="No KPIs yet." />)}</QueryView>
      </Panel>
    </div>
  );
}

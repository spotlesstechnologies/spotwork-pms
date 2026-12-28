'use client';

import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api, type Schemas } from '@/shared/lib/api';
import { formatDate, fullName } from '@/shared/lib/format';
import { useOrganisationFilter } from '@/shared/shell/app-shell';
import { EmptyState, Pager, QueryView } from '@/shared/ui/data';
import { ConfirmButton } from '@/shared/ui/dialog';
import { Badge, Button, PageHeader, Panel, type Tone } from '@/shared/ui/primitives';
import { toast } from '@/shared/ui/toast';
import { FigureChart } from '@/shared/work/figure-chart';
import { ViewSwitch } from '@/shared/work/timeline';
import { Feedback, GiveFeedback } from './feedback';
import { EditKpi, EnterKpi, NewKpi, NewObjective } from './objective-forms';
import type { GoalsView } from './objective-views';
import { PeopleGoals, Reviews } from './reviews';

type Objective = Schemas['ObjectiveSummaryDto'];
type Kpi = Schemas['KpiDto'];

const VIEWS: Record<GoalsView, { name: string; href: string; about: string }> = {
  mine: { name: 'Mine', href: '/goals', about: 'What you want to reach, and how far you have come.' },
  company: { name: 'Company', href: '/goals?view=company', about: 'The goals of the company, departments and teams. Everyone who works there can read them.' },
  people: { name: 'My people', href: '/goals?view=people', about: 'The goals and reviews of the people you look after.' },
  reviews: { name: 'Reviews', href: '/goals?view=reviews', about: 'Written by a line manager together with the person. Never by the figures.' },
  feedback: { name: 'Feedback', href: '/goals?view=feedback', about: 'Thank a colleague in the open, or tell them something in private.' },
};

export const PACES: Record<Schemas['GoalPace'], [name: string, tone: Tone]> = { DONE: ['Reached', 'good'], ON_TRACK: ['On track', 'good'], AT_RISK: ['At risk', 'warn'], BEHIND: ['Behind', 'bad'] };
export const OUTCOMES: Record<Schemas['GoalOutcome'], [name: string, tone: Tone]> = { MET: ['Reached', 'good'], PARTLY: ['Partly reached', 'warn'], MISSED: ['Not reached', 'bad'], DROPPED: ['Dropped', 'neutral'] };
export const GoalState = ({ goal: g }: { goal: Pick<Objective, 'outcome' | 'pace'> }) => {
  const [name, tone] = g.outcome ? OUTCOMES[g.outcome] : PACES[g.pace];
  return <Badge tone={tone}>{name}</Badge>;
};
const LEVELS: Record<Schemas['GoalLevel'], string> = { COMPANY: 'Company', DEPARTMENT: 'Department', TEAM: 'Team', PERSON: 'Personal' };

export const useRefreshGoals = () => {
  const queries = useQueryClient();
  return () => Promise.all(['objectives', 'kpis', 'performance'].map((key) => queries.invalidateQueries({ queryKey: [key] })));
};
export const usePlaces = () => useQuery({ queryKey: ['objectives', 'places'], queryFn: () => api<Schemas['GoalPlacesDto']>('/objectives/places') });

export const amount = (value: number, unit: string) => `${value.toLocaleString('en-GB')}${unit === '%' ? '%' : unit ? ` ${unit}` : ''}`;

export function ProgressBar({ value, label }: { value: number; label: string }) {
  return (
    <span className="flex items-center gap-3">
      <span role="progressbar" aria-label={label} aria-valuenow={value} aria-valuemin={0} aria-valuemax={100} className="h-2 min-w-16 flex-1 overflow-hidden rounded-full bg-sunken">
        <span className="block h-full rounded-full bg-primary" style={{ width: `${value}%` }} />
      </span>
      <span className="w-10 text-right text-sm font-medium tabular-nums">{value}%</span>
    </span>
  );
}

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

export function GoalList({ goals }: { goals: Objective[] }) {
  return (
    <ul aria-label="Goals" className="divide-y divide-line">
      {goals.map((g) => (
        <li key={g.id} className="grid gap-x-8 gap-y-3 p-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="min-w-0">
            <p className="flex flex-wrap items-center gap-2">
              <Link href={`/goals/${g.id}`} className="font-semibold text-primary underline-offset-2 hover:underline">
                {g.title}
              </Link>
              <GoalState goal={g} />
            </p>
            <p className="mt-1 text-sm text-muted">
              {LEVELS[g.level]}, {g.placeName}
              {g.owner && g.level !== 'PERSON' ? `. Led by ${fullName(g.owner)}` : ''}. Until {formatDate(g.endDate)}
            </p>
            <div className="mt-3 max-w-sm">
              <ProgressBar value={g.progress} label={`Progress of ${g.title}`} />
            </div>
          </div>
          <ul aria-label={`Key results of ${g.title}`} className="grid content-start gap-2 text-sm">
            {g.keyResults.map((k) => (
              <li key={k.id} className="flex justify-between gap-4">
                <span className="min-w-0">{k.name}</span>
                <span className="shrink-0 text-right tabular-nums">
                  {amount(k.current, k.unit)} <span className="text-muted">of {amount(k.target, k.unit)}</span>
                </span>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}

const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const month = new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' });
const fullMonth = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });

export function KpiList({ kpis }: { kpis: Kpi[] }) {
  const refresh = useRefreshGoals();
  return (
    <ul aria-label="KPIs" className="grid gap-px overflow-hidden rounded-b-[inherit] bg-line lg:grid-cols-2">
      {kpis.map((k) => {
        const weekly = k.cadence === 'WEEKLY';
        return (
          <li key={k.id} className="grid min-w-0 content-start gap-3 bg-surface p-5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="font-semibold">{k.name}</h3>
                <p className="text-sm text-muted">
                  {k.placeName}. {k.lowerIsBetter ? 'At most' : 'At least'} {amount(k.target, k.unit)} each {weekly ? 'week' : 'month'}
                </p>
              </div>
              {k.met === null ? null : (
                <Badge tone={k.met ? 'good' : 'warn'}>
                  {k.met ? 'Target met' : 'Target missed'} last {weekly ? 'week' : 'month'}
                </Badge>
              )}
            </div>
            <FigureChart
              title={k.name}
              height={150}
              target={k.target}
              write={(v) => amount(v, k.unit)}
              points={k.values.map((v) => ({ key: v.start, short: (weekly ? day : month).format(new Date(v.start)), name: `${weekly ? `Week of ${formatDate(v.start)}` : fullMonth.format(new Date(v.start))}${v.note ? `: ${v.note}` : ''}`, value: v.value }))}
            />
            <p className="text-sm text-muted">
              The dashed line is the target. {k.metric ? 'SpotWork works this out from its own records.' : `Entered by hand${k.owner ? `, looked after by ${fullName(k.owner)}` : ''}.`} {k.about}
            </p>
            {k.canEdit || k.canRecord ? (
              <div className="flex flex-wrap gap-2">
                {k.canRecord ? <EnterKpi kpi={k} /> : null}
                {k.canEdit ? (
                  <>
                    <EditKpi kpi={k} />
                    <ConfirmButton
                      trigger="Archive"
                      label={`Archive ${k.name}`}
                      variant="ghost"
                      title={`Archive “${k.name}”?`}
                      description="It no longer shows here. Its figures stay on record."
                      confirm="Archive KPI"
                      onConfirm={async () => {
                        await api(`/kpis/${k.id}`, { method: 'DELETE' });
                        await refresh();
                        toast('KPI archived');
                      }}
                    />
                  </>
                ) : null}
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

export function useOpenGoal() {
  const router = useRouter();
  const refresh = useRefreshGoals();
  return async (id: string) => {
    await refresh();
    router.push(`/goals/${id}`);
  };
}

export const AddMark = ({ children }: { children: string }) => (
  <>
    <Plus aria-hidden /> {children}
  </>
);

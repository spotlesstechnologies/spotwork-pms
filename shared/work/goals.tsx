'use client';

import Link from 'next/link';
import { api, type Schemas } from '../lib/api';
import { formatDate, fullName } from '../lib/format';
import { ConfirmButton } from '../ui/dialog';
import { Badge } from '../ui/primitives';
import { toast } from '../ui/toast';
import { FigureChart } from './figure-chart';
import { EditKpi, EnterKpi } from './goal-forms';
import { amount, GoalState, ProgressBar, useRefreshGoals } from './goal-parts';

type Objective = Schemas['ObjectiveSummaryDto'];
type Kpi = Schemas['KpiDto'];

const LEVELS: Record<Schemas['GoalLevel'], string> = { COMPANY: 'Company', DEPARTMENT: 'Department', TEAM: 'Team', PERSON: 'Personal' };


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

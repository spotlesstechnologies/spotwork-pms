'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { api, type Schemas } from '../lib/api';
import { Badge, type Tone } from '../ui/primitives';

export const PACES: Record<Schemas['GoalPace'], [name: string, tone: Tone]> = { DONE: ['Reached', 'good'], ON_TRACK: ['On track', 'good'], AT_RISK: ['At risk', 'warn'], BEHIND: ['Behind', 'bad'] };
export const OUTCOMES: Record<Schemas['GoalOutcome'], [name: string, tone: Tone]> = { MET: ['Reached', 'good'], PARTLY: ['Partly reached', 'warn'], MISSED: ['Not reached', 'bad'], DROPPED: ['Dropped', 'neutral'] };
export const GoalState = ({ goal: g }: { goal: Pick<Schemas['ObjectiveSummaryDto'], 'outcome' | 'pace'> }) => {
  const [name, tone] = g.outcome ? OUTCOMES[g.outcome] : PACES[g.pace];
  return <Badge tone={tone}>{name}</Badge>;
};

export const useRefreshGoals = () => {
  const queries = useQueryClient();
  return () => Promise.all(['objectives', 'kpis', 'performance'].map((key) => queries.invalidateQueries({ queryKey: [key] })));
};
export const useGoalPlaces = () => useQuery({ queryKey: ['objectives', 'places'], queryFn: () => api<Schemas['GoalPlacesDto']>('/objectives/places') });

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

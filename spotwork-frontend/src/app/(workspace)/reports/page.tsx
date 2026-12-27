import type { Metadata } from 'next';
import { Reports } from '@/features/reports';

export const metadata: Metadata = { title: 'Daily reports' };

const DAY = /^\d{4}-\d\d-\d\d$/;
const STATES = ['WAITING', 'CHANGES_REQUESTED', 'APPROVED', 'MISSING', 'BLOCKED'] as const;

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { view, date, state } = await searchParams;
  return (
    <Reports
      team={view === 'team'}
      date={typeof date === 'string' && DAY.test(date) && !Number.isNaN(Date.parse(date)) ? date : undefined}
      state={STATES.find((s) => s === state)}
    />
  );
}

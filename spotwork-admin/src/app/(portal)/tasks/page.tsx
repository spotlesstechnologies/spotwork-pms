import type { Metadata } from 'next';
import { Tasks } from '@/features/work';

export const metadata: Metadata = { title: 'Tasks' };

const STATES = ['OPEN', 'OVERDUE', 'UNASSIGNED', 'CLOSED'] as const;

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { state, projectId } = await searchParams;
  return <Tasks state={STATES.find((s) => s === state)} projectId={typeof projectId === 'string' ? projectId : undefined} />;
}

import type { Metadata } from 'next';
import { Tasks } from '@/features/work';
import { TASK_STATES } from '@/shared/work/task-states';

export const metadata: Metadata = { title: 'Tasks' };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { state, projectId } = await searchParams;
  return <Tasks state={TASK_STATES.find((s) => s === state)} projectId={typeof projectId === 'string' ? projectId : undefined} />;
}

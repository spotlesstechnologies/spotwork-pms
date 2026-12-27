import type { Metadata } from 'next';
import { MyTasks, type TasksView } from '@/features/my-tasks';
import { TASK_STATES } from '@/shared/work/task-states';

export const metadata: Metadata = { title: 'My work' };

const VIEWS: TasksView[] = ['created', 'watching', 'all'];

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { view, state } = await searchParams;
  return <MyTasks view={VIEWS.find((v) => v === view) ?? 'mine'} state={TASK_STATES.find((s) => s === state)} />;
}

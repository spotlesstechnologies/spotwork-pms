import type { Metadata } from 'next';
import { Project } from '@/features/project';
import { TASK_STATES } from '@/shared/work/task-states';

export const metadata: Metadata = { title: 'Project' };

export default async function Page({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { view, state, milestone, sprint, epic, release } = await searchParams;
  const text = (value: typeof view) => (typeof value === 'string' ? value : undefined);
  return <Project id={(await params).id} view={text(view)} state={TASK_STATES.find((s) => s === state)} milestoneId={text(milestone)} sprintId={text(sprint)} epicId={text(epic)} releaseId={text(release)} />;
}

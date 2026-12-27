import type { Metadata } from 'next';
import { Project } from '@/features/project';

export const metadata: Metadata = { title: 'Project' };

export default async function Page({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { view, milestone, sprint, epic, release } = await searchParams;
  const text = (value: typeof view) => (typeof value === 'string' ? value : undefined);
  return <Project id={(await params).id} view={text(view)} milestoneId={text(milestone)} sprintId={text(sprint)} epicId={text(epic)} releaseId={text(release)} />;
}

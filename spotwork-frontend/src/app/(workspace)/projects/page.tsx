import type { Metadata } from 'next';
import { Projects, type ProjectsView } from '@/features/projects';

export const metadata: Metadata = { title: 'Projects' };

const VIEWS: ProjectsView[] = ['mine', 'favourites', 'timeline'];

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { view } = await searchParams;
  return <Projects view={VIEWS.find((v) => v === view) ?? 'all'} />;
}

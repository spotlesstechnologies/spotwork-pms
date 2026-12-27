import type { Metadata } from 'next';
import { Project } from '@/features/project';

export const metadata: Metadata = { title: 'Project' };

export default async function Page({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ view?: string | string[] }>;
}) {
  const { view } = await searchParams;
  return <Project id={(await params).id} view={typeof view === 'string' ? view : undefined} />;
}

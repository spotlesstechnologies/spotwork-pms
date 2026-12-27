import type { Metadata } from 'next';
import { Projects } from '@/features/projects';

export const metadata: Metadata = { title: 'Projects' };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <Projects timeline={(await searchParams).view === 'timeline'} />;
}

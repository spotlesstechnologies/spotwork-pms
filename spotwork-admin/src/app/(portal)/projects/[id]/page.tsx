import type { Metadata } from 'next';
import { Project } from '@/features/project';

export const metadata: Metadata = { title: 'Project' };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <Project key={id} id={id} />;
}

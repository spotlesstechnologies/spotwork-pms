import type { Metadata } from 'next';
import { Boards } from '@/shared/work/boards';

export const metadata: Metadata = { title: 'Boards' };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { project } = await searchParams;
  return <Boards projectId={typeof project === 'string' ? project : undefined} />;
}

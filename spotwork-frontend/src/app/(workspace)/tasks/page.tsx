import type { Metadata } from 'next';
import { MyTasks } from '@/features/my-tasks';

export const metadata: Metadata = { title: 'My tasks' };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <MyTasks watching={(await searchParams).view === 'watching'} />;
}

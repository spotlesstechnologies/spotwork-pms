import type { Metadata } from 'next';
import { People, PeopleChart } from '@/features/people';

export const metadata: Metadata = { title: 'Employees' };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (await searchParams).view === 'chart' ? <PeopleChart /> : <People />;
}

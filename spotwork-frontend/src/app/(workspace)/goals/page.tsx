import type { Metadata } from 'next';
import { Goals } from '@/features/objectives';
import { GOAL_VIEWS } from '@/features/objective-views';

export const metadata: Metadata = { title: 'Goals and KPIs' };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { view } = await searchParams;
  return <Goals view={GOAL_VIEWS.find((v) => v === view) ?? 'mine'} />;
}

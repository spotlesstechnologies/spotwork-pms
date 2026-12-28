import type { Metadata } from 'next';
import { Analytics } from '@/features/analytics';
import { ANALYTICS_VIEWS } from '@/shared/work/analytics-views';

export const metadata: Metadata = { title: 'Reports and analytics' };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { view } = await searchParams;
  return <Analytics view={ANALYTICS_VIEWS.find((v) => v === view) ?? 'overview'} />;
}

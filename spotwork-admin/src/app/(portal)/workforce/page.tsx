import type { Metadata } from 'next';
import { Workforce } from '@/features/workforce';
import { WORKFORCE_VIEWS } from '@/features/workforce-views';

export const metadata: Metadata = { title: 'Leave and hours' };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { view } = await searchParams;
  return <Workforce view={WORKFORCE_VIEWS.find((v) => v === view) ?? 'leave'} />;
}

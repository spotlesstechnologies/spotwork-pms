import type { Metadata } from 'next';
import { LeavePage } from '@/features/leave';
import { LEAVE_VIEWS } from '@/features/workforce-views';

export const metadata: Metadata = { title: 'Leave' };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { view } = await searchParams;
  return <LeavePage view={LEAVE_VIEWS.find((v) => v === view) ?? 'mine'} />;
}

import type { Metadata } from 'next';
import { REQUEST_VIEWS } from '@/shared/work/request-views';
import { Requests } from '@/shared/work/requests';

export const metadata: Metadata = { title: 'Requests and approvals' };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { view } = await searchParams;
  const shown = REQUEST_VIEWS.find((v) => v === view) ?? 'waiting';
  return <Requests key={shown} view={shown} />;
}
